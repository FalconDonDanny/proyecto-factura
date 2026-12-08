import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import './App.css'

type IconProps = { size?: number; className?: string }
const makeIcon = (symbol: string) => ({ size = 16, className = '' }: IconProps) => <span className={`mini-icon ${className}`} style={{ fontSize: size * 0.85 }} aria-hidden="true">{symbol}</span>
const Archive = makeIcon('▣')
const Bell = makeIcon('◌')
const CalendarDays = makeIcon('▦')
const Check = makeIcon('✓')
const ChevronDown = makeIcon('⌄')
const CircleHelp = makeIcon('?')
const Download = makeIcon('↓')
const FileText = makeIcon('▤')
const Filter = makeIcon('≡')
const FolderOpen = makeIcon('▱')
const LayoutGrid = makeIcon('▦')
const MoreHorizontal = makeIcon('•••')
const Paperclip = makeIcon('⌕')
const Plus = makeIcon('+')
const Search = makeIcon('⌕')
const Sparkles = makeIcon('✦')
const Trash2 = makeIcon('×')
const Upload = makeIcon('↑')
const X = makeIcon('×')

type LineItem = { id: number; productId?: number; description: string; quantity: number; unitPrice: number }
type Invoice = {
  id: number
  number: string
  supplier: string
  rut: string
  date: string
  status: 'Procesado' | 'Revisar' | 'Nuevo'
  total: number
  source: string
  recipient: string
  recipientRut: string
  recipientAddress: string
  recipientCity: string
  payment: string
  lines: LineItem[]
}
type Product = { id: number; sku: string; name: string; price: number; active: boolean }
type ProductDraft = { sku: string; name: string; price: string }
type Feedback = { message: string; error: boolean } | null
type View = 'invoices' | 'products'

const API_URL = `${window.location.protocol}//${window.location.hostname}:8787/api`
const compactCurrency = (value: number) => `$${Math.round(value).toLocaleString('es-CL')}`

async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers)
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
  const response = await fetch(`${API_URL}${path}`, { ...init, headers })
  const result = await response.json() as unknown
  if (!response.ok) {
    const message = typeof result === 'object' && result !== null && 'error' in result && typeof result.error === 'string'
      ? result.error
      : `Error de servidor (${response.status})`
    throw new Error(message)
  }
  return result as T
}

const formatDate = () => {
  const date = new Date()
  return `${String(date.getDate()).padStart(2, '0')}-${String(date.getMonth() + 1).padStart(2, '0')}-${date.getFullYear()}`
}

function App() {
  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [activeId, setActiveId] = useState<number | null>(null)
  const [activeView, setActiveView] = useState<View>('invoices')
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('Todos')
  const [isNewOpen, setIsNewOpen] = useState(false)
  const [databaseStatus, setDatabaseStatus] = useState<'conectada' | 'local'>('local')
  const [invoiceDirty, setInvoiceDirty] = useState(false)
  const [isSavingInvoice, setIsSavingInvoice] = useState(false)
  const [isSavingProduct, setIsSavingProduct] = useState(false)
  const [editingProductId, setEditingProductId] = useState<number | null>(null)
  const [productDraft, setProductDraft] = useState<ProductDraft>({ sku: '', name: '', price: '' })
  const [feedback, setFeedback] = useState<Feedback>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let active = true
    Promise.all([
      apiRequest<Invoice[]>('/invoices'),
      apiRequest<Product[]>('/products'),
    ]).then(([savedInvoices, savedProducts]) => {
      if (!active) return
      setInvoices(savedInvoices)
      setProducts(savedProducts)
      setActiveId(savedInvoices[0]?.id ?? null)
      setDatabaseStatus('conectada')
      setFeedback(null)
    }).catch((error: unknown) => {
      if (!active) return
      setDatabaseStatus('local')
      setFeedback({ message: `No se pudo conectar con la base de datos: ${error instanceof Error ? error.message : 'error desconocido'}`, error: true })
    })
    return () => { active = false }
  }, [])

  const activeInvoice = invoices.find((invoice) => invoice.id === activeId)
  const net = activeInvoice?.lines.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0) ?? 0
  const iva = Math.round(net * 0.19)
  const total = net + iva
  const filteredInvoices = useMemo(() => invoices.filter((invoice) => {
    const matchesQuery = `${invoice.supplier} ${invoice.number} ${invoice.source}`.toLowerCase().includes(query.toLowerCase())
    return matchesQuery && (statusFilter === 'Todos' || invoice.status === statusFilter)
  }), [invoices, query, statusFilter])
  const reviewCount = invoices.filter((invoice) => invoice.status === 'Revisar').length
  const processedCount = invoices.filter((invoice) => invoice.status === 'Procesado').length
  const monthTotal = invoices.reduce((sum, invoice) => sum + invoice.total, 0)

  const updateInvoice = (changes: Partial<Invoice>) => {
    if (activeId === null) return
    setInvoices((current) => current.map((invoice) => invoice.id === activeId ? { ...invoice, ...changes } : invoice))
    setInvoiceDirty(true)
    setFeedback(null)
  }

  const updateLine = (lineId: number, changes: Partial<LineItem>) => {
    if (!activeInvoice) return
    const lines = activeInvoice.lines.map((line) => line.id === lineId ? { ...line, ...changes } : line)
    const lineTotal = lines.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0)
    updateInvoice({ lines, total: lineTotal + Math.round(lineTotal * 0.19) })
  }

  const persistInvoice = async (invoice: Invoice) => {
    setIsSavingInvoice(true)
    try {
      const saved = await apiRequest<Invoice>(`/invoices/${invoice.id}`, {
        method: 'PUT',
        body: JSON.stringify({ ...invoice, total: invoice.lines.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0) * 1.19 }),
      })
      setInvoices((current) => current.map((item) => item.id === saved.id ? saved : item))
      setInvoiceDirty(false)
      setDatabaseStatus('conectada')
      setFeedback({ message: 'Factura guardada correctamente.', error: false })
      return true
    } catch (error) {
      setDatabaseStatus('local')
      setFeedback({ message: `No se pudo guardar la factura: ${error instanceof Error ? error.message : 'error desconocido'}`, error: true })
      return false
    } finally {
      setIsSavingInvoice(false)
    }
  }

  const selectInvoice = async (id: number) => {
    if (id === activeId) return
    if (invoiceDirty && activeInvoice) {
      const shouldSave = window.confirm('Hay cambios sin guardar. ¿Quieres guardarlos antes de cambiar de factura?')
      if (!shouldSave || !(await persistInvoice(activeInvoice))) return
    }
    setActiveId(id)
    setInvoiceDirty(false)
    setFeedback(null)
  }

  const createInvoice = async (source = 'Creada manualmente') => {
    const draft = {
      number: 'Borrador',
      supplier: 'Nuevo proveedor',
      rut: '',
      date: formatDate(),
      status: 'Nuevo' as const,
      total: 0,
      source,
      recipient: '',
      recipientRut: '',
      recipientAddress: '',
      recipientCity: '',
      payment: 'Contado',
      lines: [{ id: 1, description: '', quantity: 1, unitPrice: 0 }],
    }
    try {
      const created = await apiRequest<Invoice>('/invoices', { method: 'POST', body: JSON.stringify(draft) })
      setInvoices((current) => [created, ...current])
      setActiveId(created.id)
      setInvoiceDirty(false)
      setActiveView('invoices')
      setIsNewOpen(false)
      setDatabaseStatus('conectada')
      setFeedback({ message: 'Factura creada. Completa sus datos y guarda los cambios.', error: false })
    } catch (error) {
      setDatabaseStatus('local')
      setFeedback({ message: `No se pudo crear la factura: ${error instanceof Error ? error.message : 'error desconocido'}`, error: true })
    }
  }

  const handleFile = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (file) void createInvoice(file.name)
    event.target.value = ''
  }

  const saveProduct = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setIsSavingProduct(true)
    const payload = { ...productDraft, price: Number(productDraft.price), active: true }
    try {
      if (editingProductId === null) {
        await apiRequest<Product>('/products', { method: 'POST', body: JSON.stringify(payload) })
      } else {
        await apiRequest<Product>(`/products/${editingProductId}`, { method: 'PUT', body: JSON.stringify(payload) })
      }
      const refreshed = await apiRequest<Product[]>('/products')
      setProducts(refreshed)
      setProductDraft({ sku: '', name: '', price: '' })
      setEditingProductId(null)
      setDatabaseStatus('conectada')
      setFeedback({ message: 'Producto guardado correctamente.', error: false })
    } catch (error) {
      setDatabaseStatus('local')
      setFeedback({ message: `No se pudo guardar el producto: ${error instanceof Error ? error.message : 'error desconocido'}`, error: true })
    } finally {
      setIsSavingProduct(false)
    }
  }

  const editProduct = (product: Product) => {
    setEditingProductId(product.id)
    setProductDraft({ sku: product.sku, name: product.name, price: String(product.price) })
    setFeedback(null)
  }

  const deleteProduct = async (product: Product) => {
    if (!window.confirm(`¿Eliminar el producto "${product.name}" del catálogo?`)) return
    try {
      await apiRequest<{ ok: boolean }>(`/products/${product.id}`, { method: 'DELETE' })
      setProducts((current) => current.filter((item) => item.id !== product.id))
      if (editingProductId === product.id) {
        setEditingProductId(null)
        setProductDraft({ sku: '', name: '', price: '' })
      }
      setFeedback({ message: 'Producto eliminado del catálogo.', error: false })
    } catch (error) {
      setFeedback({ message: `No se pudo eliminar el producto: ${error instanceof Error ? error.message : 'error desconocido'}`, error: true })
    }
  }

  const addInvoiceLine = () => {
    if (!activeInvoice) return
    const nextLineId = activeInvoice.lines.reduce((maxId, line) => Math.max(maxId, line.id), 0) + 1
    updateInvoice({ lines: [...activeInvoice.lines, { id: nextLineId, description: '', quantity: 1, unitPrice: 0 }] })
  }

  return <div className="app-shell">
    <aside className="sidebar">
      <div className="brand"><span className="brand-mark">F</span><span>factura<span className="brand-dot">.</span></span></div>
      <button className="new-document" onClick={() => setIsNewOpen(true)}><Plus size={18} /> Nueva factura</button>
      <nav className="nav-list" aria-label="Navegación principal">
        <span className="nav-label">Workspace</span>
        <button className={`nav-item ${activeView === 'invoices' ? 'active' : ''}`} onClick={() => setActiveView('invoices')}><LayoutGrid size={17} /> Facturas <span className="nav-count">{invoices.length}</span></button>
        <button className={`nav-item ${activeView === 'products' ? 'active' : ''}`} onClick={() => setActiveView('products')}><FileText size={17} /> Productos <span className="nav-count">{products.length}</span></button>
        <button className="nav-item" onClick={() => setStatusFilter('Procesado')}><Archive size={17} /> Procesadas</button>
      </nav>
      <div className="sidebar-bottom">
        <div className={`database-chip ${databaseStatus}`}><span className="status-dot" /> SQLite {databaseStatus}</div>
        <button className="nav-item"><CircleHelp size={17} /> Centro de ayuda</button>
        <div className="profile"><div className="avatar">MP</div><div><strong>María Paz</strong><small>Administrador</small></div><MoreHorizontal size={17} /></div>
      </div>
    </aside>

    <main className="main-area">
      <header className="topbar">
        <div><p className="eyebrow">Workspace / {activeView === 'invoices' ? 'Facturas' : 'Productos'}</p><h1>{activeView === 'invoices' ? 'Facturas' : 'Catálogo de productos'}</h1></div>
        <div className="top-actions">
          <div className="workspace-chip"><span className="status-dot" /> Reparaciones BBCC <ChevronDown size={14} /></div>
          <span className={`database-chip ${databaseStatus}`}><span className="status-dot" /> SQLite {databaseStatus}</span>
          <button className="icon-button" aria-label="Notificaciones"><Bell size={19} /><span className="notification-dot" /></button>
          <div className="top-avatar">MP</div>
        </div>
      </header>

      {feedback && <div className={`app-feedback ${feedback.error ? 'error' : 'success'}`} role={feedback.error ? 'alert' : 'status'}>{feedback.message}</div>}
      <input ref={fileInput} type="file" accept=".pdf,.png,.jpg,.jpeg" hidden onChange={handleFile} />

      {activeView === 'invoices' ? <>
        <section className="stats-row">
          <div className="stat-card"><span className="stat-icon blue"><FileText size={18} /></span><div><small>Total facturas</small><strong>{invoices.length}</strong></div></div>
          <div className="stat-card"><span className="stat-icon amber"><Sparkles size={18} /></span><div><small>Por revisar</small><strong>{reviewCount}</strong></div><span className="trend warning">Atención</span></div>
          <div className="stat-card"><span className="stat-icon green"><Check size={18} /></span><div><small>Procesadas</small><strong>{processedCount}</strong></div></div>
          <div className="stat-card monthly"><div><small>Total registrado</small><strong>{compactCurrency(monthTotal)}</strong></div></div>
        </section>

        <section className="workspace-grid">
          <div className="inbox-panel">
            <div className="panel-heading">
              <div><h2>Todas las facturas</h2><p>Busca, crea y edita tus documentos</p></div>
              <button className="upload-button" onClick={() => setIsNewOpen(true)}><Plus size={16} /> Nueva</button>
            </div>
            <div className="filters">
              <div className="search-box"><Search size={17} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar facturas..." /></div>
              <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} aria-label="Filtrar por estado">
                <option>Todos</option><option>Procesado</option><option>Revisar</option><option>Nuevo</option>
              </select>
              <button className="filter-button" onClick={() => setStatusFilter('Todos')}><Filter size={16} /> Limpiar</button>
            </div>
            <div className="list-meta"><span>{filteredInvoices.length} facturas</span></div>
            <div className="invoice-list">
              {filteredInvoices.map((invoice) => <button key={invoice.id} className={`invoice-item ${invoice.id === activeId ? 'selected' : ''}`} onClick={() => void selectInvoice(invoice.id)}>
                <div className="file-icon"><FileText size={19} /></div>
                <div className="invoice-summary"><strong>{invoice.supplier || 'Nuevo proveedor'}</strong><span>Factura · Nº {invoice.number}</span><small><CalendarDays size={13} /> {invoice.date}</small></div>
                <div className="invoice-value"><strong>{compactCurrency(invoice.total)}</strong><span className={`status ${invoice.status.toLowerCase()}`}>{invoice.status}</span></div>
              </button>)}
              {filteredInvoices.length === 0 && <p className="empty-state">No hay facturas que coincidan con la búsqueda.</p>}
            </div>
          </div>

          {activeInvoice ? <div className="editor-panel">
            <div className="editor-heading">
              <div><div className="title-with-status"><h2>Editar factura</h2><span className={`status ${activeInvoice.status.toLowerCase()}`}>{activeInvoice.status}</span></div><p>{activeInvoice.source}</p></div>
              <button className="icon-button" onClick={() => window.print()} aria-label="Descargar factura en PDF"><Download size={17} /></button>
            </div>
            <div className="form-section">
              <div className="section-title"><span>01</span><div><h3>Datos del emisor</h3><p>Información de quien emite la factura</p></div></div>
              <div className="form-grid">
                <label>Proveedor<input value={activeInvoice.supplier} onChange={(event) => updateInvoice({ supplier: event.target.value })} /></label>
                <label>RUT<input value={activeInvoice.rut} onChange={(event) => updateInvoice({ rut: event.target.value })} /></label>
                <label>Fecha<input value={activeInvoice.date} onChange={(event) => updateInvoice({ date: event.target.value })} /></label>
                <label>Nº documento<input value={activeInvoice.number} onChange={(event) => updateInvoice({ number: event.target.value })} /></label>
              </div>
            </div>
            <div className="form-section">
              <div className="section-title"><span>02</span><div><h3>Productos y servicios</h3><p>Escribe un nombre o selecciónalo del catálogo</p></div></div>
              <datalist id="products-catalog">{products.filter((product) => product.active).map((product) => <option key={product.id} value={product.name}>{compactCurrency(product.price)}</option>)}</datalist>
              <div className="line-table">
                <div className="line-head"><span>Descripción</span><span>Cant.</span><span>P. unitario</span><span>Monto</span><span /></div>
                {activeInvoice.lines.map((line) => <div className="line-row" key={line.id}>
                  <input list="products-catalog" aria-label="Descripción del producto" value={line.description} onChange={(event) => {
                    const description = event.target.value
                    const product = products.find((item) => item.active && item.name.toLocaleLowerCase() === description.trim().toLocaleLowerCase())
                    updateLine(line.id, { description, productId: product?.id, unitPrice: product?.price ?? line.unitPrice })
                  }} />
                  <input aria-label="Cantidad" type="number" min="1" step="1" value={line.quantity} onChange={(event) => updateLine(line.id, { quantity: Number(event.target.value) })} />
                  <input aria-label="Precio unitario" type="number" min="0" step="1" value={line.unitPrice} onChange={(event) => updateLine(line.id, { unitPrice: Number(event.target.value) })} />
                  <strong>{compactCurrency(line.quantity * line.unitPrice)}</strong>
                  <button type="button" onClick={() => updateInvoice({ lines: activeInvoice.lines.filter((item) => item.id !== line.id) })} aria-label="Eliminar línea"><Trash2 size={15} /></button>
                </div>)}
              </div>
              <button className="add-line" onClick={addInvoiceLine}><Plus size={15} /> Añadir producto</button>
            </div>
            <div className="form-section recipient-section">
              <div className="section-title"><span>03</span><div><h3>Datos del cliente</h3><p>Información de facturación</p></div></div>
              <div className="form-grid">
                <label>Cliente<input value={activeInvoice.recipient} onChange={(event) => updateInvoice({ recipient: event.target.value })} /></label>
                <label>RUT<input value={activeInvoice.recipientRut} onChange={(event) => updateInvoice({ recipientRut: event.target.value })} /></label>
                <label>Dirección<input value={activeInvoice.recipientAddress} onChange={(event) => updateInvoice({ recipientAddress: event.target.value })} /></label>
                <label>Forma de pago<select value={activeInvoice.payment} onChange={(event) => updateInvoice({ payment: event.target.value })}><option>Contado</option><option>Transferencia</option><option>Crédito</option></select></label>
              </div>
            </div>
            <div className="save-bar">
              <span className={invoiceDirty ? 'unsaved' : ''}><Check size={15} /> {invoiceDirty ? 'Cambios sin guardar' : 'Factura guardada'}</span>
              <div className="save-actions"><strong>Neto {compactCurrency(net)} · IVA {compactCurrency(iva)} · Total {compactCurrency(total)}</strong><button disabled={!invoiceDirty || isSavingInvoice} onClick={() => activeInvoice && void persistInvoice(activeInvoice)}>{isSavingInvoice ? 'Guardando...' : 'Guardar factura'}</button></div>
            </div>
          </div> : <div className="editor-panel empty-state">Crea una factura para comenzar.</div>}

          <aside className="preview-panel">
            <div className="preview-heading"><div><h2>Vista previa</h2><p>Formato Carta larga · Guardar como PDF</p></div></div>
            {activeInvoice && <div className="paper">
              <div className="paper-top"><div><h3>REMATES <em>KOZAK</em></h3><strong>SERGIO KOZAK MARTILLERO PUBLICO S.P.A.</strong><p>Giro: MARTILLERO PUBLICO</p><p>Casa Matriz: CORDILLERA 181, QUILICURA, SANTIAGO.</p><p>Sucursal: CORDILLERA 161, QUILICURA, SANTIAGO.</p><p>Teléfono: 2739 2900 / Fax: 2739 2897</p><p>E-mail: info@remateskozak.cl</p></div><div className="paper-stamp"><strong>R.U.T.: {activeInvoice.rut}</strong><b>FACTURA ELECTRÓNICA</b><strong>Nº {activeInvoice.number}</strong><span>S.I.I. - SANTIAGO NORTE</span></div></div>
              <div className="paper-client"><p><b>Señor(es):</b> {activeInvoice.recipient}</p><p><b>Fecha:</b> {activeInvoice.date}</p><p><b>Giro:</b> COMPUTACION</p><p><b>Rut:</b> {activeInvoice.recipientRut}</p><p><b>Dirección:</b> {activeInvoice.recipientAddress}</p><p><b>Forma pago:</b> {activeInvoice.payment}</p></div>
              <div className="paper-lines"><div className="paper-line head"><span>Nº</span><span>Detalle</span><span>Cant.</span><span>P. Unit.</span><span>Monto</span></div>{activeInvoice.lines.map((line, index) => <div className="paper-line" key={line.id}><span>{index + 1}</span><span>{line.description}</span><span>{line.quantity}</span><span>{compactCurrency(line.unitPrice)}</span><span>{compactCurrency(line.quantity * line.unitPrice)}</span></div>)}</div>
              <div className="paper-total"><span>Neto</span><strong>{compactCurrency(net)}</strong><span>IVA (19%)</span><strong>{compactCurrency(iva)}</strong><b>Total</b><b>{compactCurrency(total)}</b></div>
              <div className="barcode" aria-hidden="true">|||::|||:|:||||::|:|||::|||::||</div>
              <div className="paper-footer"><span>Timbre Electronico SII - Verifique documento: www.sii.cl</span><small>No válido ante el SII</small></div>
            </div>}
            <div className="preview-footer"><span><Paperclip size={14} /> Vista actualizada al editar</span><button onClick={() => window.print()}><Download size={14} /> Descargar PDF</button></div>
          </aside>
        </section>
      </> : <section className="products-layout">
        <form className="product-form-panel" onSubmit={(event) => void saveProduct(event)}>
          <div className="panel-heading"><div><h2>{editingProductId === null ? 'Agregar producto' : 'Editar producto'}</h2><p>Los cambios se guardan en SQLite</p></div></div>
          <div className="product-form-fields">
            <label>Código / SKU<input value={productDraft.sku} onChange={(event) => setProductDraft((draft) => ({ ...draft, sku: event.target.value }))} placeholder="Opcional" /></label>
            <label>Nombre del producto<input required value={productDraft.name} onChange={(event) => setProductDraft((draft) => ({ ...draft, name: event.target.value }))} placeholder="Ej. Computador de escritorio" /></label>
            <label>Precio unitario (CLP)<input required type="number" min="0" step="1" value={productDraft.price} onChange={(event) => setProductDraft((draft) => ({ ...draft, price: event.target.value }))} /></label>
          </div>
          <div className="product-form-actions"><button disabled={isSavingProduct}>{isSavingProduct ? 'Guardando...' : editingProductId === null ? 'Agregar producto' : 'Guardar cambios'}</button>{editingProductId !== null && <button type="button" className="secondary-button" onClick={() => { setEditingProductId(null); setProductDraft({ sku: '', name: '', price: '' }) }}>Cancelar</button>}</div>
        </form>
        <div className="products-list-panel">
          <div className="panel-heading"><div><h2>Catálogo de productos</h2><p>{products.length} productos registrados</p></div></div>
          <div className="products-table">
            <div className="products-table-head"><span>Código</span><span>Producto</span><span>Precio</span><span>Acciones</span></div>
            {products.map((product) => <div className="products-table-row" key={product.id}>
              <span>{product.sku || '—'}</span><strong>{product.name}</strong><span>{compactCurrency(product.price)}</span>
              <span className="product-row-actions"><button onClick={() => editProduct(product)}>Editar</button><button className="danger-button" onClick={() => void deleteProduct(product)}>Eliminar</button></span>
            </div>)}
            {products.length === 0 && <p className="empty-state">Aún no hay productos. Agrega el primero con el formulario.</p>}
          </div>
        </div>
      </section>}
    </main>

    {isNewOpen && <div className="modal-backdrop" onClick={() => setIsNewOpen(false)}>
      <div className="upload-modal" onClick={(event) => event.stopPropagation()}>
        <button className="modal-close" onClick={() => setIsNewOpen(false)} aria-label="Cerrar"><X size={17} /></button>
        <div className="modal-icon"><Upload size={22} /></div>
        <h2>Nueva factura</h2>
        <p>Crea una factura y completa los datos manualmente. También puedes usar un archivo como referencia.</p>
        <button className="modal-upload" onClick={() => void createInvoice()}><Plus size={17} /> Crear factura en blanco</button>
        <button className="secondary-button modal-secondary" onClick={() => fileInput.current?.click()}><FolderOpen size={17} /> Usar archivo de referencia</button>
        <span className="modal-note">PDF, JPG o PNG · el archivo original no se almacena</span>
      </div>
    </div>}
  </div>
}

export default App
