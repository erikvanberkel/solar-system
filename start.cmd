@echo off
rem Starts a local web server for the solar system simulation and opens it in the browser.
cd /d "%~dp0"
set PORT=8000
set URL=http://localhost:%PORT%/

python --version >nul 2>nul
if %errorlevel%==0 (
  echo Serving on %URL%  -  close this window to stop.
  start "" "%URL%"
  python -m http.server %PORT%
  goto :eof
)
py --version >nul 2>nul
if %errorlevel%==0 (
  echo Serving on %URL%  -  close this window to stop.
  start "" "%URL%"
  py -m http.server %PORT%
  goto :eof
)
where npx >nul 2>nul
if %errorlevel%==0 (
  echo Serving on %URL%  -  close this window to stop.
  start "" "%URL%"
  npx --yes serve -l %PORT% .
  goto :eof
)
echo Could not find Python or Node.js - install one, or serve this folder with any static web server.
pause
