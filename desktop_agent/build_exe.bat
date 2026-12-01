@echo off
setlocal
title Build Ultra-Light FootnoteWatcher.exe
cd /d "%~dp0"

echo ============================================================================
echo   Building Ultra-Lightweight FootnoteWatcher.exe (~15 MB, with Live Graphs)
echo ============================================================================

set "PY=%~dp0..\backend\.venv\Scripts\python.exe"

if not exist "%PY%" (
    echo [ERROR] Python venv not found at %PY%
    pause
    exit /b 1
)

taskkill /IM FootnoteWatcher.exe /F >nul 2>&1

"%PY%" -m PyInstaller ^
  --noconfirm ^
  --clean ^
  --onefile ^
  --noconsole ^
  --name "FootnoteWatcher" ^
  --icon "%~dp0footnote.ico" ^
  --hidden-import "pystray._win32" ^
  --hidden-import "winotify" ^
  --hidden-import "PIL.ImageTk" ^
  --exclude-module "numpy" ^
  --exclude-module "pandas" ^
  --exclude-module "pyarrow" ^
  --exclude-module "scipy" ^
  --exclude-module "matplotlib" ^
  --exclude-module "torch" ^
  --exclude-module "transformers" ^
  --exclude-module "chromadb" ^
  --exclude-module "onnxruntime" ^
  --exclude-module "playwright" ^
  --exclude-module "edgar" ^
  --exclude-module "fastapi" ^
  --exclude-module "uvicorn" ^
  --exclude-module "yfinance" ^
  --exclude-module "lxml" ^
  --exclude-module "cryptography" ^
  --exclude-module "apscheduler" ^
  --exclude-module "requests" ^
  --exclude-module "sympy" ^
  --exclude-module "tokenizers" ^
  "%~dp0tray_watcher.py"

if errorlevel 1 (
    echo [ERROR] PyInstaller build failed!
    pause
    exit /b 1
)

echo.
echo SUCCESS! Ultra-light FootnoteWatcher.exe created at:
echo   %~dp0dist\FootnoteWatcher.exe
pause
