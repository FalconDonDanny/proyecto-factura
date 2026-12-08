import { createServer } from 'node:http'
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { homedir } from 'node:os'
import { dirname, extname, isAbsolute, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(fileURLToPath(import.meta.url))
const legacyFile = join(root, 'data', 'invoices.json')
const appData = process.env.APPDATA ?? join(homedir(), 'AppData', 'Roaming')
const databaseFile = resolve(process.env.FACTURA_DB_PATH ?? join(appData, 'Proyecto-Factura', 'facturas.sqlite'))
const staticDirectory = join(root, 'dist')
const port = Number(process.env.FACTURA_PORT ?? 8787)

mkdirSync(dirname(databaseFile), { recursive: true })

const database = new DatabaseSync(databaseFile)
database.exec(`
  PRAGMA foreign_keys = ON;
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sku TEXT NOT NULL DEFAULT '',
    name TEXT NOT NULL,
    price INTEGER NOT NULL CHECK (price >= 0),
    active INTEGER NOT NULL DEFAULT 1
  );
  CREATE UNIQUE INDEX IF NOT EXISTS products_sku_unique
    ON products (sku COLLATE NOCASE) WHERE trim(sku) <> '';
  CREATE TABLE IF NOT EXISTS invoices (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    number TEXT NOT NULL,
    supplier TEXT NOT NULL,
    rut TEXT NOT NULL DEFAULT '',
    date TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'Nuevo',
    total INTEGER NOT NULL DEFAULT 0,
    source TEXT NOT NULL DEFAULT '',
    recipient TEXT NOT NULL DEFAULT '',
    recipient_rut TEXT NOT NULL DEFAULT '',
    recipient_address TEXT NOT NULL DEFAULT '',
    recipient_city TEXT NOT NULL DEFAULT '',
    payment TEXT NOT NULL DEFAULT 'Contado'
  );
  CREATE TABLE IF NOT EXISTS invoice_lines (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    invoice_id INTEGER NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
    line_key INTEGER NOT NULL,
    product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
    description TEXT NOT NULL,
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    unit_price INTEGER NOT NULL CHECK (unit_price >= 0),
    UNIQUE (invoice_id, line_key)
  );
`)

class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

const sendJson = (response, status, value) => {
  response.writeHead(status, {
    'Access-Control-Allow-Origin': '*',
    'Content-Type': 'application/json; charset=utf-8',
  })
  response.end(JSON.stringify(value))
}

const readJson = async (request) => {
  const chunks = []
  let size = 0
  for await (const chunk of request) {
    size += chunk.length
    if (size > 1024 * 1024) throw new HttpError(413, 'La solicitud supera el límite de 1 MB')
    chunks.push(chunk)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new HttpError(400, 'El contenido JSON no es válido')
  }
}

const toProduct = (row) => ({
  id: Number(row.id),
  sku: row.sku,
  name: row.name,
  price: Number(row.price),
  active: Boolean(row.active),
})

const listProducts = () => database.prepare('SELECT * FROM products ORDER BY name COLLATE NOCASE, id').all().map(toProduct)

const getProduct = (id) => {
  const row = database.prepare('SELECT * FROM products WHERE id = ?').get(id)
  return row ? toProduct(row) : null
}

const validateProduct = (value) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new HttpError(400, 'Datos de producto inválidos')
  const name = typeof value.name === 'string' ? value.name.trim() : ''
  const sku = typeof value.sku === 'string' ? value.sku.trim() : ''
  const price = Number(value.price)
  if (!name) throw new HttpError(400, 'El nombre del producto es obligatorio')
  if (!Number.isSafeInteger(price) || price < 0) throw new HttpError(400, 'El precio debe ser un monto entero igual o mayor a cero')
  return { name, sku, price, active: value.active === false ? 0 : 1 }
}

const saveProduct = (value, id = null) => {
  const product = validateProduct(value)
  try {
    if (id === null) {
      const result = database.prepare('INSERT INTO products (sku, name, price, active) VALUES (?, ?, ?, ?)').run(product.sku, product.name, product.price, product.active)
      return getProduct(Number(result.lastInsertRowid))
    }
    const result = database.prepare('UPDATE products SET sku = ?, name = ?, price = ?, active = ? WHERE id = ?').run(product.sku, product.name, product.price, product.active, id)
    if (Number(result.changes) === 0) throw new HttpError(404, 'Producto no encontrado')
    return getProduct(id)
  } catch (error) {
    if (error instanceof HttpError) throw error
    if (String(error.message).includes('UNIQUE constraint failed')) throw new HttpError(409, 'Ya existe un producto con ese código')
    throw error
  }
}

const calculateTotal = (lines) => {
  const net = lines.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0)
  if (!Number.isSafeInteger(net)) throw new HttpError(400, 'El total de las líneas supera el monto permitido')
  const total = net + Math.round(net * 0.19)
  if (!Number.isSafeInteger(total)) throw new HttpError(400, 'El total con IVA supera el monto permitido')
  return total
}

const normalizeInvoice = (value) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new HttpError(400, 'Datos de factura inválidos')
  if (!Array.isArray(value.lines)) throw new HttpError(400, 'La factura debe incluir una lista de productos')
  const lines = value.lines.map((line, index) => {
    const quantity = Number(line.quantity)
    const unitPrice = Number(line.unitPrice)
    const productId = line.productId == null ? null : Number(line.productId)
    if (!Number.isSafeInteger(quantity) || quantity <= 0) throw new HttpError(400, 'Cada cantidad debe ser un entero mayor que cero')
    if (!Number.isSafeInteger(unitPrice) || unitPrice < 0) throw new HttpError(400, 'Cada precio debe ser un entero igual o mayor a cero')
    if (productId !== null && (!Number.isSafeInteger(productId) || !getProduct(productId))) throw new HttpError(400, 'El producto seleccionado no existe')
    return {
      id: Number.isSafeInteger(Number(line.id)) && Number(line.id) > 0 ? Number(line.id) : index + 1,
      productId,
      description: typeof line.description === 'string' ? line.description.trim() : '',
      quantity,
      unitPrice,
    }
  })
  const status = ['Procesado', 'Revisar', 'Nuevo'].includes(value.status) ? value.status : 'Nuevo'
  const text = (key, fallback = '') => typeof value[key] === 'string' ? value[key].trim() : fallback
  return {
    number: text('number', 'Borrador') || 'Borrador',
    supplier: text('supplier', 'Nuevo proveedor') || 'Nuevo proveedor',
    rut: text('rut'),
    date: text('date'),
    status,
    source: text('source'),
    recipient: text('recipient'),
    recipientRut: text('recipientRut'),
    recipientAddress: text('recipientAddress'),
    recipientCity: text('recipientCity'),
    payment: text('payment', 'Contado') || 'Contado',
    lines,
    total: calculateTotal(lines),
  }
}

const invoiceColumns = [
  'number', 'supplier', 'rut', 'date', 'status', 'total', 'source',
  'recipient', 'recipient_rut', 'recipient_address', 'recipient_city', 'payment',
]

const invoiceValues = (invoice) => [
  invoice.number, invoice.supplier, invoice.rut, invoice.date, invoice.status, invoice.total, invoice.source,
  invoice.recipient, invoice.recipientRut, invoice.recipientAddress, invoice.recipientCity, invoice.payment,
]

const getInvoice = (id) => {
  const row = database.prepare('SELECT * FROM invoices WHERE id = ?').get(id)
  if (!row) return null
  const lines = database.prepare(`
    SELECT line_key, product_id, description, quantity, unit_price
    FROM invoice_lines WHERE invoice_id = ? ORDER BY line_key, id
  `).all(id).map((line) => ({
    id: Number(line.line_key),
    productId: line.product_id === null ? undefined : Number(line.product_id),
    description: line.description,
    quantity: Number(line.quantity),
    unitPrice: Number(line.unit_price),
  }))
  return {
    id: Number(row.id),
    number: row.number,
    supplier: row.supplier,
    rut: row.rut,
    date: row.date,
    status: row.status,
    total: Number(row.total),
    source: row.source,
    recipient: row.recipient,
    recipientRut: row.recipient_rut,
    recipientAddress: row.recipient_address,
    recipientCity: row.recipient_city,
    payment: row.payment,
    lines,
  }
}

const listInvoices = () => database.prepare('SELECT id FROM invoices ORDER BY id').all().map((row) => getInvoice(Number(row.id)))

let transactionDepth = 0
const withTransaction = (work) => {
  const depth = transactionDepth
  const savepoint = `invoice_operation_${depth}`
  database.exec(depth === 0 ? 'BEGIN IMMEDIATE' : `SAVEPOINT ${savepoint}`)
  transactionDepth += 1
  try {
    const value = work()
    database.exec(depth === 0 ? 'COMMIT' : `RELEASE SAVEPOINT ${savepoint}`)
    return value
  } catch (error) {
    if (depth === 0) database.exec('ROLLBACK')
    else {
      database.exec(`ROLLBACK TO SAVEPOINT ${savepoint}`)
      database.exec(`RELEASE SAVEPOINT ${savepoint}`)
    }
    throw error
  } finally {
    transactionDepth -= 1
  }
}

const saveInvoice = (value, id = null, preserveId = false) => {
  const invoice = normalizeInvoice(value)
  return withTransaction(() => {
    let invoiceId = id
    if (invoiceId === null) {
      const explicitId = preserveId && Number.isSafeInteger(Number(value.id)) && Number(value.id) > 0 ? Number(value.id) : null
      if (explicitId !== null) {
        database.prepare(`INSERT INTO invoices (id, ${invoiceColumns.join(', ')}) VALUES (?, ${invoiceColumns.map(() => '?').join(', ')})`).run(explicitId, ...invoiceValues(invoice))
        invoiceId = explicitId
      } else {
        const result = database.prepare(`INSERT INTO invoices (${invoiceColumns.join(', ')}) VALUES (${invoiceColumns.map(() => '?').join(', ')})`).run(...invoiceValues(invoice))
        invoiceId = Number(result.lastInsertRowid)
      }
    } else {
      const result = database.prepare(`UPDATE invoices SET ${invoiceColumns.map((column) => `${column} = ?`).join(', ')} WHERE id = ?`).run(...invoiceValues(invoice), invoiceId)
      if (Number(result.changes) === 0) throw new HttpError(404, 'Factura no encontrada')
      database.prepare('DELETE FROM invoice_lines WHERE invoice_id = ?').run(invoiceId)
    }
    const insertLine = database.prepare(`
      INSERT INTO invoice_lines (invoice_id, line_key, product_id, description, quantity, unit_price)
      VALUES (?, ?, ?, ?, ?, ?)
    `)
    invoice.lines.forEach((line) => insertLine.run(invoiceId, line.id, line.productId ?? null, line.description, line.quantity, line.unitPrice))
    return getInvoice(invoiceId)
  })
}

const seedProduct = (name, price) => {
  const existing = database.prepare('SELECT id FROM products WHERE name = ? COLLATE NOCASE AND price = ?').get(name, price)
  if (existing) return Number(existing.id)
  return Number(database.prepare('INSERT INTO products (name, price) VALUES (?, ?)').run(name, price).lastInsertRowid)
}

const migrateLegacyInvoices = () => {
  if (Number(database.prepare('SELECT COUNT(*) AS count FROM invoices').get().count) > 0 || !existsSync(legacyFile)) return
  const legacyInvoices = JSON.parse(readFileSync(legacyFile, 'utf8'))
  if (!Array.isArray(legacyInvoices)) throw new Error('El archivo antiguo de facturas no contiene una lista válida')
  withTransaction(() => {
    for (const invoice of legacyInvoices) {
      const migrated = { ...invoice, lines: (invoice.lines ?? []).map((line) => ({ ...line, productId: seedProduct(line.description, Number(line.unitPrice)) })) }
      saveInvoice(migrated, null, true)
    }
  })
}

migrateLegacyInvoices()

const mimeTypes = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
}

const serveStatic = (request, response, pathname) => {
  if (!['GET', 'HEAD'].includes(request.method)) {
    sendJson(response, 405, { error: 'Método no permitido' })
    return
  }
  const indexFile = join(staticDirectory, 'index.html')
  if (!existsSync(indexFile)) {
    sendJson(response, 503, { error: 'Falta compilar la aplicación. Ejecuta Iniciar-Factura.cmd.' })
    return
  }
  let requestedPath = pathname === '/' ? 'index.html' : pathname.slice(1)
  let target = resolve(staticDirectory, requestedPath)
  const relativePath = relative(staticDirectory, target)
  if (relativePath.startsWith('..') || isAbsolute(relativePath)) {
    sendJson(response, 403, { error: 'Ruta no permitida' })
    return
  }
  if (!existsSync(target) || !statSync(target).isFile()) target = indexFile
  const content = readFileSync(target)
  response.writeHead(200, {
    'Content-Type': mimeTypes[extname(target).toLowerCase()] ?? 'application/octet-stream',
    'Cache-Control': target.endsWith('index.html') ? 'no-cache' : 'public, max-age=31536000, immutable',
  })
  response.end(request.method === 'HEAD' ? undefined : content)
}

const server = createServer(async (request, response) => {
  response.setHeader('Access-Control-Allow-Origin', '*')
  response.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS')
  response.setHeader('Access-Control-Allow-Headers', 'Content-Type')
  if (request.method === 'OPTIONS') {
    response.writeHead(204)
    response.end()
    return
  }

  try {
    const url = new URL(request.url ?? '/', `http://${request.headers.host ?? 'localhost'}`)
    if (url.pathname === '/api/health' && request.method === 'GET') {
      sendJson(response, 200, {
        ok: true,
        database: 'SQLite',
        path: databaseFile,
        invoices: Number(database.prepare('SELECT COUNT(*) AS count FROM invoices').get().count),
        products: Number(database.prepare('SELECT COUNT(*) AS count FROM products').get().count),
      })
      return
    }

    if (url.pathname === '/api/invoices' && request.method === 'GET') {
      sendJson(response, 200, listInvoices())
      return
    }
    if (url.pathname === '/api/invoices' && request.method === 'POST') {
      const invoice = saveInvoice(await readJson(request))
      sendJson(response, 201, invoice)
      return
    }

    const invoiceMatch = url.pathname.match(/^\/api\/invoices\/(\d+)$/)
    if (invoiceMatch) {
      const id = Number(invoiceMatch[1])
      if (request.method === 'GET') {
        const invoice = getInvoice(id)
        if (!invoice) throw new HttpError(404, 'Factura no encontrada')
        sendJson(response, 200, invoice)
        return
      }
      if (request.method === 'PUT') {
        sendJson(response, 200, saveInvoice(await readJson(request), id))
        return
      }
      if (request.method === 'DELETE') {
        const result = database.prepare('DELETE FROM invoices WHERE id = ?').run(id)
        if (Number(result.changes) === 0) throw new HttpError(404, 'Factura no encontrada')
        sendJson(response, 200, { ok: true })
        return
      }
    }

    if (url.pathname === '/api/products' && request.method === 'GET') {
      sendJson(response, 200, listProducts())
      return
    }
    if (url.pathname === '/api/products' && request.method === 'POST') {
      sendJson(response, 201, saveProduct(await readJson(request)))
      return
    }

    const productMatch = url.pathname.match(/^\/api\/products\/(\d+)$/)
    if (productMatch) {
      const id = Number(productMatch[1])
      if (request.method === 'PUT') {
        sendJson(response, 200, saveProduct(await readJson(request), id))
        return
      }
      if (request.method === 'DELETE') {
        const result = database.prepare('DELETE FROM products WHERE id = ?').run(id)
        if (Number(result.changes) === 0) throw new HttpError(404, 'Producto no encontrado')
        sendJson(response, 200, { ok: true })
        return
      }
    }

    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      throw new HttpError(404, 'Ruta API no encontrada')
    }
    serveStatic(request, response, decodeURIComponent(url.pathname))
  } catch (error) {
    const status = error instanceof HttpError ? error.status : 500
    if (status === 500) console.error('Error en la solicitud:', error)
    sendJson(response, status, { error: error.message || 'Error interno del servidor' })
  }
})

server.listen(port, '127.0.0.1', () => {
  console.log(`Aplicación disponible en http://127.0.0.1:${port}`)
  console.log(`Base SQLite: ${databaseFile}`)
})
