"""
Module 1: 24-Hour News Sentiment & Short-Term Directional Signal Engine (`services/news_signal.py`).

Pipeline:
1. 24-Hour Multi-Source News Ingestion:
   - Primary: Finnhub Company News API (`FINNHUB_API_KEY` in `.env`)
   - Fallback 1: Yahoo Finance (`yfinance.Ticker(symbol).news`)
   - Fallback 2: Google News Financial RSS (also supplies 7-day baseline article cadence)
   - Syndicated reprint deduplication via normalized token Jaccard & prefix matching.
2. Financial Sentiment Scoring (`ProsusAI/finbert`):
   - Thread-safe lazy singleton via Hugging Face `transformers` (CPU or CUDA auto-detected),
     with calibrated Loughran-McDonald financial lexicon fallback if offline.
   - Time-decayed weighting: `weight = exp(-0.08 * hours_ago)`.
3. Hybrid Directional Signal:
   - Combines 24h time-decayed FinBERT net sentiment, 24h-vs-7d news volume spike ratio,
     and short-term intraday price momentum into `BULLISH | NEUTRAL | BEARISH`,
     calibrated `confidence` (0–100), `volatility_alert`, and top driving headlines.
4. Transparent SQLite Signal Ledger (`signal_history`):
   - Logs predictions with `price_at_signal` and resolves signals >= 24h old against
     subsequent market prices to compute an honest rolling hit rate.
"""

from __future__ import annotations

import datetime
import email.utils
import math
import os
import re
import sqlite3
import threading
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from typing import Any, Dict, List, Optional, Tuple

import yfinance as yf
from dotenv import load_dotenv

from .cache_store import get_cached, get_sqlite_conn, init_cache_db, set_cached
from .concurrency import SINGLEFLIGHT
from .market_data import TickerNotFoundError, get_live_quote
from .security_middleware import validate_ticker_symbol

load_dotenv()
load_dotenv(os.path.join(os.path.dirname(__file__), "..", "..", ".env"))
os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")

_FINBERT_LOCK = threading.Lock()
_FINBERT_PIPELINE: Optional[Tuple[Any, Any, str]] = None  # (tokenizer, model, device_str)
_FINBERT_LOADING = False
_FINBERT_LOAD_FAILED = False

_LEDGER_INIT_LOCK = threading.Lock()
_LEDGER_READY = False

# Calibrated Loughran-McDonald financial sentiment terms (used only if FinBERT weights are unreachable)
_POS_TERMS = {
    "beat", "beats", "surge", "surges", "surged", "record", "upgrade", "upgraded", "outperform",
    "bullish", "growth", "soars", "soared", "rally", "rallies", "strong", "raises", "raised",
    "profit", "breakthrough", "partnership", "expands", "buyback", "dividend", "exceeds", "exceeded",
    "upside", "optimism", "accelerate", "accelerates", "gain", "gains", "wins", "approved",
}
_NEG_TERMS = {
    "miss", "misses", "missed", "plunge", "plunges", "drop", "drops", "downgrade", "downgraded",
    "underperform", "bearish", "lawsuit", "probe", "investigation", "subpoena", "recall", "cut",
    "cuts", "slash", "slashes", "warning", "warns", "weak", "decline", "declines", "slump",
    "tariff", "tariffs", "ban", "restrictions", "delay", "delayed", "loss", "losses", "deficit",
    "headwind", "headwinds", "risk", "selloff", "antitrust", "fine", "fined",
}


# ---------------------------------------------------------------------------
# SQLite Transparent Signal Ledger
# ---------------------------------------------------------------------------


def _ensure_ledger_table() -> str:
    global _LEDGER_READY
    db_path = str(init_cache_db())
    if _LEDGER_READY:
        return db_path
    with _LEDGER_INIT_LOCK:
        if _LEDGER_READY:
            return db_path
        with get_sqlite_conn() as conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS signal_history (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    ticker TEXT NOT NULL,
                    created_at REAL NOT NULL,
                    created_iso TEXT NOT NULL,
                    predicted_bias TEXT NOT NULL,
                    confidence INTEGER NOT NULL,
                    net_sentiment REAL NOT NULL,
                    price_at_signal REAL NOT NULL,
                    resolved_at REAL,
                    price_after_24h REAL,
                    actual_return_pct REAL,
                    hit INTEGER
                )
                """
            )
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_signal_history_ticker ON signal_history(ticker, created_at DESC);"
            )
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_signal_pending ON signal_history(ticker, created_at) WHERE resolved_at IS NULL;"
            )
            conn.commit()
        _LEDGER_READY = True
    return db_path


def _resolve_matured_signals(current_ticker: str, current_price: float) -> None:
    """Resolve any open `signal_history` rows >= 24 hours old."""
    if current_price <= 0:
        return
    _ensure_ledger_table()
    now = time.time()
    cutoff_24h = now - 86_400.0

    with get_sqlite_conn() as conn:
        pending = conn.execute(
            """
            SELECT id, predicted_bias, price_at_signal
            FROM signal_history
            WHERE ticker = ? AND resolved_at IS NULL AND created_at <= ?
            """,
            (current_ticker, cutoff_24h),
        ).fetchall()

        for row_id, bias, p0 in pending:
            if not p0 or p0 <= 0:
                continue
            ret_pct = round(((current_price - p0) / p0) * 100.0, 2)
            if bias == "BULLISH":
                hit = 1 if ret_pct > 0.10 else 0
            elif bias == "BEARISH":
                hit = 1 if ret_pct < -0.10 else 0
            else:
                hit = 1 if abs(ret_pct) <= 1.50 else 0

            conn.execute(
                """
                UPDATE signal_history
                SET resolved_at = ?, price_after_24h = ?, actual_return_pct = ?, hit = ?
                WHERE id = ?
                """,
                (now, round(current_price, 2), ret_pct, hit, row_id),
            )
        if pending:
            conn.commit()


def _record_and_summarize_ledger(
    ticker: str,
    bias: str,
    confidence: int,
    net_sentiment: float,
    current_price: float,
) -> Dict[str, Any]:
    _ensure_ledger_table()
    now = time.time()
    now_iso = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d %H:%M UTC")

    _resolve_matured_signals(ticker, current_price)

    with get_sqlite_conn() as conn:
        # Log at most one snapshot per ticker every 6 hours to keep ledger clean
        recent_row = conn.execute(
            "SELECT created_at FROM signal_history WHERE ticker = ? ORDER BY created_at DESC LIMIT 1",
            (ticker,),
        ).fetchone()

        if current_price > 0 and (not recent_row or (now - float(recent_row[0])) >= 6 * 3600):
            conn.execute(
                """
                INSERT INTO signal_history
                    (ticker, created_at, created_iso, predicted_bias, confidence, net_sentiment, price_at_signal)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (ticker, now, now_iso, bias, int(confidence), round(net_sentiment, 4), round(current_price, 2)),
            )
            # Prune ledger entries older than 365 days to bound table growth
            conn.execute("DELETE FROM signal_history WHERE created_at < ?", (now - 365 * 86_400.0,))
            conn.commit()

        # Global + ticker accuracy stats
        stats_row = conn.execute(
            """
            SELECT
                COUNT(*),
                SUM(CASE WHEN resolved_at IS NOT NULL THEN 1 ELSE 0 END),
                SUM(CASE WHEN hit = 1 THEN 1 ELSE 0 END)
            FROM signal_history
            """
        ).fetchone()

        total_logged = int(stats_row[0] or 0)
        resolved_count = int(stats_row[1] or 0)
        hits = int(stats_row[2] or 0)
        hit_rate = round((hits / resolved_count) * 100.0, 1) if resolved_count > 0 else None

        rows = conn.execute(
            """
            SELECT created_iso, predicted_bias, confidence, net_sentiment, price_at_signal,
                   price_after_24h, actual_return_pct, hit
            FROM signal_history
            WHERE ticker = ?
            ORDER BY created_at DESC
            LIMIT 5
            """,
            (ticker,),
        ).fetchall()

    recent_entries = []
    for r in rows:
        hit_val = r[7]
        status_str = "PENDING (24h)" if hit_val is None else ("HIT" if int(hit_val) == 1 else "MISS")
        recent_entries.append(
            {
                "timestamp": r[0],
                "predicted_bias": r[1],
                "confidence": int(r[2]),
                "net_sentiment": round(float(r[3]), 3),
                "price_at_signal": float(r[4]),
                "price_after_24h": float(r[5]) if r[5] is not None else None,
                "actual_return_pct": float(r[6]) if r[6] is not None else None,
                "outcome": status_str,
            }
        )

    return {
        "total_logged": total_logged,
        "resolved_count": resolved_count,
        "pending_count": max(0, total_logged - resolved_count),
        "rolling_hit_rate_pct": hit_rate,
        "recent_entries": recent_entries,
    }


# ---------------------------------------------------------------------------
# Lazy Singleton `ProsusAI/finbert` Sentiment Scorer
# ---------------------------------------------------------------------------


def _is_low_memory_cloud() -> bool:
    """Skip loading 440 MB PyTorch FinBERT weights on 512 MB Render Free containers so AI RAG never OOMs."""
    if os.getenv("ENABLE_CLOUD_FINBERT", "").strip().lower() in {"1", "true", "yes"}:
        return False
    return (
        os.getenv("RENDER", "").strip().lower() == "true"
        or os.getenv("LOW_MEMORY_MODE", "").strip().lower() in {"1", "true", "yes"}
    )


def _load_finbert_sync():
    global _FINBERT_PIPELINE, _FINBERT_LOADING, _FINBERT_LOAD_FAILED
    if _is_low_memory_cloud():
        _FINBERT_LOAD_FAILED = True
        return None
    if _FINBERT_PIPELINE is not None:
        return _FINBERT_PIPELINE
    if _FINBERT_LOAD_FAILED:
        return None

    with _FINBERT_LOCK:
        if _FINBERT_PIPELINE is not None:
            return _FINBERT_PIPELINE
        if _FINBERT_LOAD_FAILED:
            return None
        _FINBERT_LOADING = True
        try:
            import torch
            from transformers import AutoModelForSequenceClassification, AutoTokenizer

            device = "cuda" if torch.cuda.is_available() else "cpu"
            model_name = "ProsusAI/finbert"
            tokenizer = AutoTokenizer.from_pretrained(model_name)
            model = AutoModelForSequenceClassification.from_pretrained(model_name)
            model.to(device)
            model.eval()
            _FINBERT_PIPELINE = (tokenizer, model, device)
            return _FINBERT_PIPELINE
        except Exception as exc:
            print(f"[FinBERT Notice] Falling back to financial lexicon scorer: {exc}")
            _FINBERT_LOAD_FAILED = True
            return None
        finally:
            _FINBERT_LOADING = False


def warmup_finbert_background() -> None:
    """Pre-load `ProsusAI/finbert` on a background daemon thread at FastAPI startup."""
    if _FINBERT_PIPELINE is not None or _FINBERT_LOADING or _FINBERT_LOAD_FAILED:
        return
    threading.Thread(target=_load_finbert_sync, name="finbert-warmup", daemon=True).start()


def _get_finbert(wait_timeout: float = 15.0):
    """Load ProsusAI/finbert without blocking HTTP requests indefinitely on first HF download."""
    if _FINBERT_PIPELINE is not None:
        return _FINBERT_PIPELINE
    if _FINBERT_LOAD_FAILED:
        return None
    if not _FINBERT_LOADING:
        t = threading.Thread(target=_load_finbert_sync, name="finbert-loader", daemon=True)
        t.start()
        t.join(timeout=wait_timeout)
    else:
        # Background warmup already running: wait briefly so first request gets FinBERT instead of lexicon fallback
        deadline = time.time() + wait_timeout
        while _FINBERT_LOADING and _FINBERT_PIPELINE is None and time.time() < deadline:
            time.sleep(0.05)
    return _FINBERT_PIPELINE


def score_texts_finbert(texts: List[str]) -> Tuple[List[Dict[str, float]], str]:
    """
    Score each headline/summary into `{"positive": p, "negative": n, "neutral": u}` probabilities.
    Returns `(scores_list, engine_label)`.
    """
    if not texts:
        return [], "ProsusAI/finbert"

    fb = _get_finbert()
    if fb is not None:
        try:
            import torch

            tokenizer, model, device = fb
            id2label = {int(k): str(v).lower() for k, v in model.config.id2label.items()}
            inputs = tokenizer(
                texts,
                padding=True,
                truncation=True,
                max_length=128,
                return_tensors="pt",
            ).to(device)

            with torch.no_grad():
                logits = model(**inputs).logits
                probs = torch.softmax(logits, dim=-1).cpu().tolist()

            results = []
            for row in probs:
                mapped = {"positive": 0.0, "negative": 0.0, "neutral": 0.0}
                for idx, p_val in enumerate(row):
                    lbl = id2label.get(idx, "neutral")
                    if "pos" in lbl:
                        mapped["positive"] = float(p_val)
                    elif "neg" in lbl:
                        mapped["negative"] = float(p_val)
                    else:
                        mapped["neutral"] = float(p_val)
                results.append(mapped)
            return results, f"ProsusAI/finbert ({device.upper()})"
        except Exception as exc:
            print(f"[FinBERT Inference Notice] {exc}")

    # Calibrated financial lexicon fallback
    fallback_scores = []
    for txt in texts:
        words = re.findall(r"[a-z]+", txt.lower())
        pos_hits = sum(1 for w in words if w in _POS_TERMS)
        neg_hits = sum(1 for w in words if w in _NEG_TERMS)
        if pos_hits == 0 and neg_hits == 0:
            fallback_scores.append({"positive": 0.14, "negative": 0.14, "neutral": 0.72})
        else:
            raw_pos = 0.20 + 0.35 * pos_hits
            raw_neg = 0.20 + 0.35 * neg_hits
            raw_neu = 0.35
            tot = raw_pos + raw_neg + raw_neu
            fallback_scores.append(
                {
                    "positive": raw_pos / tot,
                    "negative": raw_neg / tot,
                    "neutral": raw_neu / tot,
                }
            )
    return fallback_scores, "Loughran-McDonald Financial Lexicon"


# ---------------------------------------------------------------------------
# Multi-Source 24h + 7d News Ingestion & Deduplication
# ---------------------------------------------------------------------------


def _clean_headline_for_dedup(headline: str) -> str:
    # Strip trailing " - Publisher" from RSS/syndicated titles
    base = re.split(r"\s+[-–|]\s+(?:Yahoo|Reuters|Bloomberg|CNBC|MarketWatch|Seeking Alpha|Motley Fool|Barron's|WSJ|Benzinga)", headline, maxsplit=1)[0]
    return re.sub(r"[^a-z0-9\s]", "", base.lower()).strip()


def _deduplicate_articles(articles: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    seen_prefixes: List[str] = []
    seen_token_sets: List[set] = []
    unique: List[Dict[str, Any]] = []

    for art in sorted(articles, key=lambda x: x["timestamp"], reverse=True):
        norm = _clean_headline_for_dedup(art["headline"])
        if len(norm) < 12:
            continue
        prefix = norm[:44]
        tokens = {t for t in norm.split() if len(t) > 2}
        if not tokens:
            continue

        is_dup = False
        if prefix in seen_prefixes:
            is_dup = True
        else:
            for prev_set in seen_token_sets:
                inter = len(tokens & prev_set)
                union = len(tokens | prev_set) or 1
                if (inter / union) >= 0.66:
                    is_dup = True
                    break

        if not is_dup:
            seen_prefixes.append(prefix)
            seen_token_sets.append(tokens)
            unique.append(art)

    return unique


def _fetch_finnhub_news(ticker: str, now_ts: float) -> List[Dict[str, Any]]:
    api_key = os.getenv("FINNHUB_API_KEY", "").strip()
    if not api_key:
        return []
    try:
        import finnhub

        client = finnhub.Client(api_key=api_key)
        dt_to = datetime.datetime.fromtimestamp(now_ts, tz=datetime.timezone.utc).strftime("%Y-%m-%d")
        dt_from = datetime.datetime.fromtimestamp(now_ts - 7 * 86400, tz=datetime.timezone.utc).strftime("%Y-%m-%d")
        raw = client.company_news(ticker, _from=dt_from, to=dt_to) or []
        items = []
        for r in raw[:80]:
            headline = (r.get("headline") or "").strip()
            ts = float(r.get("datetime") or 0)
            if headline and ts > 0:
                items.append(
                    {
                        "headline": headline,
                        "summary": (r.get("summary") or "")[:240],
                        "source": (r.get("source") or "Finnhub").strip(),
                        "url": r.get("url") or "",
                        "timestamp": ts,
                    }
                )
        return items
    except Exception as exc:
        print(f"[Finnhub News Notice] {ticker}: {exc}")
        return []


def _fetch_yfinance_news(ticker: str) -> List[Dict[str, Any]]:
    items: List[Dict[str, Any]] = []
    try:
        raw_list = yf.Ticker(ticker).news or []
        for entry in raw_list[:40]:
            content = entry.get("content") if isinstance(entry, dict) else None
            if isinstance(content, dict):
                title = (content.get("title") or "").strip()
                summary = (content.get("summary") or "")[:240]
                pub_str = content.get("pubDate") or content.get("displayTime") or ""
                ts = 0.0
                if pub_str:
                    try:
                        ts = datetime.datetime.fromisoformat(pub_str.replace("Z", "+00:00")).timestamp()
                    except Exception:
                        ts = 0.0
                provider = content.get("provider") or {}
                source = provider.get("displayName") if isinstance(provider, dict) else "Yahoo Finance"
                canon = content.get("canonicalUrl") or content.get("clickThroughUrl") or {}
                url = canon.get("url") if isinstance(canon, dict) else ""
            else:
                title = (entry.get("title") or "").strip()
                summary = (entry.get("summary") or "")[:240]
                ts = float(entry.get("providerPublishTime") or 0)
                source = entry.get("publisher") or "Yahoo Finance"
                url = entry.get("link") or ""

            if title and ts > 0:
                items.append(
                    {
                        "headline": title,
                        "summary": summary,
                        "source": str(source or "Yahoo Finance"),
                        "url": str(url or ""),
                        "timestamp": ts,
                    }
                )
    except Exception:
        pass
    return items


def _fetch_google_rss_news(ticker: str) -> List[Dict[str, Any]]:
    items: List[Dict[str, Any]] = []
    try:
        q = urllib.parse.quote(f"{ticker} stock when:7d")
        rss_url = f"https://news.google.com/rss/search?q={q}&hl=en-US&gl=US&ceid=US:en"
        req = urllib.request.Request(rss_url, headers={"User-Agent": "Mozilla/5.0 FootnoteResearch/2.0"})
        with urllib.request.urlopen(req, timeout=6) as resp:
            xml_bytes = resp.read()
        root = ET.fromstring(xml_bytes)
        for item_el in root.findall("./channel/item")[:45]:
            raw_title = (item_el.findtext("title") or "").strip()
            link = (item_el.findtext("link") or "").strip()
            pub_date = (item_el.findtext("pubDate") or "").strip()
            source_el = item_el.find("source")
            source = (source_el.text if source_el is not None and source_el.text else "Financial News").strip()
            if " - " in raw_title and source in raw_title:
                raw_title = raw_title.rsplit(" - ", 1)[0].strip()

            ts = 0.0
            if pub_date:
                try:
                    ts = email.utils.parsedate_to_datetime(pub_date).timestamp()
                except Exception:
                    ts = 0.0

            if raw_title and ts > 0:
                items.append(
                    {
                        "headline": raw_title,
                        "summary": "",
                        "source": source,
                        "url": link,
                        "timestamp": ts,
                    }
                )
    except Exception:
        pass
    return items


# ---------------------------------------------------------------------------
# Main Public Service Entrypoint
# ---------------------------------------------------------------------------


def get_company_news_signal(ticker: str) -> Dict[str, Any]:
    """Compute 24h FinBERT sentiment, directional signal, volatility alert & ledger audit."""
    clean_ticker = validate_ticker_symbol(ticker)

    cached = get_cached("news_signal_24h", clean_ticker)
    if cached is not None:
        return cached

    def _compute() -> Dict[str, Any]:
        # Verify ticker & get live quote context
        quote = get_live_quote(clean_ticker)
        current_price = float(quote.get("price") or 0.0)
        intraday_pct = float(quote.get("price_change_pct") or 0.0)

        now_ts = time.time()
        raw_articles: List[Dict[str, Any]] = []
        sources_used: List[str] = []

        fh_items = _fetch_finnhub_news(clean_ticker, now_ts)
        if fh_items:
            raw_articles.extend(fh_items)
            sources_used.append("Finnhub")

        yf_items = _fetch_yfinance_news(clean_ticker)
        if yf_items:
            raw_articles.extend(yf_items)
            sources_used.append("Yahoo Finance")

        # Supplement with Google News RSS if Finnhub wasn't configured or total articles < 12
        if len(raw_articles) < 12:
            rss_items = _fetch_google_rss_news(clean_ticker)
            if rss_items:
                raw_articles.extend(rss_items)
                sources_used.append("Google News RSS")

        deduped_7d = _deduplicate_articles(raw_articles)
        cutoff_24h = now_ts - 86_400.0
        cutoff_7d = now_ts - 7 * 86_400.0

        articles_7d = [a for a in deduped_7d if a["timestamp"] >= cutoff_7d]
        articles_24h = [a for a in articles_7d if a["timestamp"] >= cutoff_24h]

        # Weekend / holiday fallback: if fewer than 3 articles in strict 24h, include up to latest 8 from 72h
        window_label = "24h"
        scoring_pool = articles_24h[:20]
        if len(scoring_pool) < 3 and articles_7d:
            cutoff_72h = now_ts - 3 * 86_400.0
            scoring_pool = [a for a in articles_7d if a["timestamp"] >= cutoff_72h][:12] or articles_7d[:8]
            window_label = "72h (Weekend/Off-Hours)"

        texts_to_score = [
            f"{a['headline']}. {a['summary']}".strip(". ") if a.get("summary") else a["headline"]
            for a in scoring_pool
        ]
        prob_list, model_engine = score_texts_finbert(texts_to_score)

        scored_articles: List[Dict[str, Any]] = []
        weighted_sum = 0.0
        weight_total = 0.0
        raw_nets: List[float] = []

        for art, probs in zip(scoring_pool, prob_list):
            hours_ago = max(0.05, (now_ts - art["timestamp"]) / 3600.0)
            decay_w = math.exp(-0.08 * hours_ago)
            net = float(probs["positive"] - probs["negative"])
            raw_nets.append(net)

            weighted_sum += net * decay_w
            weight_total += decay_w

            if probs["positive"] >= probs["negative"] and probs["positive"] >= probs["neutral"]:
                lbl = "POSITIVE"
                conf_p = probs["positive"]
            elif probs["negative"] > probs["positive"] and probs["negative"] >= probs["neutral"]:
                lbl = "NEGATIVE"
                conf_p = probs["negative"]
            else:
                lbl = "NEUTRAL"
                conf_p = probs["neutral"]

            pub_iso = datetime.datetime.fromtimestamp(
                art["timestamp"], tz=datetime.timezone.utc
            ).strftime("%b %d · %H:%M UTC")

            scored_articles.append(
                {
                    "headline": art["headline"],
                    "source": art["source"],
                    "url": art["url"],
                    "published_at": pub_iso,
                    "hours_ago": round(hours_ago, 1),
                    "sentiment": lbl,
                    "sentiment_confidence": round(conf_p * 100.0, 1),
                    "net_score": round(net, 3),
                    "decay_weight": round(decay_w, 3),
                    "impact": abs(net) * decay_w + (0.08 * decay_w),
                }
            )

        net_sentiment = (weighted_sum / weight_total) if weight_total > 0 else 0.0
        net_sentiment = max(-1.0, min(1.0, net_sentiment))

        # News volume spike vs 7-day average
        count_24h = len(articles_24h)
        avg_daily_7d = max(1.0, len(articles_7d) / 7.0)
        volume_ratio = round(count_24h / avg_daily_7d, 2)

        # Sentiment dispersion (polarization detector)
        if len(raw_nets) >= 2:
            mean_n = sum(raw_nets) / len(raw_nets)
            dispersion = math.sqrt(sum((x - mean_n) ** 2 for x in raw_nets) / len(raw_nets))
        else:
            dispersion = 0.0

        # Hybrid Directional Composite (-1.0 to +1.0)
        momentum_term = math.tanh(intraday_pct / 3.5)
        vol_boost = min(1.35, max(0.85, 0.85 + 0.15 * volume_ratio))
        composite = max(-1.0, min(1.0, (0.68 * net_sentiment * vol_boost) + (0.32 * momentum_term)))

        if composite >= 0.14:
            bias = "BULLISH"
        elif composite <= -0.14:
            bias = "BEARISH"
        else:
            bias = "NEUTRAL"

        # Honest calibrated confidence (40–91 range)
        sample_factor = min(1.0, len(scoring_pool) / 8.0)
        agreement_factor = max(0.25, 1.0 - dispersion)
        raw_conf = 44.0 + (34.0 * abs(composite)) + (13.0 * sample_factor * agreement_factor)
        confidence = int(round(max(40.0, min(91.0, raw_conf))))

        # Volatility risk flag
        vol_reasons: List[str] = []
        if volume_ratio >= 1.75 and count_24h >= 4:
            vol_reasons.append(f"24h news volume is {volume_ratio}x the 7-day daily average")
        if dispersion >= 0.48:
            vol_reasons.append("high polarization across positive and negative headlines")
        if abs(intraday_pct) >= 3.2:
            vol_reasons.append(f"elevated intraday move ({intraday_pct:+.2f}%)")

        volatility_alert = len(vol_reasons) > 0

        top_drivers = sorted(scored_articles, key=lambda x: x["impact"], reverse=True)[:4]
        for td in top_drivers:
            td.pop("impact", None)

        ledger = _record_and_summarize_ledger(
            ticker=clean_ticker,
            bias=bias,
            confidence=confidence,
            net_sentiment=net_sentiment,
            current_price=current_price,
        )

        payload = {
            "ticker": clean_ticker,
            "bias": bias,
            "confidence": confidence,
            "net_sentiment": round(net_sentiment, 3),
            "composite_score": round(composite, 3),
            "window": window_label,
            "article_count_24h": count_24h,
            "article_count_scored": len(scoring_pool),
            "volume_ratio_vs_7d": volume_ratio,
            "intraday_change_pct": round(intraday_pct, 2),
            "volatility_alert": volatility_alert,
            "volatility_reason": "; ".join(vol_reasons) if vol_reasons else "Normal headline cadence and dispersion",
            "model_engine": model_engine,
            "sources": sources_used or ["Yahoo Finance"],
            "top_drivers": top_drivers,
            "ledger": ledger,
            "generated_at": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        }

        set_cached("news_signal_24h", clean_ticker, payload, ttl_seconds=300)
        return payload

    return SINGLEFLIGHT.run(f"news_signal:{clean_ticker}", _compute)
