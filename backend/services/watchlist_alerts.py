"""
Module 2 (Backend Control Plane): Zero-Login Watchlist & Alert Service (`services/watchlist_alerts.py`).

- Persists user alert rules & email locally in `desktop_agent/watcher_config.json` (shared seamlessly
  between the Footnote web app drawer and the standalone `desktop_agent/tray_watcher.py` tray process).
- Delivers native OS desktop notifications (`plyer`) AND rich HTML alert emails via **Resend API**
  (`RESEND_API_KEY` in `.env`, with clean **SMTP** fallback if `SMTP_HOST` is configured).
- Enforces per-rule `cooldown_minutes` (`last_alerted_at`) so volatile dips trigger one clean alert
  instead of spamming the user every minute.
"""

from __future__ import annotations

import datetime
import html as html_lib
import json
import os
import smtplib
import threading
import time
import urllib.error
import urllib.request
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from pathlib import Path
from typing import Any, Dict, List, Optional

from dotenv import load_dotenv
from pydantic import BaseModel, Field

from .market_data import get_batch_live_quotes, get_live_quote
from .news_signal import get_company_news_signal
from .security_middleware import validate_ticker_symbol

load_dotenv()
load_dotenv(os.path.join(os.path.dirname(__file__), "..", "..", ".env"))

CONFIG_PATH = Path(__file__).resolve().parent.parent.parent / "desktop_agent" / "watcher_config.json"
_FILE_LOCK = threading.Lock()

DEFAULT_CONFIG: Dict[str, Any] = {
    "alert_email": "",
    "monitoring_enabled": True,
    "poll_interval_seconds": 60,
    "cooldown_minutes": 240,
    "web_app_url": "http://localhost:5173",
    "watchlist": [
        {
            "ticker": "NVDA",
            "drop_pct_threshold": -3.0,
            "target_price_below": None,
            "enabled": True,
            "last_alerted_at": None,
        },
        {
            "ticker": "AAPL",
            "drop_pct_threshold": -2.5,
            "target_price_below": None,
            "enabled": True,
            "last_alerted_at": None,
        },
    ],
    "recent_alerts": [],
}


class WatchlistRuleInput(BaseModel):
    ticker: str = Field(..., min_length=1, max_length=10)
    drop_pct_threshold: Optional[float] = Field(default=-3.0, ge=-50.0, le=-0.1)
    target_price_below: Optional[float] = Field(default=None, gt=0.0, le=1_000_000.0)
    enabled: bool = Field(default=True)


class WatchlistConfigUpdate(BaseModel):
    alert_email: Optional[str] = Field(default=None, max_length=160)
    monitoring_enabled: Optional[bool] = None
    poll_interval_seconds: Optional[int] = Field(default=None, ge=15, le=3600)
    cooldown_minutes: Optional[int] = Field(default=None, ge=5, le=10080)
    rule: Optional[WatchlistRuleInput] = None


class TestAlertRequest(BaseModel):
    ticker: str = Field(default="NVDA", min_length=1, max_length=10)


def read_watcher_config() -> Dict[str, Any]:
    with _FILE_LOCK:
        CONFIG_PATH.parent.mkdir(parents=True, exist_ok=True)
        if not CONFIG_PATH.exists():
            CONFIG_PATH.write_text(json.dumps(DEFAULT_CONFIG, indent=2), encoding="utf-8")
            return json.loads(json.dumps(DEFAULT_CONFIG))
        try:
            data = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
            for k, v in DEFAULT_CONFIG.items():
                if k not in data:
                    data[k] = v
            return data
        except Exception:
            return json.loads(json.dumps(DEFAULT_CONFIG))


def write_watcher_config(cfg: Dict[str, Any]) -> Dict[str, Any]:
    with _FILE_LOCK:
        CONFIG_PATH.parent.mkdir(parents=True, exist_ok=True)
        tmp_path = CONFIG_PATH.with_suffix(".json.tmp")
        tmp_path.write_text(json.dumps(cfg, indent=2), encoding="utf-8")
        tmp_path.replace(CONFIG_PATH)
    return cfg


def get_watchlist_with_quotes() -> Dict[str, Any]:
    _refresh_env()
    cfg = read_watcher_config()
    tickers = [r["ticker"] for r in cfg.get("watchlist", []) if r.get("ticker")]
    quotes_map = {}
    if tickers:
        try:
            quotes_map = get_batch_live_quotes(tickers).get("quotes", {})
        except Exception:
            quotes_map = {}

    enriched = []
    for r in cfg.get("watchlist", []):
        sym = r.get("ticker", "").upper()
        q = quotes_map.get(sym) or {}
        enriched.append(
            {
                **r,
                "live_price": q.get("price"),
                "live_change_pct": q.get("price_change_pct"),
            }
        )

    return {
        "alert_email": cfg.get("alert_email", ""),
        "monitoring_enabled": bool(cfg.get("monitoring_enabled", True)),
        "poll_interval_seconds": int(cfg.get("poll_interval_seconds", 60)),
        "cooldown_minutes": int(cfg.get("cooldown_minutes", 240)),
        "email_delivery_configured": bool(
            os.getenv("RESEND_API_KEY", "").strip() or os.getenv("SMTP_HOST", "").strip()
        ),
        "finnhub_configured": bool(os.getenv("FINNHUB_API_KEY", "").strip()),
        "config_path": str(CONFIG_PATH),
        "watchlist": enriched,
        "recent_alerts": (cfg.get("recent_alerts") or [])[:12],
    }


def upsert_watchlist_config(body: WatchlistConfigUpdate) -> Dict[str, Any]:
    cfg = read_watcher_config()

    if body.alert_email is not None:
        email_clean = body.alert_email.strip()
        if email_clean and ("@" not in email_clean or "." not in email_clean.split("@")[-1]):
            raise ValueError("Please enter a valid email address (or leave blank for desktop-only alerts).")
        cfg["alert_email"] = email_clean

    if body.monitoring_enabled is not None:
        cfg["monitoring_enabled"] = bool(body.monitoring_enabled)

    if body.poll_interval_seconds is not None:
        cfg["poll_interval_seconds"] = int(body.poll_interval_seconds)

    if body.cooldown_minutes is not None:
        cfg["cooldown_minutes"] = int(body.cooldown_minutes)

    if body.rule is not None:
        sym = validate_ticker_symbol(body.rule.ticker)
        wl: List[Dict[str, Any]] = cfg.get("watchlist", [])
        updated = False
        for item in wl:
            if item.get("ticker", "").upper() == sym:
                item["drop_pct_threshold"] = body.rule.drop_pct_threshold
                item["target_price_below"] = body.rule.target_price_below
                item["enabled"] = body.rule.enabled
                updated = True
                break
        if not updated:
            if len(wl) >= 30:
                raise ValueError("Watchlist supports up to 30 active ticker rules.")
            wl.append(
                {
                    "ticker": sym,
                    "drop_pct_threshold": body.rule.drop_pct_threshold,
                    "target_price_below": body.rule.target_price_below,
                    "enabled": body.rule.enabled,
                    "last_alerted_at": None,
                }
            )
        cfg["watchlist"] = wl

    write_watcher_config(cfg)
    return get_watchlist_with_quotes()


def delete_watchlist_ticker(ticker: str) -> Dict[str, Any]:
    sym = validate_ticker_symbol(ticker)
    cfg = read_watcher_config()
    cfg["watchlist"] = [r for r in cfg.get("watchlist", []) if r.get("ticker", "").upper() != sym]
    write_watcher_config(cfg)
    return get_watchlist_with_quotes()


# ---------------------------------------------------------------------------
# Notification Dispatchers (Desktop Toast + Resend REST API + SMTP Fallback)
# ---------------------------------------------------------------------------


def _refresh_env() -> None:
    """Re-read root `.env` so API keys added while the app is running take effect immediately."""
    root_env = Path(__file__).resolve().parent.parent.parent / ".env"
    if root_env.exists():
        load_dotenv(root_env, override=True)


def send_desktop_toast(title: str, message: str, launch_url: Optional[str] = None) -> Tuple[bool, str]:
    """
    Trigger a native OS desktop toast notification.
    Uses `winotify` (modern Windows 10/11 WinRT Toast with clickable action button) on Windows,
    falling back to `plyer` on macOS/Linux.
    """
    if os.name == "nt":
        try:
            from winotify import Notification, audio

            toast = Notification(
                app_id="Footnote Watcher",
                title=title[:80],
                msg=message[:240],
                duration="short",
            )
            toast.set_audio(audio.Default, loop=False)
            if launch_url:
                toast.add_actions(label="Open in Footnote", launch=launch_url)
            toast.show()
            return True, "winotify_toast_sent"
        except Exception as exc:
            print(f"[winotify Notice] {exc}")

    try:
        from plyer import notification

        notification.notify(
            title=title[:64],
            message=message[:240],
            app_name="Footnote Watcher",
            timeout=8,
        )
        return True, "plyer_toast_sent"
    except Exception as exc:
        return False, f"desktop_toast_unavailable ({exc})"


def send_alert_email(
    to_email: str,
    ticker: str,
    price: float,
    change_pct: float,
    trigger_reason: str,
    top_headline: str,
    signal_bias: str,
    web_app_url: str = "http://localhost:5173",
) -> Tuple[bool, str]:
    """Send HTML alert email via Resend REST API (`RESEND_API_KEY`) or `SMTP_HOST` fallback."""
    if not to_email:
        return False, "no_alert_email_set"

    safe_base = web_app_url.strip() if web_app_url.strip().startswith(("http://", "https://")) else "http://localhost:5173"
    deep_link = f"{safe_base.rstrip('/')}/?ticker={html_lib.escape(ticker, quote=True)}"
    safe_ticker = html_lib.escape(ticker)
    safe_reason = html_lib.escape(trigger_reason)
    safe_headline = html_lib.escape(top_headline)
    safe_bias = html_lib.escape(signal_bias)
    subject = f"Footnote Alert: {ticker} {change_pct:+.2f}% (${price:,.2f})"
    html_body = f"""
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 560px; margin: 0 auto; background: #0B0C0E; color: #F3F4F6; border: 1px solid #222631; border-radius: 8px; padding: 24px;">
      <div style="font-size: 11px; letter-spacing: 0.14em; text-transform: uppercase; color: #D4AF37;">Footnote Watchlist Alert</div>
      <h2 style="margin: 8px 0 4px; font-size: 22px; color: #FFFFFF;">{safe_ticker} · ${price:,.2f} ({change_pct:+.2f}%)</h2>
      <p style="margin: 0 0 16px; font-size: 13px; color: #8B92A5;">Trigger: {safe_reason}</p>
      <div style="background: #12141A; border-left: 3px solid #D4AF37; padding: 12px 14px; border-radius: 4px; margin-bottom: 18px;">
        <div style="font-size: 11px; color: #D4AF37; text-transform: uppercase; margin-bottom: 4px;">24h FinBERT News Driver ({safe_bias})</div>
        <div style="font-size: 13.5px; color: #F3F4F6; line-height: 1.45;">{safe_headline}</div>
      </div>
      <a href="{deep_link}" style="display: inline-block; background: #F3F4F6; color: #0A0B0E; text-decoration: none; font-weight: 600; font-size: 13px; padding: 9px 16px; border-radius: 6px;">Open {safe_ticker} in Footnote →</a>
    </div>
    """

    resend_key = os.getenv("RESEND_API_KEY", "").strip()
    if resend_key:
        from_addr = os.getenv("RESEND_FROM_EMAIL", "Footnote Alerts <onboarding@resend.dev>")
        payload = json.dumps(
            {
                "from": from_addr,
                "to": [to_email],
                "subject": subject,
                "html": html_body,
            }
        ).encode("utf-8")
        req = urllib.request.Request(
            "https://api.resend.com/emails",
            data=payload,
            headers={
                "Authorization": f"Bearer {resend_key}",
                "Content-Type": "application/json",
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=10) as resp:
                if 200 <= resp.status < 300:
                    return True, "resend_sent"
        except urllib.error.HTTPError as exc:
            return False, f"resend_http_{exc.code}"
        except Exception as exc:
            return False, f"resend_error ({exc})"

    smtp_host = os.getenv("SMTP_HOST", "").strip()
    if smtp_host:
        try:
            smtp_port = int(os.getenv("SMTP_PORT", "587"))
            smtp_user = os.getenv("SMTP_USER", "").strip()
            smtp_pass = os.getenv("SMTP_PASS", "").strip()
            from_addr = os.getenv("SMTP_FROM", smtp_user or "alerts@footnote.local")

            msg = MIMEMultipart("alternative")
            msg["Subject"] = subject
            msg["From"] = from_addr
            msg["To"] = to_email
            msg.attach(MIMEText(html_body, "html"))

            with smtplib.SMTP(smtp_host, smtp_port, timeout=10) as server:
                server.starttls()
                if smtp_user and smtp_pass:
                    server.login(smtp_user, smtp_pass)
                server.sendmail(from_addr, [to_email], msg.as_string())
            return True, "smtp_sent"
        except Exception as exc:
            return False, f"smtp_error ({exc})"

    return False, "email_provider_not_configured"


def dispatch_watchlist_alert(
    ticker: str,
    is_test: bool = False,
    override_reason: Optional[str] = None,
) -> Dict[str, Any]:
    """Evaluate / fire a live desktop + email alert for `ticker` and log to `watcher_config.json`."""
    _refresh_env()
    sym = validate_ticker_symbol(ticker)
    cfg = read_watcher_config()

    quote = get_live_quote(sym)
    price = float(quote.get("price") or 0.0)
    change_pct = float(quote.get("price_change_pct") or 0.0)

    top_headline = f"{sym} trading at ${price:,.2f} ({change_pct:+.2f}%)"
    signal_bias = "NEUTRAL"
    try:
        sig = get_company_news_signal(sym)
        signal_bias = sig.get("bias", "NEUTRAL")
        drivers = sig.get("top_drivers") or []
        if drivers:
            top_headline = drivers[0].get("headline") or top_headline
    except Exception:
        pass

    reason = override_reason or (
        f"Manual test alert ({change_pct:+.2f}%)" if is_test else f"Intraday threshold breached ({change_pct:+.2f}%)"
    )

    deep_link = f"{cfg.get('web_app_url', 'http://localhost:5173').rstrip('/')}/?ticker={sym}"
    toast_title = f"{'Test · ' if is_test else ''}{sym} ${price:,.2f} ({change_pct:+.2f}%)"
    toast_msg = f"[{signal_bias}] {top_headline}"
    toast_ok, toast_status = send_desktop_toast(toast_title, toast_msg, launch_url=deep_link)

    email_ok, email_status = send_alert_email(
        to_email=cfg.get("alert_email", ""),
        ticker=sym,
        price=price,
        change_pct=change_pct,
        trigger_reason=reason,
        top_headline=top_headline,
        signal_bias=signal_bias,
        web_app_url=cfg.get("web_app_url", "http://localhost:5173"),
    )

    now_iso = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")
    alert_record = {
        "ticker": sym,
        "price": round(price, 2),
        "change_pct": round(change_pct, 2),
        "reason": reason,
        "signal_bias": signal_bias,
        "headline": top_headline,
        "desktop_notified": toast_ok,
        "email_sent": email_ok,
        "email_status": email_status,
        "timestamp": now_iso,
        "is_test": is_test,
    }

    # Update cooldown timestamp if real rule breach
    if not is_test:
        now_epoch = time.time()
        for r in cfg.get("watchlist", []):
            if r.get("ticker", "").upper() == sym:
                r["last_alerted_at"] = now_epoch

    recent = cfg.get("recent_alerts") or []
    recent.insert(0, alert_record)
    cfg["recent_alerts"] = recent[:25]
    write_watcher_config(cfg)

    return {
        "alert": alert_record,
        "desktop_status": toast_status,
        "email_status": email_status,
    }
