@echo off
setlocal
cd /d "%~dp0"

call npm.cmd run build
if errorlevel 1 (
  echo No se pudo compilar la aplicacion. Revisa los errores anteriores.
  pause
  exit /b 1
)

powershell -NoProfile -Command "try { Invoke-RestMethod -Uri 'http://127.0.0.1:8787/api/health' -TimeoutSec 1 | Out-Null; exit 0 } catch { exit 1 }"
if errorlevel 1 start "" /min node server.mjs

for /l %%i in (1,1,25) do (
  powershell -NoProfile -Command "try { Invoke-RestMethod -Uri 'http://127.0.0.1:8787/api/health' -TimeoutSec 1 | Out-Null; exit 0 } catch { exit 1 }"
  if not errorlevel 1 goto ready
  timeout /t 1 /nobreak >nul
)

echo No se pudo iniciar el servidor local en el puerto 8787.
pause
exit /b 1

:ready
start "" "http://127.0.0.1:8787/"
endlocal
