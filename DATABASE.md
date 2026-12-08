# Aplicación local de facturación

La aplicación guarda facturas, líneas y catálogo de productos en una base SQLite local. En Windows, el archivo queda en `%APPDATA%\Proyecto-Factura\facturas.sqlite`; la primera ejecución importa las facturas existentes desde `data/invoices.json`.

## Uso diario

Abre el acceso directo **Facturación local** del Escritorio. La aplicación se compila, inicia el servidor local y se abre en el navegador. También se puede iniciar con `Iniciar-Factura.cmd` desde la carpeta del proyecto.

Se requiere Node.js 22.13 o superior. No requiere XAMPP ni una base de datos remota.

## Funciones

- Crear una factura vacía o iniciar un registro usando un archivo como referencia.
- Editar emisor, cliente, productos, cantidades, precios y forma de pago.
- Guardar cambios y consultar las facturas al volver a abrir la app.
- Crear, editar y eliminar productos del catálogo.
- Seleccionar productos del catálogo en las líneas de factura.
- Imprimir o guardar la factura como PDF desde el navegador.

La descarga de PDF abre el diálogo de impresión del navegador; elige **Guardar como PDF**.

## API local

- `GET /api/health`
- `GET`, `POST /api/invoices`
- `GET`, `PUT`, `DELETE /api/invoices/:id`
- `GET`, `POST /api/products`
- `PUT`, `DELETE /api/products/:id`

La aplicación de producción y la API se sirven desde `http://127.0.0.1:8787`.
