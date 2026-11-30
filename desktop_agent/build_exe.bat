@echo off
setlocal
title Build FootnoteWatcher.exe
cd /d "%~dp0"

echo ============================================================================
echo   Building Standalone Windows Executable: dist\FootnoteWatcher.exe
echo ============================================================================

set PY="..\backend\.venv\Scripts\python.exe"
set PIP="..\backend\.venv\Scripts\pip.exe"

%PIP% install --quiet pyinstaller pystray Pillow plyer APScheduler requests python-dotenv

%PY% -m PyInstaller ^
  --noconfirm ^
  --clean ^
  --onefile ^
  --noconsole ^
  --name "FootnoteWatcher" ^
  --paths "..\backend" ^
  --hidden-import "plyer.platforms.win.notification" ^
  --hidden-import "pystray._win32" ^
  tray_watcher.py

echo.
echo Build complete! Standalone executable created at:
echo   %~dp0dist\FootnoteWatcher.exe
echo Upload dist\FootnoteWatcher.exe to GitHub Releases to distribute to users.
pause
