# Footnote Zero-Login Desktop Watcher (`desktop_agent`)

Lightweight Windows/macOS/Linux system-tray agent that monitors your Footnote watchlist in the background with **zero login**.

## Features
- **Shared Local Config (`watcher_config.json`):** Managed directly from the **Bell icon ("Watchlist & Alerts")** drawer in the Footnote web app (`http://localhost:5173`), or edited directly as JSON.
- **Live Polling (`APScheduler`):** Polls Finnhub real-time quotes (`FINNHUB_API_KEY`), local FastAPI, or `yfinance` every `60s`.
- **Cooldown Deduplication:** Respects `cooldown_minutes` (`240` min default) via `last_alerted_at` so volatile intraday drops trigger one crisp alert instead of spamming.
- **Native Desktop Toast + HTML Email:** Sends OS notifications via `plyer` and HTML alert emails (including the top 24h FinBERT news headline + deep link) via **Resend** (`RESEND_API_KEY`) or **SMTP** (`SMTP_HOST`).

## Quick Start
Double-click **`start_watcher.bat`** (runs `pythonw.exe` silently in the Windows system tray), or run in a terminal:

```powershell
..\backend\.venv\Scripts\python.exe tray_watcher.py
```

### CLI Verification Commands
```powershell
# Run one live poll check and exit
..\backend\.venv\Scripts\python.exe tray_watcher.py --check-once

# Trigger an immediate desktop toast + email test alert for NVDA
..\backend\.venv\Scripts\python.exe tray_watcher.py --test-alert NVDA
```
