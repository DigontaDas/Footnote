"""
Footnote — Hardened FastAPI Backend Entrypoint (`backend/main.py`).

System Design & Security Highlights:
- Optional JWT Bearer / API-Key Authentication + RBAC (`guest`, `analyst`, `admin`)
  preserving zero-login friction for standard public equity research.
- OWASP Security Headers, explicit CORS origin allowlist, 64 KB body cap, and tiered
  sliding-window rate limiting (`SecurityAndRateLimitMiddleware`).
- SingleFlight stampede coalescing, L1/L2 caching, and sanitized error handling.
"""

from __future__ import annotations

from contextlib import asynccontextmanager
import logging
import os
from typing import Any, Dict, List, Literal, Optional

from fastapi import Depends, FastAPI, HTTPException, Query, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from pydantic import BaseModel, Field

from services.auth import (
    AuthTokenResponse,
    LoginRequest,
    Principal,
    RegisterRequest,
    authenticate_user,
    get_current_principal,
    init_auth_tables,
    register_user,
    require_role,
)
from services.cache_store import get_cache_stats, init_cache_db
from services.comparison import compare_peers
from services.concurrency import SINGLEFLIGHT
from services.dcf_engine import DCFInput, DCFOutput, calculate_dcf
from services.llm_client import get_llm_config
from services.market_data import TickerNotFoundError, get_company_overview, get_live_quote
from services.rag_engine import get_ingestion_status, ingest_company_filing, query_filing
from services.security_middleware import (
    SYSTEM_METRICS,
    SecurityAndRateLimitMiddleware,
    validate_ticker_symbol,
)

logger = logging.getLogger("footnote.api")
logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(name)s: %(message)s")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_cache_db()
    init_auth_tables()
    yield


app = FastAPI(
    title="Footnote API",
    description=(
        "Footnote — Institutional AI Equity Research & Earnings Intelligence Copilot. "
        "Interrogate real SEC 10-K filings with verbatim citations, compare peers side-by-side, "
        "and run deterministic DCF valuations."
    ),
    version="1.1.0",
    lifespan=lifespan,
)

raw_origins = os.getenv(
    "ALLOWED_ORIGINS",
    "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173",
)
allowed_origins = [o.strip() for o in raw_origins.split(",") if o.strip()]

app.add_middleware(GZipMiddleware, minimum_size=500)
app.add_middleware(SecurityAndRateLimitMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-API-Key", "X-Request-ID"],
    expose_headers=["X-Request-ID", "X-Process-Time-Ms", "X-RateLimit-Limit", "X-RateLimit-Remaining"],
)


class AskFilingRequest(BaseModel):
    question: str = Field(
        ...,
        min_length=3,
        max_length=1000,
        description="Natural-language research question to run against the company's indexed 10-K filing.",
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
        description="Force re-chunking even if cached in ChromaDB (requires authenticated Analyst/Admin role)",
    )


def _safe_500(request: Request, action_desc: str, exc: Exception) -> HTTPException:
    req_id = getattr(request.state, "request_id", "unknown")
    logger.exception("[%s] %s failed: %s", req_id, action_desc, exc)
    return HTTPException(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail=f"{action_desc} encountered an upstream processing error (ref: {req_id}).",
    )


# ---------------------------------------------------------------------------
# System & Observability Endpoints
# ---------------------------------------------------------------------------


@app.get("/api/health", tags=["System"])
def health_check() -> Dict[str, Any]:
    cfg = get_llm_config()
    return {
        "status": "ok",
        "service": "Footnote Equity Research Engine",
        "version": "1.1.0",
        "llm_provider": cfg["provider"],
        "llm_model": cfg["model"],
        "llm_key_configured": bool(cfg["api_key"]) or cfg["provider"] == "ollama",
        "embedding_model": cfg["embedding_model"],
    }


@app.get("/api/system/metrics", tags=["System"])
def system_metrics(principal: Principal = Depends(require_role("analyst"))) -> Dict[str, Any]:
    """Protected operational telemetry (requires Analyst JWT or Admin X-API-Key)."""
    return {
        "requested_by": {"email": principal.email, "role": principal.role},
        "http": SYSTEM_METRICS.snapshot(),
        "cache": get_cache_stats(),
        "singleflight": SINGLEFLIGHT.stats(),
    }


# ---------------------------------------------------------------------------
# Authentication & Session Identity Endpoints
# ---------------------------------------------------------------------------


@app.post("/api/auth/register", response_model=AuthTokenResponse, status_code=201, tags=["Auth"])
def api_auth_register(body: RegisterRequest) -> AuthTokenResponse:
    return register_user(body)


@app.post("/api/auth/login", response_model=AuthTokenResponse, tags=["Auth"])
def api_auth_login(body: LoginRequest) -> AuthTokenResponse:
    return authenticate_user(body)


@app.get("/api/auth/me", tags=["Auth"])
def api_auth_me(principal: Principal = Depends(get_current_principal)) -> Dict[str, Any]:
    return {
        "authenticated": principal.is_authenticated,
        "role": principal.role,
        "display_name": principal.display_name,
        "email": principal.email,
    }


# ---------------------------------------------------------------------------
# Core Equity Research, RAG, Peer Comparison & DCF Endpoints
# ---------------------------------------------------------------------------


@app.get("/api/company/{ticker}/overview", tags=["Company Research"])
def api_company_overview(
    ticker: str,
    request: Request,
    _principal: Principal = Depends(get_current_principal),
) -> Dict[str, Any]:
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
def api_company_live_quote(
    ticker: str,
    request: Request,
    _principal: Principal = Depends(get_current_principal),
) -> Dict[str, Any]:
    """Ultra-fast live quote pulse endpoint for real-time frontend auto-updates."""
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


@app.post("/api/company/{ticker}/ingest", tags=["Filing RAG"])
def api_ingest_company(
    ticker: str,
    request: Request,
    body: Optional[IngestRequest] = None,
    principal: Principal = Depends(get_current_principal),
) -> Dict[str, Any]:
    req = body or IngestRequest()

    # Authorization gate: anonymous guests cannot force-wipe & re-embed cached 10-K indices
    if req.force and not principal.is_authenticated:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Force re-indexing (`force=true`) requires an authenticated Footnote Analyst session.",
        )

    try:
        clean_ticker = validate_ticker_symbol(ticker)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    try:
        return ingest_company_filing(ticker=clean_ticker, form=req.form, force=req.force)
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
    _principal: Principal = Depends(get_current_principal),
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
        raise _safe_500(request, f"10-K RAG interrogation for '{clean_ticker}'", exc) from exc


@app.get("/api/compare", tags=["Peer Comparison"])
def api_compare_peers(
    request: Request,
    ticker_a: str = Query("NVDA", min_length=1, max_length=10, description="Primary ticker symbol"),
    ticker_b: str = Query("AMD", min_length=1, max_length=10, description="Peer ticker symbol"),
    _principal: Principal = Depends(get_current_principal),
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
def api_calculate_dcf(
    body: DCFInput,
    request: Request,
    _principal: Principal = Depends(get_current_principal),
) -> DCFOutput:
    try:
        return calculate_dcf(body)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise _safe_500(request, "DCF valuation calculation", exc) from exc
