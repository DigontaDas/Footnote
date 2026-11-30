@echo off
setlocal
title Footnote Launcher
cd /d "%~dp0"

echo ============================================================================
echo   FOOTNOTE — Local PC Launcher (Backend + Web App + System Tray Watcher)
echo ============================================================================

if not exist ".env" (
    if exist ".env.example" (
        copy ".env.example" ".env" >nul
        echo [INFO] Created .env from .env.example. Add your API keys to .env anytime.
    )
)

if not exist "backend\.venv\Scripts\python.exe" (
    echo [ERROR] Python virtual environment not found at backend\.venv
    echo Run: cd backend ^&^& python -m venv .venv ^&^& .venv\Scripts\pip install -r requirements.txt
    pause
    exit /b 1
)

echo [1/3] Starting FastAPI Backend on http://127.0.0.1:8000 ...
start "Footnote Backend (Port 8000)" /min cmd /c "cd /d "%~dp0backend" && "%~dp0backend\.venv\Scripts\uvicorn.exe" main:app --host 127.0.0.1 --port 8000"

echo [2/3] Starting React Vite Frontend on http://localhost:5173 ...
start "Footnote Web App (Port 5173)" /min cmd /c "cd /d "%~dp0frontend" && npm run dev -- --host --port 5173"

echo [3/3] Starting Background System-Tray Watcher ...
start "" "%~dp0backend\.venv\Scripts\pythonw.exe" "%~dp0desktop_agent\tray_watcher.py"

timeout /t 3 /nobreak >nul
echo Opening http://localhost:5173 in your browser...
start "" "http://localhost:5173"

echo.
echo Footnote is running!
echo   - Web App:     http://localhost:5173
echo   - API Docs:    http://127.0.0.1:8000/docs
echo   - Tray Agent:  Look for the gold [1] icon in your Windows system tray
echo   - Admin Panel: Press Ctrl+Shift+A inside the web app
echo.
pause
