@echo off
setlocal
cd /d "%~dp0"

set "WELLFED_NODE=node"
where node >nul 2>nul
if errorlevel 1 (
  set "WELLFED_NODE=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"
)

if not exist "node_modules\vite\bin\vite.js" (
  echo WellFed dependencies are missing. Install Node.js with npm, then run npm ci in this folder.
  pause
  exit /b 1
)

echo Opening the development server at http://127.0.0.1:5173/
echo Keep this window open while using WellFed. Press Ctrl+C to stop it.
"%WELLFED_NODE%" "node_modules\vite\bin\vite.js" --host 127.0.0.1 --port 5173 --strictPort
if errorlevel 1 pause
endlocal
