@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 24.22.1 or newer is required. Install Node.js, then run this file again.
  pause
  exit /b 1
)

where npm >nul 2>nul
if errorlevel 1 (
  echo npm was not found. Reinstall Node.js with npm enabled.
  pause
  exit /b 1
)

echo Building Desk Duel 2.0...
call npm run build
if errorlevel 1 (
  echo Build failed. See the error above.
  pause
  exit /b 1
)

echo Starting the local server on port 10000...
start "Desk Duel 2.0 server" cmd /k "set PORT=10000&& npm start"

for /L %%I in (1,1,20) do (
  powershell -NoProfile -Command "try { $r = Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:10000/health' -TimeoutSec 1; if ($r.StatusCode -eq 200) { exit 0 } else { exit 1 } } catch { exit 1 }" >nul 2>nul
  if not errorlevel 1 (
    start "" "http://127.0.0.1:10000"
    echo Desk Duel 2.0 is open at http://127.0.0.1:10000
    echo To stop the server, press Ctrl+C in the Desk Duel 2.0 server window.
    exit /b 0
  )
  timeout /t 1 /nobreak >nul
)

echo The server did not become ready. Check the Desk Duel 2.0 server window.
pause
exit /b 1