"""
Module 2: Footnote Zero-Login Background Desktop Tray Watcher (`desktop_agent/tray_watcher.py`).

Runs quietly in the Windows / macOS / Linux system tray with zero user login:
- Reads live local rules from `desktop_agent/watcher_config.json` (the exact file managed
  from the Footnote web app's "Watchlist & Alerts" bell drawer).
- Polls live US stock quotes via Finnhub (`FINNHUB_API_KEY`), local FastAPI (`/api/market/quotes`),
  or `yfinance` fallback using `APScheduler`.
- Enforces `cooldown_minutes` (`last_alerted_at`) so intraday drops trigger one crisp OS toast
  notification (`plyer`) + HTML email (`Resend` / `SMTP`) without spamming.
- System Tray Menu (`pystray`):
  1. Open Footnote Web App
  2. Pause / Resume Monitoring
  3. Send Test Alert
  4. Quit

Usage:
  ..\backend\.venv\Scripts\python.exe tray_watcher.py
  ..\backend\.venv\Scripts\python.exe tray_watcher.py --check-once
  ..\backend\.venv\Scripts\python.exe tray_watcher.py --test-alert NVDA
"""

from __future__ import annotations

import argparse
import datetime
import os
import sys
import time
import webbrowser
from pathlib import Path
from typing import Dict, Optional, Tuple

import requests
from apscheduler.schedulers.background import BackgroundScheduler
from dotenv import load_dotenv
from PIL import Image, ImageDraw

ROOT_DIR = Path(__file__).resolve().parent.parent
BACKEND_DIR = ROOT_DIR / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

load_dotenv(ROOT_DIR / ".env")
load_dotenv(BACKEND_DIR / ".env")

from services.watchlist_alerts import (  # noqa: E402
    dispatch_watchlist_alert,
    read_watcher_config,
    send_desktop_toast,
    write_watcher_config,
)


def build_tray_icon_image(active: bool = True) -> Image.Image:
    """Render a crisp 64x64 Footnote obsidian-and-brass `[1]` icon via Pillow."""
    img = Image.new("RGBA", (64, 64), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    # Rounded obsidian tile
    draw.rounded_rectangle([(2, 2), (61, 61)], radius=13, fill=(12, 14, 18, 255), outline=(212, 175, 55, 220), width=2)

    accent = (212, 175, 55, 255) if active else (139, 146, 165, 200)
    # Left bracket `[`
    draw.line([(20, 17), (14, 17), (14, 47), (20, 47)], fill=accent, width=3)
    # Right bracket `]`
    draw.line([(44, 17), (50, 17), (50, 47), (44, 47)], fill=accent, width=3)
    # Center `1` numeral
    draw.line([(33, 21), (33, 43)], fill=(243, 244, 246, 255), width=4)
    draw.line([(27, 26), (33, 21)], fill=(243, 244, 246, 255), width=3)
    draw.line([(27, 43), (39, 43)], fill=(243, 244, 246, 255), width=3)

    # Status indicator dot in bottom-right corner
    dot_color = (16, 185, 129, 255) if active else (239, 68, 68, 255)
    draw.ellipse([(48, 48), (59, 59)], fill=dot_color, outline=(12, 14, 18, 255), width=2)
    return img


def fetch_quote_for_watcher(ticker: str) -> Optional[Tuple[float, float]]:
    """
    Fetch `(current_price, intraday_change_pct)` using:
    1. Finnhub real-time quote REST endpoint (`FINNHUB_API_KEY`)
    2. Local Footnote FastAPI (`/api/company/{ticker}/quote`)
    3. Direct `yfinance` fallback
    """
    finnhub_key = os.getenv("FINNHUB_API_KEY", "").strip()
    if finnhub_key:
        try:
            r = requests.get(
                "https://finnhub.io/api/v1/quote",
                params={"symbol": ticker, "token": finnhub_key},
                timeout=6,
            )
            if r.ok:
                d = r.json()
                c_price = float(d.get("c") or 0.0)
                dp = float(d.get("dp") or 0.0)
                if c_price > 0:
                    return c_price, dp
        except Exception:
            pass

    api_base = os.getenv("FOOTNOTE_API_URL", "http://127.0.0.1:8000").rstrip("/")
    try:
        r = requests.get(f"{api_base}/api/company/{ticker}/quote", timeout=6)
        if r.ok:
            d = r.json()
            c_price = float(d.get("price") or 0.0)
            dp = float(d.get("price_change_pct") or 0.0)
            if c_price > 0:
                return c_price, dp
    except Exception:
        pass

    try:
        from services.market_data import get_live_quote

        q = get_live_quote(ticker)
        c_price = float(q.get("price") or 0.0)
        dp = float(q.get("price_change_pct") or 0.0)
        if c_price > 0:
            return c_price, dp
    except Exception:
        pass

    return None


def evaluate_watchlist_cycle(force_check: bool = False) -> Dict[str, int]:
    """Run one background polling pass across all enabled watchlist rules."""
    cfg = read_watcher_config()
    if not cfg.get("monitoring_enabled", True) and not force_check:
        return {"checked": 0, "triggered": 0}

    cooldown_sec = max(60, int(cfg.get("cooldown_minutes", 240)) * 60)
    now = time.time()
    checked = 0
    triggered = 0

    for rule in cfg.get("watchlist", []):
        if not rule.get("enabled", True):
            continue
        sym = str(rule.get("ticker", "")).strip().upper()
        if not sym:
            continue

        last_ts = rule.get("last_alerted_at")
        if last_ts and (now - float(last_ts)) < cooldown_sec:
            continue

        quote_pair = fetch_quote_for_watcher(sym)
        if not quote_pair:
            continue

        checked += 1
        price, change_pct = quote_pair
        drop_thresh = rule.get("drop_pct_threshold")
        price_below = rule.get("target_price_below")

        breach_reason = None
        if drop_thresh is not None and change_pct <= float(drop_thresh):
            breach_reason = f"Intraday drop {change_pct:+.2f}% breached {float(drop_thresh):+.1f}% rule"
        elif price_below is not None and price <= float(price_below):
            breach_reason = f"Price ${price:,.2f} fell below ${float(price_below):,.2f} target"

        if breach_reason:
            dispatch_watchlist_alert(ticker=sym, is_test=False, override_reason=breach_reason)
            triggered += 1

    ts_str = datetime.datetime.now().strftime("%H:%M:%S")
    print(f"[{ts_str}] Footnote Watcher polled {checked} ticker(s) · {triggered} alert(s) fired.")
    return {"checked": checked, "triggered": triggered}


class FootnoteTrayApp:
    def __init__(self) -> None:
        self.cfg = read_watcher_config()
        self.scheduler = BackgroundScheduler(daemon=True)
        self.icon = None

    def is_monitoring(self) -> bool:
        return bool(read_watcher_config().get("monitoring_enabled", True))

    def on_open_webapp(self, _icon=None, _item=None) -> None:
        url = read_watcher_config().get("web_app_url", "http://localhost:5173")
        webbrowser.open(url)

    def on_toggle_monitoring(self, icon=None, _item=None) -> None:
        cfg = read_watcher_config()
        next_state = not bool(cfg.get("monitoring_enabled", True))
        cfg["monitoring_enabled"] = next_state
        write_watcher_config(cfg)
        if icon is not None:
            icon.icon = build_tray_icon_image(active=next_state)
            icon.update_menu()
        send_desktop_toast(
            "Footnote Watcher",
            "Live watchlist monitoring resumed." if next_state else "Watchlist monitoring paused.",
        )

    def on_send_test_alert(self, _icon=None, _item=None) -> None:
        cfg = read_watcher_config()
        wl = cfg.get("watchlist") or []
        target_sym = wl[0]["ticker"] if wl else "NVDA"
        dispatch_watchlist_alert(ticker=target_sym, is_test=True)

    def on_quit(self, icon=None, _item=None) -> None:
        try:
            self.scheduler.shutdown(wait=False)
        except Exception:
            pass
        if icon is not None:
            icon.stop()

    def run(self) -> None:
        import pystray

        interval = max(15, int(self.cfg.get("poll_interval_seconds", 60)))
        self.scheduler.add_job(evaluate_watchlist_cycle, "interval", seconds=interval, id="watchlist_poll")
        self.scheduler.start()

        menu = pystray.Menu(
            pystray.MenuItem("Open Footnote Web App", self.on_open_webapp, default=True),
            pystray.MenuItem(
                lambda _item: "Pause Monitoring" if self.is_monitoring() else "Resume Monitoring",
                self.on_toggle_monitoring,
            ),
            pystray.MenuItem("Send Test Alert", self.on_send_test_alert),
            pystray.Menu.SEPARATOR,
            pystray.MenuItem("Quit", self.on_quit),
        )

        self.icon = pystray.Icon(
            "footnote_watcher",
            build_tray_icon_image(active=self.is_monitoring()),
            "Footnote Desktop Watcher",
            menu,
        )
        print(f"Footnote Tray Watcher active (polling every {interval}s). Right-click the [1] tray icon for controls.")
        evaluate_watchlist_cycle()
        self.icon.run()


def main() -> None:
    parser = argparse.ArgumentParser(description="Footnote Zero-Login Background Desktop Watcher")
    parser.add_argument("--check-once", action="store_true", help="Run a single watchlist poll cycle and exit")
    parser.add_argument("--test-alert", metavar="TICKER", help="Dispatch an immediate test alert for TICKER and exit")
    args = parser.parse_args()

    if args.test_alert:
        res = dispatch_watchlist_alert(ticker=args.test_alert.upper(), is_test=True)
        print("Test alert dispatched:", res)
        return

    if args.check_once:
        summary = evaluate_watchlist_cycle(force_check=True)
        print("Single poll pass complete:", summary)
        return

    app = FootnoteTrayApp()
    app.run()


if __name__ == "__main__":
    main()
