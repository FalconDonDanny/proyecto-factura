# Facturación local

Aplicación local para gestionar facturas y productos con React, Node.js y SQLite.

## Requisitos

- Windows
- Node.js 22.13 o superior
- Dependencias instaladas con `npm install`

## Iniciar la aplicación

Haz doble clic en `Iniciar-Factura.cmd` o abre el acceso directo **Facturación local** del Escritorio. El primer inicio compila la interfaz; después inicia la API SQLite y abre la aplicación en el navegador.

La base de datos se guarda en `%APPDATA%\Proyecto-Factura\facturas.sqlite`. La descarga PDF se completa desde el diálogo de impresión del navegador con **Guardar como PDF**.

Consulta [DATABASE.md](./DATABASE.md) para ver las funciones y rutas disponibles.

Consulta [GUIA_PROYECTO.md](./GUIA_PROYECTO.md) para el resumen del trabajo, el estado actual y los pasos para continuar.
