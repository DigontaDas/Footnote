@echo off
title Stop Footnote Services
echo Stopping Footnote local servers and tray watcher...
taskkill /FI "WINDOWTITLE eq Footnote Backend*" /T /F >nul 2>&1
taskkill /FI "WINDOWTITLE eq Footnote Web App*" /T /F >nul 2>&1
wmic process where "name='pythonw.exe' and commandline like '%%tray_watcher.py%%'" call terminate >nul 2>&1
echo Done. All Footnote background processes stopped.
timeout /t 2 >nul
