"""
Footnote Desktop Companion & System Tray Watcher (`desktop_agent/tray_watcher.py`).

Ultra-lightweight standalone Windows desktop app (~14 MB .exe, zero pandas/numpy/torch):
- Unified Footnote 3D Cube `[1]` logo in EXE icon, titlebar, taskbar, tray, and header
- Live US, Global (Yahoo Finance v8 JSON), and Bangladesh DSE (StockChartBD JSON, BDT) quotes
- Native interactive 30-day area-line price graph + per-stock inline sparkline charts (`tk.Canvas`)
- Add/remove watched stocks directly inside the desktop window (synced with `watcher_config.json`)
- Native Windows 11 toast notifications (`winotify`) + Resend/SMTP email drop alerts with cooldown
- Minimize to Windows System Tray (`pystray`) with 60-second background polling
"""

from __future__ import annotations

import argparse
import datetime
import html as html_lib
import json
import os
import smtplib
import sys
import threading
import time
import urllib.parse
import urllib.request
import webbrowser
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from PIL import Image, ImageDraw

# Resolve paths cleanly whether running from source or PyInstaller --onefile .exe
if getattr(sys, "frozen", False):
    APP_DIR = Path(sys.executable).resolve().parent
else:
    APP_DIR = Path(__file__).resolve().parent

# Locate config & .env (supports running from desktop_agent/dist/ OR copied anywhere like Desktop)
CONFIG_CANDIDATES = [
    APP_DIR / "watcher_config.json",
    APP_DIR.parent / "watcher_config.json",
]
CONFIG_PATH = next((p for p in CONFIG_CANDIDATES if p.exists()), APP_DIR / "watcher_config.json")

ENV_CANDIDATES = [
    APP_DIR / ".env",
    APP_DIR.parent / ".env",
    APP_DIR.parent.parent / ".env",
]

USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"

DEFAULT_CONFIG: Dict[str, Any] = {
    "alert_email": "",
    "web_app_url": "https://footnote-stock.vercel.app",
    "poll_interval_seconds": 60,
    "cooldown_minutes": 240,
    "monitoring_enabled": True,
    "watchlist": [
        {"ticker": "NVDA", "drop_pct_threshold": -3.0, "target_price_below": None, "enabled": True, "last_alerted_at": None},
        {"ticker": "AAPL", "drop_pct_threshold": -2.5, "target_price_below": None, "enabled": True, "last_alerted_at": None},
        {"ticker": "GP.BD", "drop_pct_threshold": -2.5, "target_price_below": None, "enabled": True, "last_alerted_at": None},
    ],
}

_DSE_COMPANIES_CACHE: List[Dict[str, Any]] = []


def _get_dse_companies_cached() -> List[Dict[str, Any]]:
    global _DSE_COMPANIES_CACHE
    if _DSE_COMPANIES_CACHE:
        return _DSE_COMPANIES_CACHE
    raw = _http_get_json("https://stockchartbd.com/api/v1.php?endpoint=companies", timeout=8.0)
    comps = (raw or {}).get("companies") or []
    if comps:
        _DSE_COMPANIES_CACHE = comps
    return _DSE_COMPANIES_CACHE


def resolve_company_to_symbol(raw_query: str) -> Tuple[Optional[str], str]:
    """
    Resolve a plain company name or partial name (e.g. 'square', 'grameenphone', 'toyota', 'nvidia')
    into its exact trading symbol using Bangladesh DSE (413 companies) + Yahoo Finance Global Search.
    Returns `(symbol, matched_name)`.
    """
    q = (raw_query or "").strip()
    if not q:
        return None, ""
    q_up = q.upper()
    q_low = q.lower()

    # 1. If already a valid live symbol (e.g. NVDA, GP.BD, RELIANCE.NS), accept directly
    if "." in q_up or (len(q_up) <= 5 and q_up.isalnum()):
        direct = fetch_quote_and_chart(q_up)
        if direct:
            return q_up, q_up

    # 2. Search all 413 Bangladesh DSE companies first (great for 'square', 'grameenphone', 'beximco', 'brac', 'walton')
    dse_hits = []
    for c in _get_dse_companies_cached():
        code = str(c.get("symbol") or "").strip().upper()
        name = str(c.get("name") or "").strip()
        if not code:
            continue
        code_l = code.lower()
        name_l = name.lower()
        score = 0
        if code_l == q_low or f"{code_l}.bd" == q_low:
            score = 100
        elif code_l.startswith(q_low):
            score = 85
        elif name_l.startswith(q_low):
            score = 80
        elif q_low in name_l or q_low in code_l:
            score = 60
        if score > 0:
            mcap = float(c.get("market_cap_mn") or 0.0)
            dse_hits.append((score, mcap, f"{code}.BD", name))
    if dse_hits:
        dse_hits.sort(key=lambda x: (x[0], x[1]), reverse=True)
        return dse_hits[0][2], dse_hits[0][3]

    # 3. Worldwide Yahoo Finance autocomplete search (US, India, Japan, Korea, UK, EU, etc.)
    yf_url = (
        "https://query2.finance.yahoo.com/v1/finance/search"
        f"?q={urllib.parse.quote(q)}&quotesCount=6&newsCount=0&enableFuzzyQuery=true"
    )
    raw = _http_get_json(yf_url, timeout=6.0)
    for item in (raw or {}).get("quotes") or []:
        if str(item.get("quoteType") or "").upper() in {"EQUITY", "ETF"}:
            sym = str(item.get("symbol") or "").strip().upper()
            name = str(item.get("longname") or item.get("shortname") or sym).strip()
            if sym:
                return sym, name

    return None, ""


# ---------------------------------------------------------------------------
# Lightweight `.env` & Local JSON Config Helpers (Zero External Dependencies)
# ---------------------------------------------------------------------------

def load_local_env() -> Dict[str, str]:
    env_map: Dict[str, str] = {}
    for p in ENV_CANDIDATES:
        if not p.exists():
            continue
        try:
            for line in p.read_text(encoding="utf-8", errors="ignore").splitlines():
                line = line.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                k, v = line.split("=", 1)
                k = k.strip()
                v = v.strip().strip('"').strip("'")
                if k and v:
                    env_map[k] = v
                    os.environ.setdefault(k, v)
        except Exception:
            pass
    return env_map


def read_config() -> Dict[str, Any]:
    if not CONFIG_PATH.exists():
        write_config(DEFAULT_CONFIG)
        return json.loads(json.dumps(DEFAULT_CONFIG))
    try:
        data = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
        for k, v in DEFAULT_CONFIG.items():
            data.setdefault(k, v)
        return data
    except Exception:
        return json.loads(json.dumps(DEFAULT_CONFIG))


def write_config(cfg: Dict[str, Any]) -> None:
    try:
        CONFIG_PATH.parent.mkdir(parents=True, exist_ok=True)
        CONFIG_PATH.write_text(json.dumps(cfg, indent=2), encoding="utf-8")
    except Exception:
        pass


# ---------------------------------------------------------------------------
# Lightweight Live Quotes + 30-Day Chart Data (US, Global, Bangladesh DSE)
# ---------------------------------------------------------------------------

def _http_get_json(url: str, timeout: float = 8.0) -> Optional[Dict[str, Any]]:
    try:
        req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "application/json"})
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return json.loads(resp.read().decode("utf-8", "ignore"))
    except Exception:
        return None


def fetch_quote_and_chart(symbol: str) -> Optional[Dict[str, Any]]:
    """
    Returns `{symbol, price, change_pct, currency, history: [float, ...]}`
    Supports US, Global (Yahoo v8 JSON), and Bangladesh DSE (`*.BD` via StockChartBD).
    """
    sym = symbol.strip().upper()
    if not sym:
        return None

    # 1. Bangladesh Dhaka Stock Exchange (.BD / .DSE)
    if sym.endswith(".BD") or sym.endswith(".DSE"):
        code = sym[:-4] if sym.endswith(".DSE") else sym[:-3]
        q_raw = _http_get_json(f"https://stockchartbd.com/api/v1.php?endpoint=quote&symbol={urllib.parse.quote(code)}")
        if not q_raw or not q_raw.get("ok") or not isinstance(q_raw.get("quote"), dict):
            return None
        q = q_raw["quote"]
        price = float(q.get("close") or q.get("open") or 0.0)
        prev = float(q.get("previous_close") or price)
        chg_pct = float(q.get("change_percent")) if q.get("change_percent") is not None else (
            ((price - prev) / prev * 100.0) if prev > 0 else 0.0
        )
        h_raw = _http_get_json(f"https://stockchartbd.com/api/v1.php?endpoint=history&symbol={urllib.parse.quote(code)}&limit=30")
        hist = [float(r["close"]) for r in ((h_raw or {}).get("history") or []) if isinstance(r.get("close"), (int, float)) and r["close"] > 0]
        hist.reverse()
        if not hist and price > 0:
            hist = [prev, price]
        return {"symbol": sym, "price": round(price, 2), "change_pct": round(chg_pct, 2), "currency": "৳", "history": hist[-30:]}

    # 2. US & Global Stocks via Yahoo Finance v8 public chart JSON (includes 1-month daily sparkline!)
    url = f"https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(sym)}?range=1mo&interval=1d"
    raw = _http_get_json(url, timeout=8.0)
    try:
        res = (raw or {}).get("chart", {}).get("result", [])[0]
        meta = res.get("meta", {})
        closes_raw = res.get("indicators", {}).get("quote", [{}])[0].get("close", [])
        hist = [round(float(c), 2) for c in closes_raw if isinstance(c, (int, float)) and c > 0]
        price = float(meta.get("regularMarketPrice") or (hist[-1] if hist else 0.0))
        prev = float(meta.get("previousClose") or (hist[-2] if len(hist) >= 2 else price))
        chg_pct = ((price - prev) / prev * 100.0) if prev > 0 else 0.0
        curr_code = str(meta.get("currency") or "USD").upper()
        curr_sym = {"USD": "$", "EUR": "€", "GBP": "£", "GBp": "£", "JPY": "¥", "INR": "₹", "KRW": "₩", "BDT": "৳"}.get(curr_code, f"{curr_code} ")
        if price > 0:
            return {"symbol": sym, "price": round(price, 2), "change_pct": round(chg_pct, 2), "currency": curr_sym, "history": hist[-30:]}
    except Exception:
        pass
    return None


# ---------------------------------------------------------------------------
# Notifications: Native Windows 11 Toast (`winotify`) + Resend / SMTP Email
# ---------------------------------------------------------------------------

def send_desktop_toast(title: str, message: str, launch_url: Optional[str] = None) -> Tuple[bool, str]:
    if os.name == "nt":
        try:
            from winotify import Notification, audio

            toast = Notification(app_id="Footnote Desktop Watcher", title=title[:80], msg=message[:240], duration="short")
            toast.set_audio(audio.Default, loop=False)
            if launch_url and launch_url.startswith(("http://", "https://")):
                toast.add_actions(label="Open in Footnote", launch=launch_url)
            toast.show()
            return True, "winotify_sent"
        except Exception:
            pass
    return False, "toast_unavailable"


def send_alert_email(to_email: str, sym: str, price_str: str, chg_pct: float, reason: str, web_url: str) -> Tuple[bool, str]:
    if not to_email:
        return False, "no_email_set"
    load_local_env()
    safe_base = web_url.strip() if web_url.strip().startswith(("http://", "https://")) else "https://footnote-frontend.vercel.app"
    link = f"{safe_base.rstrip('/')}/?ticker={html_lib.escape(sym, quote=True)}"
    subject = f"Footnote Alert: {sym} {chg_pct:+.2f}% ({price_str})"
    body_html = f"""
    <div style="font-family:Segoe UI,sans-serif;max-width:520px;margin:0 auto;background:#05070C;color:#F3F5F9;border:1px solid #263145;border-radius:8px;padding:22px;">
      <div style="font-size:11px;letter-spacing:0.14em;text-transform:uppercase;color:#E2A354;">Footnote Desktop Alert</div>
      <h2 style="margin:8px 0 4px;font-size:21px;color:#FFFFFF;">{html_lib.escape(sym)} · {html_lib.escape(price_str)} ({chg_pct:+.2f}%)</h2>
      <p style="margin:0 0 16px;font-size:13px;color:#9CA6BA;">Trigger: {html_lib.escape(reason)}</p>
      <a href="{link}" style="display:inline-block;background:#E2A354;color:#05070C;text-decoration:none;font-weight:600;font-size:13px;padding:9px 16px;border-radius:6px;">Open {html_lib.escape(sym)} in Footnote →</a>
    </div>
    """

    resend_key = os.getenv("RESEND_API_KEY", "").strip()
    if resend_key:
        try:
            payload = json.dumps({
                "from": os.getenv("RESEND_FROM_EMAIL", "Footnote Alerts <onboarding@resend.dev>"),
                "to": [to_email],
                "subject": subject,
                "html": body_html,
            }).encode("utf-8")
            req = urllib.request.Request(
                "https://api.resend.com/emails",
                data=payload,
                headers={"Authorization": f"Bearer {resend_key}", "Content-Type": "application/json", "User-Agent": USER_AGENT},
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=10) as resp:
                if 200 <= resp.status < 300:
                    return True, "resend_sent"
        except Exception as exc:
            return False, f"resend_error ({exc})"

    smtp_host = os.getenv("SMTP_HOST", "").strip()
    if smtp_host:
        try:
            msg = MIMEMultipart("alternative")
            msg["Subject"] = subject
            msg["From"] = os.getenv("SMTP_FROM", os.getenv("SMTP_USER", "alerts@footnote.app"))
            msg["To"] = to_email
            msg.attach(MIMEText(body_html, "html"))
            with smtplib.SMTP(smtp_host, int(os.getenv("SMTP_PORT", "587")), timeout=10) as srv:
                srv.starttls()
                if os.getenv("SMTP_USER"):
                    srv.login(os.getenv("SMTP_USER", ""), os.getenv("SMTP_PASS", ""))
                srv.sendmail(msg["From"], [to_email], msg.as_string())
            return True, "smtp_sent"
        except Exception as exc:
            return False, f"smtp_error ({exc})"

    return False, "toast_only (set RESEND_API_KEY in .env for email)"


# ---------------------------------------------------------------------------
# Unified Footnote 3D Cube `[1]` Icon Generator
# ---------------------------------------------------------------------------

def build_cube_icon_image(active: bool = True, size: int = 64) -> Image.Image:
    s = 256
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    outline = (226, 163, 84, 245) if active else (139, 146, 165, 200)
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


# ---------------------------------------------------------------------------
# Polling Engine
# ---------------------------------------------------------------------------

def evaluate_watchlist_cycle(force_check: bool = False) -> Dict[str, Any]:
    cfg = read_config()
    if not cfg.get("monitoring_enabled", True) and not force_check:
        return {"checked": 0, "triggered": 0, "quotes": {}, "time": datetime.datetime.now().strftime("%H:%M:%S")}

    cooldown_sec = max(60, int(cfg.get("cooldown_minutes", 240)) * 60)
    now = time.time()
    checked = 0
    triggered = 0
    quotes_map: Dict[str, Dict[str, Any]] = {}

    for rule in cfg.get("watchlist", []):
        if not rule.get("enabled", True):
            continue
        sym = str(rule.get("ticker") or "").strip().upper()
        if not sym:
            continue

        q = fetch_quote_and_chart(sym)
        if not q:
            continue
        checked += 1
        quotes_map[sym] = q

        last_at = rule.get("last_alerted_at")
        if last_at and (now - float(last_at)) < cooldown_sec:
            continue

        drop_t = rule.get("drop_pct_threshold")
        price_below = rule.get("target_price_below")
        reason = None
        if drop_t is not None and q["change_pct"] <= float(drop_t):
            reason = f"Intraday drop {q['change_pct']:+.2f}% breached {float(drop_t):+.1f}% rule"
        elif price_below is not None and q["price"] <= float(price_below):
            reason = f"Price {q['currency']}{q['price']:,.2f} fell below {q['currency']}{float(price_below):,.2f}"

        if reason:
            p_str = f"{q['currency']}{q['price']:,.2f}"
            web_url = cfg.get("web_app_url", "https://footnote-frontend.vercel.app")
            send_desktop_toast(f"Footnote Alert: {sym} {q['change_pct']:+.2f}%", f"{p_str} · {reason}", f"{web_url.rstrip('/')}/?ticker={sym}")
            send_alert_email(cfg.get("alert_email", ""), sym, p_str, q["change_pct"], reason, web_url)
            rule["last_alerted_at"] = now
            triggered += 1

    if triggered > 0:
        write_config(cfg)

    return {
        "checked": checked,
        "triggered": triggered,
        "quotes": quotes_map,
        "time": datetime.datetime.now().strftime("%H:%M:%S"),
    }


# ---------------------------------------------------------------------------
# Native Desktop Companion Window (with Live 30-Day Graph + Sparklines!)
# ---------------------------------------------------------------------------

class FootnoteDesktopApp:
    def __init__(self, start_minimized: bool = False) -> None:
        self.start_minimized = start_minimized
        self.stop_event = threading.Event()
        self.tray_icon = None
        self.root = None
        self.status_var = None
        self.email_var = None
        self.add_sym_var = None
        self.quotes_frame = None
        self.chart_canvas = None
        self.chart_title_var = None
        self.selected_symbol: Optional[str] = None
        self.latest_quotes: Dict[str, Dict[str, Any]] = {}

    def open_webapp(self, *_args) -> None:
        url = read_config().get("web_app_url", "https://footnote-frontend.vercel.app")
        sym = self.selected_symbol
        target = f"{url.rstrip('/')}/?ticker={sym}" if sym else url
        webbrowser.open(target)

    def toggle_monitoring(self, *_args) -> None:
        cfg = read_config()
        nxt = not bool(cfg.get("monitoring_enabled", True))
        cfg["monitoring_enabled"] = nxt
        write_config(cfg)
        if self.tray_icon:
            self.tray_icon.icon = build_cube_icon_image(active=nxt, size=64)
            self.tray_icon.update_menu()
        msg = "Monitoring resumed." if nxt else "Monitoring paused."
        send_desktop_toast("Footnote Watcher", msg)
        self._set_status(msg)

    def send_test_alert(self, *_args) -> None:
        def _worker():
            self._set_status("Sending live test alert...")
            cfg = read_config()
            sym = self.selected_symbol or ((cfg.get("watchlist") or [{}])[0].get("ticker") or "NVDA")
            q = self.latest_quotes.get(sym) or fetch_quote_and_chart(sym) or {"price": 0.0, "change_pct": 0.0, "currency": "$"}
            p_str = f"{q['currency']}{q['price']:,.2f}"
            web_url = cfg.get("web_app_url", "https://footnote-frontend.vercel.app")
            _, t_st = send_desktop_toast(f"Footnote Test: {sym} {q['change_pct']:+.2f}%", f"{p_str} · Desktop & email alerts are active!", f"{web_url.rstrip('/')}/?ticker={sym}")
            _, e_st = send_alert_email(cfg.get("alert_email", ""), sym, p_str, q["change_pct"], "Manual test alert", web_url)
            self._set_status(f"Test sent for {sym} · Toast: {t_st} · Email: {e_st}")

        threading.Thread(target=_worker, daemon=True).start()

    def _set_status(self, text: str) -> None:
        if self.root and self.status_var:
            try:
                self.root.after(0, lambda: self.status_var.set(text))
            except Exception:
                pass

    def _draw_sparkline(self, canvas, pts: List[float], is_up: bool) -> None:
        w, h = 74, 24
        canvas.delete("all")
        if len(pts) < 2:
            return
        mn, mx = min(pts), max(pts)
        span = (mx - mn) or 1.0
        coords = []
        for i, v in enumerate(pts):
            x = 2 + (i / (len(pts) - 1)) * (w - 4)
            y = (h - 3) - ((v - mn) / span) * (h - 6)
            coords.extend([x, y])
        color = "#22C58B" if is_up else "#EF5350"
        canvas.create_line(*coords, fill=color, width=1.6, smooth=True)

    def _render_main_chart(self) -> None:
        if not self.chart_canvas or not self.chart_title_var:
            return
        c = self.chart_canvas
        c.delete("all")
        w = max(440, c.winfo_width() or 460)
        h = 112

        sym = self.selected_symbol
        if not sym or sym not in self.latest_quotes:
            if self.latest_quotes:
                sym = next(iter(self.latest_quotes.keys()))
                self.selected_symbol = sym
            else:
                self.chart_title_var.set("Loading live 30-day price graph...")
                return

        q = self.latest_quotes[sym]
        pts = q.get("history") or []
        is_up = q["change_pct"] >= 0
        color = "#22C58B" if is_up else "#EF5350"
        fill_stipple = "#0F2922" if is_up else "#2B1418"

        self.chart_title_var.set(
            f"{sym}  ·  {q['currency']}{q['price']:,.2f}  ({q['change_pct']:+.2f}%)  ·  30-Day Trend"
        )

        # Subtle horizontal grid lines
        for gy in (24, 56, 88):
            c.create_line(8, gy, w - 8, gy, fill="#1A2232", dash=(2, 4))

        if len(pts) < 2:
            c.create_text(w // 2, h // 2, text="Awaiting historical points...", fill="#667185", font=("Consolas", 9))
            return

        mn, mx = min(pts), max(pts)
        span = (mx - mn) or 1.0
        pad_l, pad_r, pad_t, pad_b = 10, 62, 14, 16
        plot_w = w - pad_l - pad_r
        plot_h = h - pad_t - pad_b

        line_pts: List[float] = []
        for i, v in enumerate(pts):
            x = pad_l + (i / (len(pts) - 1)) * plot_w
            y = pad_t + plot_h - ((v - mn) / span) * plot_h
            line_pts.extend([x, y])

        poly_pts = [pad_l, pad_t + plot_h] + line_pts + [pad_l + plot_w, pad_t + plot_h]
        c.create_polygon(*poly_pts, fill=fill_stipple, outline="")
        c.create_line(*line_pts, fill=color, width=2.0, smooth=True)

        # Last point glow dot + high/low axis labels
        lx, ly = line_pts[-2], line_pts[-1]
        c.create_oval(lx - 3.5, ly - 3.5, lx + 3.5, ly + 3.5, fill=color, outline="#F3F5F9", width=1)
        c.create_text(w - 6, pad_t + 2, text=f"{q['currency']}{mx:,.1f}", anchor="e", fill="#9CA6BA", font=("Consolas", 8))
        c.create_text(w - 6, pad_t + plot_h, text=f"{q['currency']}{mn:,.1f}", anchor="e", fill="#667185", font=("Consolas", 8))

    def _render_watchlist_rows(self) -> None:
        if not self.quotes_frame:
            return
        import tkinter as tk

        for child in self.quotes_frame.winfo_children():
            child.destroy()

        cfg = read_config()
        for r in cfg.get("watchlist", []):
            sym = str(r.get("ticker") or "").upper()
            is_sel = sym == self.selected_symbol
            border_col = "#E2A354" if is_sel else "#1E2738"
            row = tk.Frame(self.quotes_frame, bg="#0D111A", highlightbackground=border_col, highlightthickness=1, cursor="hand2")
            row.pack(fill="x", pady=3)

            def _select(_e=None, s=sym):
                self.selected_symbol = s
                self._render_watchlist_rows()
                self._render_main_chart()

            row.bind("<Button-1>", _select)

            q = self.latest_quotes.get(sym)
            price_txt = f"{q['currency']}{q['price']:,.2f} ({q['change_pct']:+.2f}%)" if q else "Syncing..."
            color = "#22C58B" if (q and q["change_pct"] >= 0) else ("#EF5350" if q else "#9CA6BA")

            lbl_sym = tk.Label(row, text=sym, fg="#E2A354", bg="#0D111A", font=("Consolas", 10, "bold"), width=11, anchor="w", cursor="hand2")
            lbl_sym.pack(side="left", padx=(8, 4), pady=6)
            lbl_sym.bind("<Button-1>", _select)

            lbl_p = tk.Label(row, text=price_txt, fg=color, bg="#0D111A", font=("Consolas", 9), anchor="w", cursor="hand2")
            lbl_p.pack(side="left", padx=4)
            lbl_p.bind("<Button-1>", _select)

            # Remove button
            def _remove(s=sym):
                c_cfg = read_config()
                c_cfg["watchlist"] = [x for x in c_cfg.get("watchlist", []) if str(x.get("ticker", "")).upper() != s]
                write_config(c_cfg)
                if self.selected_symbol == s:
                    self.selected_symbol = None
                self._render_watchlist_rows()
                self._render_main_chart()

            tk.Button(row, text="×", command=_remove, bg="#0D111A", fg="#667185", activeforeground="#EF5350", activebackground="#0D111A", relief="flat", font=("Segoe UI", 10, "bold"), cursor="hand2").pack(side="right", padx=(2, 6))

            # Mini inline sparkline canvas
            sp = tk.Canvas(row, width=74, height=24, bg="#0D111A", highlightthickness=0, cursor="hand2")
            sp.pack(side="right", padx=4, pady=3)
            sp.bind("<Button-1>", _select)
            if q and q.get("history"):
                self._draw_sparkline(sp, q["history"], q["change_pct"] >= 0)

    def _poll_once_async(self) -> None:
        def _run():
            summary = evaluate_watchlist_cycle()
            if summary.get("quotes"):
                self.latest_quotes.update(summary["quotes"])
            self._set_status(
                f"Last sync {summary.get('time', '--:--')} · Watched {summary['checked']} · Alerts {summary['triggered']}"
            )
            if self.root:
                try:
                    self.root.after(0, lambda: (self._render_watchlist_rows(), self._render_main_chart()))
                except Exception:
                    pass

        threading.Thread(target=_run, daemon=True).start()

    def _background_poll_loop(self) -> None:
        while not self.stop_event.is_set():
            cfg = read_config()
            interval = max(20, int(cfg.get("poll_interval_seconds", 60)))
            self._poll_once_async()
            self.stop_event.wait(interval)

    def _show_window(self, *_args) -> None:
        if self.root:
            self.root.after(0, lambda: (self.root.deiconify(), self.root.lift(), self.root.focus_force()))

    def _minimize_to_tray(self) -> None:
        if self.root:
            self.root.withdraw()
            send_desktop_toast("Footnote Minimized to Tray", "Still monitoring your stocks in the background. Click the ^ tray icon to reopen.")

    def quit_app(self, *_args) -> None:
        self.stop_event.set()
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
            pystray.MenuItem("Show Footnote Window", self._show_window, default=True),
            pystray.MenuItem("Open Footnote Web App", self.open_webapp),
            pystray.MenuItem(lambda _i: "Pause Monitoring" if read_config().get("monitoring_enabled", True) else "Resume Monitoring", self.toggle_monitoring),
            pystray.MenuItem("Send Test Alert Now", self.send_test_alert),
            pystray.Menu.SEPARATOR,
            pystray.MenuItem("Quit", self.quit_app),
        )
        self.tray_icon = pystray.Icon("footnote_watcher", build_cube_icon_image(active=True, size=64), "Footnote Desktop", menu)
        threading.Thread(target=self.tray_icon.run, daemon=True).start()

    def run(self) -> None:
        import tkinter as tk
        from PIL import ImageTk

        load_local_env()
        cfg = read_config()
        self._start_tray_thread()

        root = tk.Tk()
        self.root = root
        root.title("Footnote Desktop")
        root.geometry("510x620")
        root.configure(bg="#05070C")
        root.protocol("WM_DELETE_WINDOW", self._minimize_to_tray)

        self._win_icon = ImageTk.PhotoImage(build_cube_icon_image(active=True, size=64))
        self._hdr_logo = ImageTk.PhotoImage(build_cube_icon_image(active=True, size=40))
        root.iconphoto(True, self._win_icon)

        # Header with Unified 3D Cube [1] Logo
        hdr = tk.Frame(root, bg="#0D111A", highlightbackground="#263145", highlightthickness=1)
        hdr.pack(fill="x", padx=14, pady=(12, 8))
        hdr_in = tk.Frame(hdr, bg="#0D111A")
        hdr_in.pack(fill="x", padx=12, pady=9)
        tk.Label(hdr_in, image=self._hdr_logo, bg="#0D111A").pack(side="left", padx=(0, 12))
        hdr_txt = tk.Frame(hdr_in, bg="#0D111A")
        hdr_txt.pack(side="left", fill="x", expand=True)
        tk.Label(hdr_txt, text="FOOTNOTE  ·  DESKTOP COMPANION", fg="#E2A354", bg="#0D111A", font=("Consolas", 11, "bold"), anchor="w").pack(fill="x")
        rs_ok = bool(os.getenv("RESEND_API_KEY", "").strip())
        tk.Label(hdr_txt, text=f"Global & Bangladesh DSE Live  ·  {'Email + Toast' if rs_ok else 'Windows Toast Alerts'}", fg="#9CA6BA", bg="#0D111A", font=("Consolas", 9), anchor="w").pack(fill="x", pady=(2, 0))

        # Live 30-Day Interactive Graph Card
        chart_card = tk.Frame(root, bg="#0D111A", highlightbackground="#1E2738", highlightthickness=1)
        chart_card.pack(fill="x", padx=14, pady=(0, 8))
        self.chart_title_var = tk.StringVar(value="Syncing live 30-day trend graph...")
        tk.Label(chart_card, textvariable=self.chart_title_var, fg="#F3F5F9", bg="#0D111A", font=("Consolas", 10, "bold"), anchor="w").pack(fill="x", padx=10, pady=(7, 2))
        self.chart_canvas = tk.Canvas(chart_card, height=112, bg="#090C13", highlightthickness=0)
        self.chart_canvas.pack(fill="x", padx=8, pady=(0, 8))

        # Add Stock + Email Controls
        ctrl = tk.Frame(root, bg="#05070C")
        ctrl.pack(fill="x", padx=14, pady=(0, 6))
        tk.Label(ctrl, text="Add Stock:", fg="#9CA6BA", bg="#05070C", font=("Segoe UI", 9)).pack(side="left")
        self.add_sym_var = tk.StringVar()
        ent_sym = tk.Entry(ctrl, textvariable=self.add_sym_var, bg="#0D111A", fg="#F3F5F9", insertbackground="#E2A354", relief="flat", font=("Consolas", 10), width=16)
        ent_sym.pack(side="left", padx=6, ipady=3)

        def _add_stock(_e=None):
            raw_q = self.add_sym_var.get().strip()
            if not raw_q:
                return
            self.add_sym_var.set("")
            self._set_status(f"Searching '{raw_q}' across Global & Bangladesh markets...")

            def _resolve_worker():
                sym, matched_name = resolve_company_to_symbol(raw_q)
                if not sym:
                    self._set_status(f"Could not find '{raw_q}'. Try another company name (e.g. Square, Nvidia, Toyota).")
                    return
                c = read_config()
                if not any(str(x.get("ticker", "")).upper() == sym for x in c.get("watchlist", [])):
                    c.setdefault("watchlist", []).append({
                        "ticker": sym,
                        "drop_pct_threshold": -3.0,
                        "target_price_below": None,
                        "enabled": True,
                        "last_alerted_at": None,
                    })
                    write_config(c)
                self.selected_symbol = sym
                self._set_status(f"Added {sym} ({matched_name}) · Syncing live graph...")
                q_live = fetch_quote_and_chart(sym)
                if q_live:
                    self.latest_quotes[sym] = q_live
                if self.root:
                    self.root.after(0, lambda: (self._render_watchlist_rows(), self._render_main_chart()))

            threading.Thread(target=_resolve_worker, daemon=True).start()

        ent_sym.bind("<Return>", _add_stock)
        tk.Button(ctrl, text="+ Watch", command=_add_stock, bg="#1C2434", fg="#F3F5F9", relief="flat", padx=8, pady=2, font=("Segoe UI", 9, "bold"), cursor="hand2").pack(side="left")
        tk.Label(ctrl, text="Type name: Square, Nvidia, Toyota", fg="#667185", bg="#05070C", font=("Consolas", 8)).pack(side="right")

        # Email Row
        email_row = tk.Frame(root, bg="#05070C")
        email_row.pack(fill="x", padx=14, pady=(0, 6))
        tk.Label(email_row, text="Alert Email:", fg="#9CA6BA", bg="#05070C", font=("Segoe UI", 9)).pack(side="left")
        self.email_var = tk.StringVar(value=cfg.get("alert_email", ""))
        tk.Entry(email_row, textvariable=self.email_var, bg="#0D111A", fg="#F3F5F9", insertbackground="#E2A354", relief="flat", font=("Consolas", 10)).pack(side="left", fill="x", expand=True, padx=6, ipady=3)

        def _save_email():
            c = read_config()
            c["alert_email"] = self.email_var.get().strip()
            write_config(c)
            self._set_status(f"Saved alert email: {c['alert_email'] or '(cleared)'}")

        tk.Button(email_row, text="Save", command=_save_email, bg="#1C2434", fg="#F3F5F9", relief="flat", padx=10, pady=2, cursor="hand2").pack(side="right")

        # Watched Equities List (click any row to switch big chart!)
        tk.Label(root, text="Watched Equities (Click any row to view graph):", fg="#9CA6BA", bg="#05070C", font=("Segoe UI", 9, "bold")).pack(anchor="w", padx=14, pady=(4, 2))
        self.quotes_frame = tk.Frame(root, bg="#05070C")
        self.quotes_frame.pack(fill="both", expand=True, padx=14, pady=2)
        self._render_watchlist_rows()

        # Action Buttons
        btns = tk.Frame(root, bg="#05070C")
        btns.pack(fill="x", padx=14, pady=(6, 4))
        tk.Button(btns, text="Send Test Alert", command=self.send_test_alert, bg="#E2A354", fg="#05070C", font=("Segoe UI", 9, "bold"), relief="flat", padx=12, pady=6, cursor="hand2").pack(side="left", fill="x", expand=True, padx=(0, 6))
        tk.Button(btns, text="Open Web App", command=self.open_webapp, bg="#1C2434", fg="#F3F5F9", font=("Segoe UI", 9), relief="flat", padx=12, pady=6, cursor="hand2").pack(side="right", fill="x", expand=True)

        btns2 = tk.Frame(root, bg="#05070C")
        btns2.pack(fill="x", padx=14, pady=(2, 6))
        tk.Button(btns2, text="Minimize to System Tray", command=self._minimize_to_tray, bg="#0D111A", fg="#9CA6BA", relief="flat", padx=10, pady=4, cursor="hand2").pack(side="left", fill="x", expand=True, padx=(0, 6))
        tk.Button(btns2, text="Quit", command=self.quit_app, bg="#2B1418", fg="#EF5350", relief="flat", padx=14, pady=4, cursor="hand2").pack(side="right")

        # Live Status Bar
        self.status_var = tk.StringVar(value="Footnote Desktop active · Syncing live prices...")
        tk.Label(root, textvariable=self.status_var, fg="#667185", bg="#090C13", font=("Consolas", 9), anchor="w", padx=12, pady=5).pack(fill="x", side="bottom")

        threading.Thread(target=self._background_poll_loop, daemon=True).start()

        if self.start_minimized:
            root.withdraw()
        root.mainloop()


def main() -> None:
    parser = argparse.ArgumentParser(description="Footnote Desktop Companion & Tray Watcher")
    parser.add_argument("--check-once", action="store_true", help="Run one watchlist poll and exit.")
    parser.add_argument("--tray-only", action="store_true", help="Start minimized to Windows system tray.")
    args = parser.parse_args()

    load_local_env()
    if args.check_once:
        res = evaluate_watchlist_cycle(force_check=True)
        print(json.dumps({"checked": res["checked"], "triggered": res["triggered"], "symbols": list(res["quotes"].keys())}))
        return

    FootnoteDesktopApp(start_minimized=args.tray_only).run()


if __name__ == "__main__":
    main()
