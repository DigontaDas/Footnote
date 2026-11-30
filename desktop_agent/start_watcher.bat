@echo off
setlocal
title Footnote Desktop Watcher
cd /d "%~dp0"

set PY="..\backend\.venv\Scripts\python.exe"
if not exist %PY% (
    echo [ERROR] Python environment not found at ..\backend\.venv\Scripts\python.exe
    pause
    exit /b 1
)

echo Launching Footnote Desktop Companion & System Tray Watcher...
start "" "..\backend\.venv\Scripts\pythonw.exe" "%~dp0tray_watcher.py"
exit /b 0
