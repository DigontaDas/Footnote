@echo off
setlocal
title Build FootnoteWatcher.exe
cd /d "%~dp0"

echo ============================================================================
echo   Building Standalone Windows App: dist\FootnoteWatcher.exe
echo ============================================================================

set "PY=%~dp0..\backend\.venv\Scripts\python.exe"
set "PIP=%~dp0..\backend\.venv\Scripts\pip.exe"

if not exist "%PY%" (
    echo [ERROR] Python venv not found at %PY%
    pause
    exit /b 1
)

echo [1/2] Ensuring PyInstaller and desktop dependencies are installed...
"%PIP%" install --quiet pyinstaller pystray Pillow plyer winotify APScheduler requests python-dotenv
if errorlevel 1 (
    echo [ERROR] pip install failed. Check your internet connection.
    pause
    exit /b 1
)

echo [2/2] Compiling lightweight FootnoteWatcher.exe (this takes ~25 seconds)...
"%PY%" -m PyInstaller ^
  --noconfirm ^
  --clean ^
  --onefile ^
  --noconsole ^
  --name "FootnoteWatcher" ^
  --icon "%~dp0footnote.ico" ^
  --paths "%~dp0..\backend" ^
  --hidden-import "plyer.platforms.win.notification" ^
  --hidden-import "pystray._win32" ^
  --hidden-import "winotify" ^
  --hidden-import "PIL.ImageTk" ^
  --exclude-module "torch" ^
  --exclude-module "transformers" ^
  --exclude-module "chromadb" ^
  --exclude-module "onnxruntime" ^
  --exclude-module "scipy" ^
  --exclude-module "matplotlib" ^
  --exclude-module "playwright" ^
  --exclude-module "edgar" ^
  --exclude-module "fastapi" ^
  --exclude-module "uvicorn" ^
  --exclude-module "sympy" ^
  --exclude-module "tokenizers" ^
  "%~dp0tray_watcher.py"

if errorlevel 1 (
    echo [ERROR] PyInstaller build failed!
    pause
    exit /b 1
)

echo.
echo ============================================================================
echo   SUCCESS! Standalone Desktop App created at:
echo   %~dp0dist\FootnoteWatcher.exe
echo ============================================================================
echo You can copy FootnoteWatcher.exe to your Desktop or upload it to GitHub Releases.
pause
