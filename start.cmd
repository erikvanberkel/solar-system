@echo off
rem Starts a local web server for the solar system simulation and opens it in the browser.
rem The server only listens on this computer (127.0.0.1), not on the network.
cd /d "%~dp0"
set PORT=8000
set URL=http://localhost:%PORT%/

python --version >nul 2>nul
if %errorlevel%==0 (
  echo Serving on %URL%  -  close this window to stop.
  rem Open the browser after a short pause so the server is listening first.
  start "" /min cmd /c "timeout /t 2 /nobreak >nul & start "" %URL%"
  python -m http.server %PORT% --bind 127.0.0.1
  goto :eof
)
py --version >nul 2>nul
if %errorlevel%==0 (
  echo Serving on %URL%  -  close this window to stop.
  start "" /min cmd /c "timeout /t 2 /nobreak >nul & start "" %URL%"
  py -m http.server %PORT% --bind 127.0.0.1
  goto :eof
)
where npx >nul 2>nul
if %errorlevel%==0 (
  echo Serving on %URL%  -  close this window to stop.
  start "" /min cmd /c "timeout /t 2 /nobreak >nul & start "" %URL%"
  npx --yes serve -l tcp://127.0.0.1:%PORT% .
  goto :eof
)
echo Could not find Python or Node.js - install one, or serve this folder with any static web server.
pause
