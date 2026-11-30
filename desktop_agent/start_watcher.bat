@echo off
title Footnote Background Desktop Watcher
cd /d "%~dp0"
start "" "..\backend\.venv\Scripts\pythonw.exe" "%~dp0tray_watcher.py"
echo Footnote Watcher launched in the Windows system tray.
