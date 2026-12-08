# Guía del proyecto de facturación

## Carpeta y estado actual

La aplicación y sus archivos de trabajo están en la carpeta `Proyecto-Factura` del Escritorio:

`%USERPROFILE%\Desktop\Proyecto-Factura`

La aplicación está disponible localmente en `http://127.0.0.1:8787/`. El servidor de desarrollo también está disponible en `http://127.0.0.1:5173/`. La base de datos SQLite conserva los registros locales.

En el Escritorio existe el acceso directo **Facturacion local**. También se puede iniciar con `Iniciar-Factura.cmd` dentro de esta carpeta.

## Qué incluye

- Interfaz en React para revisar, crear y editar facturas.
- Catálogo para agregar, editar y eliminar productos y seleccionarlos en las líneas de una factura.
- API local en Node.js con SQLite para conservar facturas, productos y líneas.
- Cálculo del IVA al 19 % a partir de las líneas de la factura.
- Impresión de una factura en formato largo (Legal/Carta larga); en el diálogo del navegador se debe elegir **Guardar como PDF**.
- Acceso directo del Escritorio y script de inicio que compila, inicia la API y abre el navegador.

La base de datos activa está en:

`%APPDATA%\Proyecto-Factura\facturas.sqlite`

La carpeta `data` conserva los archivos de respaldo y migración locales. Se dejó una copia inicial de la base en `data\facturas-respaldo.sqlite`; es una instantánea y no se actualiza automáticamente con futuros cambios. El archivo `data\invoices.json` es la fuente de migración original.

## Factura de muestra y diseño

Se ajustó la plantilla de muestra para usar formato largo, con más espacio entre secciones y el bloque gráfico inferior más abajo.

El PDF de muestra se guardó junto al proyecto para consulta local y no se sube a GitHub. El diseño incluye la aclaración **“No válido ante el SII”**; no es una factura electrónica ni un timbre tributario oficial.

## Cómo usarla

1. Abre **Facturacion local** desde el Escritorio o ejecuta `Iniciar-Factura.cmd`.
2. En la aplicación, crea una factura o selecciona una existente.
3. Agrega líneas manualmente o elige productos del catálogo; completa los datos y guarda los cambios.
4. Para editar el catálogo, abre la sección de productos y guarda cada cambio.
5. Para obtener un PDF, usa la opción de impresión de la vista de factura y selecciona **Guardar como PDF**.

Se necesita Node.js 22.13 o superior. No se requiere XAMPP. La guía de almacenamiento y API está en `DATABASE.md`.

## Desarrollo y comprobaciones

Desde PowerShell, en la carpeta del proyecto:

```powershell
npm.cmd run dev
npm.cmd run build
npm.cmd run lint
```

El servidor de desarrollo (puerto 5173) usa la API local (puerto 8787). La compilación de producción queda en `dist`; la base activa no está dentro de `dist`.

En la última revisión, compilación y lint terminaron correctamente; la aplicación de producción respondió HTTP 200 y `/api/health` confirmó SQLite y los registros guardados.

## Datos y publicación en GitHub

Los registros de facturación, el respaldo SQLite y los PDF se mantienen locales y se excluyen de Git: `data/invoices.json`, archivos `*.sqlite` y `*.pdf`. También se excluyen `node_modules` y `dist`. No subas datos reales de clientes, la base SQLite ni facturas PDF a un repositorio público.

El código fuente está publicado en el repositorio público [FalconDonDanny/proyecto-factura](https://github.com/FalconDonDanny/proyecto-factura), en la rama `main`. La base de datos, el JSON con registros y los PDF no se subieron. La carpeta local conserva esos datos y la aplicación puede seguir usándose sin conexión a GitHub.
