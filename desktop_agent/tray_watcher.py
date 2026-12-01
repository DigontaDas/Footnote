"""
Module 2: Footnote Zero-Login Desktop Companion & System Tray Watcher (`desktop_agent/tray_watcher.py`).

When launched (e.g. double-clicking `start_watcher.bat`):
- Opens a sleek native Footnote Desktop Companion window (`tkinter`) so you immediately see
  live watched stocks, Finnhub/Resend connection status, Alert Email input, and a 1-click
  "Send Test Alert Now" button.
- Fires a native Windows 11 toast notification (`winotify`) on startup and on every triggered alert.
- Runs `pystray` in the Windows system tray (`[1]` oxidized-brass icon) so clicking
  "Minimize to Tray" hides the window while `APScheduler` keeps polling every 60s in the background!
- Supports CLI flags for automation/headless checks:
  - `--check-once`
  - `--test-alert NVDA`
  - `--tray-only` (start minimized directly to the system tray)
"""

from __future__ import annotations

import argparse
import datetime
import os
import sys
import threading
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

load_dotenv(ROOT_DIR / ".env", override=True)
load_dotenv(BACKEND_DIR / ".env", override=True)

from services.watchlist_alerts import (  # noqa: E402
    dispatch_watchlist_alert,
    read_watcher_config,
    send_desktop_toast,
    write_watcher_config,
)


def build_tray_icon_image(active: bool = True, size: int = 64) -> Image.Image:
    """Render the unified Footnote 3D Isometric Cube + `[1]` emblem (matches web favicon & 3D logo)."""
    s = 256
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    outline = (226, 163, 84, 240) if active else (139, 146, 165, 200)
    top_fill = (214, 138, 71, 255) if active else (110, 118, 134, 255)
    d.rounded_rectangle([(8, 8), (248, 248)], radius=52, fill=(13, 17, 26, 255), outline=outline, width=6)

    top_pts = [(128, 34), (216, 82), (128, 130), (40, 82)]
    left_pts = [(40, 82), (128, 130), (128, 224), (40, 176)]
    right_pts = [(216, 82), (128, 130), (128, 224), (216, 176)]
    d.polygon(top_pts, fill=top_fill)
    d.polygon(left_pts, fill=(32, 38, 52, 255))
    d.polygon(right_pts, fill=(20, 24, 34, 255))
    for poly in (top_pts, left_pts, right_pts):
        d.line(poly + [poly[0]], fill=outline, width=6)

    white = (248, 250, 252, 255)
    d.line([(92, 114), (74, 114), (74, 186), (92, 186)], fill=white, width=12)
    d.line([(164, 114), (182, 114), (182, 186), (164, 186)], fill=white, width=12)
    d.line([(131, 126), (131, 176)], fill=white, width=13)
    d.line([(116, 138), (131, 126)], fill=white, width=12)
    d.line([(116, 176), (146, 176)], fill=white, width=12)

    dot_color = (34, 197, 139, 255) if active else (239, 83, 80, 255)
    d.ellipse([(194, 194), (238, 238)], fill=dot_color, outline=(13, 17, 26, 255), width=7)

    if size != s:
        img = img.resize((size, size), Image.Resampling.LANCZOS)
    return img


def fetch_quote_for_watcher(ticker: str) -> Optional[Tuple[float, float]]:
    """Fetch `(current_price, intraday_change_pct)` via Finnhub -> local FastAPI -> yfinance."""
    load_dotenv(ROOT_DIR / ".env", override=True)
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


def evaluate_watchlist_cycle(force_check: bool = False) -> Dict[str, Any]:
    """Run one background polling pass across all enabled watchlist rules."""
    cfg = read_watcher_config()
    if not cfg.get("monitoring_enabled", True) and not force_check:
        return {"checked": 0, "triggered": 0, "quotes": {}}

    cooldown_sec = max(60, int(cfg.get("cooldown_minutes", 240)) * 60)
    now = time.time()
    checked = 0
    triggered = 0
    latest_quotes: Dict[str, Tuple[float, float]] = {}

    for rule in cfg.get("watchlist", []):
        if not rule.get("enabled", True):
            continue
        sym = str(rule.get("ticker", "")).strip().upper()
        if not sym:
            continue

        quote_pair = fetch_quote_for_watcher(sym)
        if not quote_pair:
            continue

        checked += 1
        price, change_pct = quote_pair
        latest_quotes[sym] = (price, change_pct)

        last_ts = rule.get("last_alerted_at")
        if last_ts and (now - float(last_ts)) < cooldown_sec:
            continue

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
    return {"checked": checked, "triggered": triggered, "quotes": latest_quotes, "time": ts_str}


class FootnoteDesktopCompanion:
    """Combines a visible Tkinter control window + background pystray system tray icon."""

    def __init__(self, start_minimized: bool = False) -> None:
        self.start_minimized = start_minimized
        self.scheduler = BackgroundScheduler(daemon=True)
        self.tray_icon = None
        self.root = None
        self.status_var = None
        self.email_var = None
        self.quotes_frame = None
        self.latest_quotes: Dict[str, Tuple[float, float]] = {}

    def is_monitoring(self) -> bool:
        return bool(read_watcher_config().get("monitoring_enabled", True))

    def open_webapp(self, *_args) -> None:
        url = read_watcher_config().get("web_app_url", "http://localhost:5173")
        webbrowser.open(url)

    def toggle_monitoring(self, *_args) -> None:
        cfg = read_watcher_config()
        next_state = not bool(cfg.get("monitoring_enabled", True))
        cfg["monitoring_enabled"] = next_state
        write_watcher_config(cfg)
        if self.tray_icon is not None:
            self.tray_icon.icon = build_tray_icon_image(active=next_state)
            self.tray_icon.update_menu()
        msg = "Monitoring resumed." if next_state else "Monitoring paused."
        send_desktop_toast("Footnote Watcher", msg)
        self._set_status(msg)

    def send_test_alert(self, *_args) -> None:
        def _worker():
            self._set_status("Dispatching live test alert (toast + email)...")
            cfg = read_watcher_config()
            wl = cfg.get("watchlist") or []
            sym = wl[0]["ticker"] if wl else "NVDA"
            res = dispatch_watchlist_alert(ticker=sym, is_test=True)
            self._set_status(
                f"Test alert sent for {sym} · Toast: {res['desktop_status']} · Email: {res['email_status']}"
            )

        threading.Thread(target=_worker, daemon=True).start()

    def _set_status(self, text: str) -> None:
        if self.root and self.status_var:
            try:
                self.root.after(0, lambda: self.status_var.set(text))
            except Exception:
                pass

    def _poll_and_refresh_ui(self) -> None:
        summary = evaluate_watchlist_cycle()
        self.latest_quotes = summary.get("quotes") or self.latest_quotes
        self._set_status(
            f"Last poll {summary.get('time', '--:--')} · Checked {summary['checked']} · Alerts {summary['triggered']}"
        )
        if self.root:
            try:
                self.root.after(0, self._render_watchlist_rows)
            except Exception:
                pass

    def _render_watchlist_rows(self) -> None:
        if not self.quotes_frame:
            return
        import tkinter as tk

        for child in self.quotes_frame.winfo_children():
            child.destroy()

        cfg = read_watcher_config()
        for r in cfg.get("watchlist", []):
            sym = r.get("ticker", "").upper()
            row = tk.Frame(self.quotes_frame, bg="#14161A", highlightbackground="#36281E", highlightthickness=1)
            row.pack(fill="x", pady=3)

            q = self.latest_quotes.get(sym)
            price_txt = f"${q[0]:,.2f} ({q[1]:+.2f}%)" if q else "Polling..."
            color = "#22C58B" if (q and q[1] >= 0) else ("#EF5350" if q else "#A19E98")

            tk.Label(row, text=sym, fg="#D68A47", bg="#14161A", font=("Consolas", 11, "bold"), width=7, anchor="w").pack(side="left", padx=8, pady=6)
            tk.Label(row, text=price_txt, fg=color, bg="#14161A", font=("Consolas", 10), anchor="w").pack(side="left", padx=4)
            thresh = f"Drop <= {r.get('drop_pct_threshold')}%" if r.get("drop_pct_threshold") is not None else ""
            tk.Label(row, text=thresh, fg="#706D68", bg="#14161A", font=("Consolas", 9), anchor="e").pack(side="right", padx=8)

    def _show_window(self, *_args) -> None:
        if self.root:
            self.root.after(0, lambda: (self.root.deiconify(), self.root.lift(), self.root.focus_force()))

    def _minimize_to_tray(self) -> None:
        if self.root:
            self.root.withdraw()
            send_desktop_toast(
                "Footnote Watcher Minimized",
                "Running quietly in the Windows system tray. Click the ^ arrow near your clock to reopen.",
            )

    def quit_app(self, *_args) -> None:
        try:
            self.scheduler.shutdown(wait=False)
        except Exception:
            pass
        if self.tray_icon:
            try:
                self.tray_icon.stop()
            except Exception:
                pass
        if self.root:
            try:
                self.root.after(0, self.root.destroy)
            except Exception:
                pass

    def _start_tray_thread(self) -> None:
        import pystray

        menu = pystray.Menu(
            pystray.MenuItem("Show Watcher Window", self._show_window, default=True),
            pystray.MenuItem("Open Footnote Web App", self.open_webapp),
            pystray.MenuItem(
                lambda _item: "Pause Monitoring" if self.is_monitoring() else "Resume Monitoring",
                self.toggle_monitoring,
            ),
            pystray.MenuItem("Send Test Alert Now", self.send_test_alert),
            pystray.Menu.SEPARATOR,
            pystray.MenuItem("Quit", self.quit_app),
        )
        self.tray_icon = pystray.Icon(
            "footnote_watcher",
            build_tray_icon_image(active=self.is_monitoring()),
            "Footnote Desktop Watcher",
            menu,
        )
        threading.Thread(target=self.tray_icon.run, daemon=True).start()

    def run(self) -> None:
        import tkinter as tk

        cfg = read_watcher_config()
        interval = max(15, int(cfg.get("poll_interval_seconds", 60)))
        self.scheduler.add_job(self._poll_and_refresh_ui, "interval", seconds=interval, id="watchlist_poll")
        self.scheduler.start()
        self._start_tray_thread()

        root = tk.Tk()
        self.root = root
        root.title("Footnote Desktop Watcher")
        root.geometry("500x490")
        root.configure(bg="#05070C")
        root.protocol("WM_DELETE_WINDOW", self._minimize_to_tray)

        # Apply unified Footnote 3D Cube [1] logo to Windows titlebar, taskbar & header
        from PIL import ImageTk

        self._window_icon = ImageTk.PhotoImage(build_tray_icon_image(active=True, size=64))
        self._header_logo = ImageTk.PhotoImage(build_tray_icon_image(active=True, size=40))
        root.iconphoto(True, self._window_icon)

        # Header with 3D Cube [1] Logo
        hdr = tk.Frame(root, bg="#0D111A", highlightbackground="#263145", highlightthickness=1)
        hdr.pack(fill="x", padx=14, pady=(14, 8))

        hdr_inner = tk.Frame(hdr, bg="#0D111A")
        hdr_inner.pack(fill="x", padx=12, pady=10)
        tk.Label(hdr_inner, image=self._header_logo, bg="#0D111A").pack(side="left", padx=(0, 12))

        hdr_text = tk.Frame(hdr_inner, bg="#0D111A")
        hdr_text.pack(side="left", fill="x", expand=True)
        tk.Label(hdr_text, text="FOOTNOTE  ·  DESKTOP WATCHER", fg="#E2A354", bg="#0D111A", font=("Consolas", 11, "bold"), anchor="w").pack(fill="x")

        fh_ok = bool(os.getenv("FINNHUB_API_KEY", "").strip())
        rs_ok = bool(os.getenv("RESEND_API_KEY", "").strip())
        keys_txt = f"Quotes: {'Finnhub Live' if fh_ok else 'Yahoo Live'}  ·  Email: {'Resend Ready' if rs_ok else 'Toast Only'}"
        tk.Label(hdr_text, text=keys_txt, fg="#9CA6BA", bg="#0D111A", font=("Consolas", 9), anchor="w").pack(fill="x", pady=(2, 0))

        # Alert Email Row
        email_box = tk.Frame(root, bg="#0D0E10")
        email_box.pack(fill="x", padx=14, pady=4)
        tk.Label(email_box, text="Alert Email:", fg="#A19E98", bg="#0D0E10", font=("Segoe UI", 9)).pack(side="left")
        self.email_var = tk.StringVar(value=cfg.get("alert_email", ""))
        tk.Entry(email_box, textvariable=self.email_var, bg="#14161A", fg="#F1EFEA", insertbackground="#D68A47", relief="flat", font=("Consolas", 10)).pack(side="left", fill="x", expand=True, padx=8, ipady=4)

        def save_email():
            c = read_watcher_config()
            c["alert_email"] = self.email_var.get().strip()
            write_watcher_config(c)
            self._set_status(f"Saved alert email: {c['alert_email'] or '(cleared)'}")

        tk.Button(email_box, text="Save", command=save_email, bg="#252931", fg="#F1EFEA", relief="flat", padx=10, pady=3, cursor="hand2").pack(side="right")

        # Watched Tickers List
        tk.Label(root, text="Watched Equities (Polls every 60s):", fg="#A19E98", bg="#0D0E10", font=("Segoe UI", 9, "bold")).pack(anchor="w", padx=14, pady=(10, 2))
        self.quotes_frame = tk.Frame(root, bg="#0D0E10")
        self.quotes_frame.pack(fill="both", expand=True, padx=14, pady=2)
        self._render_watchlist_rows()

        # Action Buttons
        btns = tk.Frame(root, bg="#0D0E10")
        btns.pack(fill="x", padx=14, pady=(8, 4))
        tk.Button(btns, text="Send Test Alert Now", command=self.send_test_alert, bg="#D68A47", fg="#0E0D0B", font=("Segoe UI", 9, "bold"), relief="flat", padx=12, pady=7, cursor="hand2").pack(side="left", fill="x", expand=True, padx=(0, 6))
        tk.Button(btns, text="Open Web App", command=self.open_webapp, bg="#252931", fg="#F1EFEA", font=("Segoe UI", 9), relief="flat", padx=12, pady=7, cursor="hand2").pack(side="right", fill="x", expand=True)

        btns2 = tk.Frame(root, bg="#0D0E10")
        btns2.pack(fill="x", padx=14, pady=(2, 8))
        tk.Button(btns2, text="Minimize to System Tray", command=self._minimize_to_tray, bg="#16181C", fg="#A19E98", relief="flat", padx=10, pady=5, cursor="hand2").pack(side="left", fill="x", expand=True, padx=(0, 6))
        tk.Button(btns2, text="Quit Watcher", command=self.quit_app, bg="#2A1616", fg="#EF5350", relief="flat", padx=10, pady=5, cursor="hand2").pack(side="right")

        # Live Status Bar
        self.status_var = tk.StringVar(value="Starting live quote poll...")
        tk.Label(root, textvariable=self.status_var, fg="#A19E98", bg="#16181C", font=("Consolas", 8), anchor="w", padx=10, pady=6).pack(fill="x", side="bottom")

        # Initial background poll + startup toast
        threading.Thread(target=self._poll_and_refresh_ui, daemon=True).start()
        send_desktop_toast(
            "Footnote Watcher Active",
            f"Monitoring {len(cfg.get('watchlist', []))} ticker(s). Click to open Footnote.",
            launch_url=cfg.get("web_app_url", "http://localhost:5173"),
        )

        if self.start_minimized:
            root.withdraw()

        root.mainloop()


def main() -> None:
    parser = argparse.ArgumentParser(description="Footnote Zero-Login Background Desktop Watcher")
    parser.add_argument("--check-once", action="store_true", help="Run a single watchlist poll cycle and exit")
    parser.add_argument("--test-alert", metavar="TICKER", help="Dispatch an immediate test alert for TICKER and exit")
    parser.add_argument("--tray-only", action="store_true", help="Start minimized directly in the system tray")
    args = parser.parse_args()

    if args.test_alert:
        res = dispatch_watchlist_alert(ticker=args.test_alert.upper(), is_test=True)
        print("Test alert dispatched:", res)
        return

    if args.check_once:
        summary = evaluate_watchlist_cycle(force_check=True)
        print("Single poll pass complete:", summary)
        return

    app = FootnoteDesktopCompanion(start_minimized=args.tray_only)
    app.run()


if __name__ == "__main__":
    main()
