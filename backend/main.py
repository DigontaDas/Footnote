"""
Footnote — Hardened FastAPI Backend Entrypoint (`backend/main.py`).

Fully open public equity research API (zero user login/registration friction):
- Application-layer WAF (XSS, SQLi, path traversal, null-byte & prompt-injection defense)
- Brute-force lockout on operator Admin Console (`/api/admin/unlock`)
- OWASP security headers (HSTS, CSP, COOP, CORP, XFO, nosniff), 64 KB body cap & sliding-window rate limiter
- SingleFlight stampede coalescing, L1/L2 SQLite WAL caching, and concurrent batch live quotes
"""

from __future__ import annotations

from contextlib import asynccontextmanager
import logging
import os
from typing import Any, Dict, List, Literal, Optional

from fastapi import Depends, FastAPI, HTTPException, Query, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, RedirectResponse
from pathlib import Path
from pydantic import BaseModel, Field

from services.auth import Principal, require_role
from services.admin_control import (
    AdminUnlockRequest,
    CachePurgeRequest,
    RuntimeConfigUpdate,
    delete_chroma_ticker,
    force_reindex_chroma_ticker,
    get_admin_dashboard_snapshot,
    unlock_admin_session,
    update_runtime_config,
)
from services.cache_store import clear_cache_entries, init_cache_db
from services.comparison import compare_peers, compare_peers_metrics_fast
from services.concurrency import SINGLEFLIGHT
from services.dcf_engine import DCFInput, DCFOutput, calculate_dcf
from services.global_markets import search_global_companies, warmup_global_search_index
from services.llm_client import get_llm_config
from services.market_data import (
    TickerNotFoundError,
    get_batch_live_quotes,
    get_company_overview,
    get_company_signals,
    get_live_quote,
)
from services.news_signal import get_company_news_signal, warmup_finbert_background
from services.rag_engine import get_ingestion_status, ingest_company_filing, query_filing
from services.watchlist_alerts import (
    TestAlertRequest,
    WatchlistConfigUpdate,
    delete_watchlist_ticker,
    dispatch_watchlist_alert,
    get_watchlist_with_quotes,
    upsert_watchlist_config,
)
from services.security_middleware import (
    SecurityAndRateLimitMiddleware,
    get_client_ip,
    validate_ticker_symbol,
)

logger = logging.getLogger("footnote.api")
logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(name)s: %(message)s")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_cache_db()
    warmup_global_search_index()
    warmup_finbert_background()
    yield


app = FastAPI(
    title="Footnote API",
    description=(
        "Footnote — Open Public Equity Research Platform. "
        "Query SEC Form 10-K filings with verbatim citations, compare peers, "
        "track analyst signals & earnings surprises, and run deterministic DCF valuations."
    ),
    version="2.0.0",
    lifespan=lifespan,
)

raw_origins = os.getenv(
    "ALLOWED_ORIGINS",
    "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173",
)
allowed_origins = [o.strip() for o in raw_origins.split(",") if o.strip()]
allow_vercel_regex = (
    r"https://.*\.vercel\.app"
    if os.getenv("ALLOW_VERCEL_PREVIEWS", "true").strip().lower() in {"1", "true", "yes"}
    else None
)

app.add_middleware(GZipMiddleware, minimum_size=500)
app.add_middleware(SecurityAndRateLimitMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_origin_regex=allow_vercel_regex,
    allow_credentials=True,
    allow_methods=["GET", "POST", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-API-Key", "X-Request-ID"],
    expose_headers=["X-Request-ID", "X-Process-Time-Ms", "X-RateLimit-Limit", "X-RateLimit-Remaining"],
)


class AskFilingRequest(BaseModel):
    question: str = Field(
        ...,
        min_length=3,
        max_length=1000,
        description="Natural-language research question against the company's Form 10-K.",
        examples=["What are the top 3 supply chain risks?"],
    )


class CitationItem(BaseModel):
    chunk_id: str
    section: str
    paragraph_num: int
    filing_date: str
    excerpt: str
    context_before: Optional[str] = ""
    context_after: Optional[str] = ""
    sha256: Optional[str] = ""


class AskFilingResponse(BaseModel):
    answer: str
    citations: List[CitationItem]


class IngestRequest(BaseModel):
    form: Literal["10-K", "10-Q"] = Field(default="10-K", description="Allowed SEC filing form type")
    force: bool = Field(
        default=False,
        description="Force re-chunking even if cached (operator Admin session only)",
    )


def _safe_500(request: Request, action_desc: str, exc: Exception) -> HTTPException:
    req_id = getattr(request.state, "request_id", "unknown")
    logger.exception("[%s] %s failed: %s", req_id, action_desc, exc)
    return HTTPException(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail=f"{action_desc} encountered an upstream processing error (ref: {req_id}).",
    )


# ---------------------------------------------------------------------------
# System Health
# ---------------------------------------------------------------------------


@app.get("/api/desktop/download", tags=["System"])
def api_download_desktop_exe():
    """Serve the standalone Windows FootnoteWatcher.exe locally or redirect to GitHub Releases."""
    exe_path = Path(__file__).resolve().parent.parent / "desktop_agent" / "dist" / "FootnoteWatcher.exe"
    if exe_path.exists():
        return FileResponse(
            path=str(exe_path),
            filename="FootnoteWatcher.exe",
            media_type="application/octet-stream",
        )
    return RedirectResponse(
        url="https://github.com/DigontaDas/Footnote/releases/latest/download/FootnoteWatcher.exe",
        status_code=302,
    )


@app.get("/api/health", tags=["System"])
def health_check() -> Dict[str, Any]:
    cfg = get_llm_config()
    return {
        "status": "ok",
        "service": "Footnote Equity Research Engine",
        "version": "2.0.0",
        "open_access": True,
        "llm_provider": cfg["provider"],
        "llm_model": cfg["model"],
        "llm_key_configured": bool(cfg["api_key"]) or cfg["provider"] == "ollama",
        "embedding_model": cfg["embedding_model"],
    }


# ---------------------------------------------------------------------------
# Operator Admin Control Center (Passcode + Brute-Force Lockout)
# ---------------------------------------------------------------------------


@app.post("/api/admin/unlock", tags=["Admin"])
def api_admin_unlock(body: AdminUnlockRequest, request: Request) -> Dict[str, Any]:
    client_ip = get_client_ip(request)
    return unlock_admin_session(body.passcode, client_ip=client_ip)


@app.get("/api/admin/dashboard", tags=["Admin"])
def api_admin_dashboard(_admin: Principal = Depends(require_role("admin"))) -> Dict[str, Any]:
    return get_admin_dashboard_snapshot(get_llm_config())


@app.post("/api/admin/config", tags=["Admin"])
def api_admin_update_config(
    body: RuntimeConfigUpdate,
    _admin: Principal = Depends(require_role("admin")),
) -> Dict[str, Any]:
    updated = update_runtime_config(body)
    return {"status": "updated", "runtime_config": updated}


@app.post("/api/admin/cache/purge", tags=["Admin"])
def api_admin_purge_cache(
    body: CachePurgeRequest,
    _admin: Principal = Depends(require_role("admin")),
) -> Dict[str, Any]:
    return clear_cache_entries(scope=body.scope, target=body.target)


@app.delete("/api/admin/chroma/{ticker}", tags=["Admin"])
def api_admin_delete_chroma(
    ticker: str,
    _admin: Principal = Depends(require_role("admin")),
) -> Dict[str, Any]:
    try:
        return delete_chroma_ticker(ticker)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/admin/chroma/{ticker}/reindex", tags=["Admin"])
def api_admin_reindex_chroma(
    ticker: str,
    request: Request,
    _admin: Principal = Depends(require_role("admin")),
) -> Dict[str, Any]:
    try:
        return force_reindex_chroma_ticker(ticker)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except TickerNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except Exception as exc:
        raise _safe_500(request, f"Admin force re-index for '{ticker}'", exc) from exc


# ---------------------------------------------------------------------------
# Open Market Data, Signals, SEC Filings RAG, Peer Comparison & DCF Endpoints
# ---------------------------------------------------------------------------


@app.get("/api/market/search", tags=["Market Data"])
def api_market_search(
    q: str = Query(..., min_length=1, max_length=80, description="Company name, country, or stock symbol."),
    limit: int = Query(10, ge=1, le=20),
) -> Dict[str, Any]:
    """Smooth worldwide + Bangladesh DSE company search autocomplete."""
    results = search_global_companies(q, limit=limit)
    return {"query": q, "count": len(results), "results": results}


@app.get("/api/market/quotes", tags=["Market Data"])
def api_market_batch_quotes(
    request: Request,
    tickers: str = Query(
        "NVDA,AAPL,MSFT,AMZN,GOOGL,META,TSLA,AMD",
        max_length=650,
        description="Comma-separated list of up to 50 global stock symbols.",
    ),
) -> Dict[str, Any]:
    raw_list = [t.strip() for t in tickers.split(",") if t.strip()]
    if not raw_list:
        raise HTTPException(status_code=400, detail="Please enter at least one company or stock symbol.")
    if len(raw_list) > 50:
        raise HTTPException(status_code=400, detail="Maximum 50 stocks per batch quote request.")
    try:
        return get_batch_live_quotes(raw_list)
    except Exception as exc:
        raise _safe_500(request, "Batch live quote lookup", exc) from exc


@app.get("/api/company/{ticker}/overview", tags=["Company Research"])
def api_company_overview(ticker: str, request: Request) -> Dict[str, Any]:
    try:
        clean_ticker = validate_ticker_symbol(ticker)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    try:
        overview = get_company_overview(clean_ticker)
        overview["rag_status"] = get_ingestion_status(clean_ticker)
        return overview
    except TickerNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except Exception as exc:
        raise _safe_500(request, f"Overview lookup for '{clean_ticker}'", exc) from exc


@app.get("/api/company/{ticker}/quote", tags=["Company Research"])
def api_company_live_quote(ticker: str, request: Request) -> Dict[str, Any]:
    try:
        clean_ticker = validate_ticker_symbol(ticker)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    try:
        return get_live_quote(clean_ticker)
    except TickerNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except Exception as exc:
        raise _safe_500(request, f"Live quote lookup for '{clean_ticker}'", exc) from exc


@app.get("/api/company/{ticker}/signals", tags=["Company Research"])
def api_company_signals(ticker: str, request: Request) -> Dict[str, Any]:
    """Analyst targets, technicals, quality health ratios, EPS surprises & SEC filings feed."""
    try:
        clean_ticker = validate_ticker_symbol(ticker)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    try:
        return get_company_signals(clean_ticker)
    except TickerNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except Exception as exc:
        raise _safe_500(request, f"Signals lookup for '{clean_ticker}'", exc) from exc


@app.get("/api/company/{ticker}/news-signal", tags=["News Signal Engine"])
def api_company_news_signal(ticker: str, request: Request) -> Dict[str, Any]:
    """24h FinBERT news sentiment, time-decayed directional bias, volatility alert & SQLite hit-rate ledger."""
    try:
        clean_ticker = validate_ticker_symbol(ticker)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    try:
        return get_company_news_signal(clean_ticker)
    except TickerNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except Exception as exc:
        raise _safe_500(request, f"24h news signal for '{clean_ticker}'", exc) from exc


# ---------------------------------------------------------------------------
# Zero-Login Watchlist & Desktop Companion Alert Endpoints
# ---------------------------------------------------------------------------


@app.get("/api/watchlist", tags=["Watchlist & Alerts"])
def api_get_watchlist(request: Request) -> Dict[str, Any]:
    try:
        return get_watchlist_with_quotes()
    except Exception as exc:
        raise _safe_500(request, "Read local watchlist configuration", exc) from exc


@app.post("/api/watchlist", tags=["Watchlist & Alerts"])
def api_upsert_watchlist(body: WatchlistConfigUpdate, request: Request) -> Dict[str, Any]:
    try:
        return upsert_watchlist_config(body)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise _safe_500(request, "Update local watchlist configuration", exc) from exc


@app.delete("/api/watchlist/{ticker}", tags=["Watchlist & Alerts"])
def api_delete_watchlist_rule(ticker: str, request: Request) -> Dict[str, Any]:
    try:
        return delete_watchlist_ticker(ticker)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise _safe_500(request, f"Remove '{ticker}' from watchlist", exc) from exc


@app.post("/api/watchlist/test-alert", tags=["Watchlist & Alerts"])
def api_trigger_test_alert(
    request: Request,
    body: Optional[TestAlertRequest] = None,
) -> Dict[str, Any]:
    req = body or TestAlertRequest()
    try:
        return dispatch_watchlist_alert(ticker=req.ticker, is_test=True)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except TickerNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except Exception as exc:
        raise _safe_500(request, f"Test alert dispatch for '{req.ticker}'", exc) from exc


@app.post("/api/company/{ticker}/ingest", tags=["Filing RAG"])
def api_ingest_company(
    ticker: str,
    request: Request,
    body: Optional[IngestRequest] = None,
) -> Dict[str, Any]:
    req = body or IngestRequest()
    if req.force:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Force re-indexing is restricted to the Admin Console.",
        )

    try:
        clean_ticker = validate_ticker_symbol(ticker)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    try:
        return ingest_company_filing(ticker=clean_ticker, form=req.form, force=False)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except TickerNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except Exception as exc:
        raise _safe_500(request, f"SEC {req.form} ingestion for '{clean_ticker}'", exc) from exc


@app.post(
    "/api/company/{ticker}/ask",
    response_model=AskFilingResponse,
    tags=["Filing RAG"],
)
def api_ask_company(
    ticker: str,
    body: AskFilingRequest,
    request: Request,
) -> Dict[str, Any]:
    try:
        clean_ticker = validate_ticker_symbol(ticker)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    try:
        return query_filing(ticker=clean_ticker, question=body.question)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except TickerNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except Exception as exc:
        raise _safe_500(request, f"10-K RAG query for '{clean_ticker}'", exc) from exc


@app.get("/api/compare/fast", tags=["Peer Comparison"])
def api_compare_peers_fast(
    request: Request,
    ticker_a: str = Query("NVDA", min_length=1, max_length=10),
    ticker_b: str = Query("AMD", min_length=1, max_length=10),
) -> Dict[str, Any]:
    try:
        clean_a = validate_ticker_symbol(ticker_a)
        clean_b = validate_ticker_symbol(ticker_b)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if clean_a == clean_b:
        raise HTTPException(status_code=400, detail="Please select two distinct stock tickers to compare.")
    try:
        return SINGLEFLIGHT.run(
            f"compare_fast:{clean_a}:{clean_b}",
            lambda: compare_peers_metrics_fast(ticker_a=clean_a, ticker_b=clean_b),
        )
    except TickerNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except Exception as exc:
        raise _safe_500(request, f"Fast peer metrics '{clean_a}' vs '{clean_b}'", exc) from exc


@app.get("/api/compare", tags=["Peer Comparison"])
def api_compare_peers(
    request: Request,
    ticker_a: str = Query("NVDA", min_length=1, max_length=10, description="Primary ticker symbol"),
    ticker_b: str = Query("AMD", min_length=1, max_length=10, description="Peer ticker symbol"),
) -> Dict[str, Any]:
    try:
        clean_a = validate_ticker_symbol(ticker_a)
        clean_b = validate_ticker_symbol(ticker_b)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    if clean_a == clean_b:
        raise HTTPException(status_code=400, detail="Please select two distinct stock tickers to compare.")

    try:
        return SINGLEFLIGHT.run(
            f"compare:{clean_a}:{clean_b}",
            lambda: compare_peers(ticker_a=clean_a, ticker_b=clean_b),
        )
    except TickerNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except Exception as exc:
        raise _safe_500(request, f"Peer comparison '{clean_a}' vs '{clean_b}'", exc) from exc


@app.post(
    "/api/dcf/calculate",
    response_model=DCFOutput,
    tags=["DCF Valuation"],
)
def api_calculate_dcf(body: DCFInput, request: Request) -> DCFOutput:
    try:
        return calculate_dcf(body)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise _safe_500(request, "DCF valuation calculation", exc) from exc
