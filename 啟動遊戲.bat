@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Please install it from https://nodejs.org and try again.
  pause
  exit /b 1
)
echo Starting the game... a browser window will open.
node serve.js --open
pause
