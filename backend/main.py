"""
Footnote — FastAPI Backend Entrypoint (`backend/main.py`).
Exposes institutional equity overview, SEC 10-K RAG ingestion & citation Q&A,
side-by-side peer comparison, and deterministic DCF valuation endpoints.
"""

from __future__ import annotations

from typing import Any, Dict, List, Optional

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from services.cache_store import init_cache_db
from services.comparison import compare_peers
from services.dcf_engine import DCFInput, DCFOutput, calculate_dcf
from services.llm_client import get_llm_config
from services.market_data import TickerNotFoundError, get_company_overview
from services.rag_engine import get_ingestion_status, ingest_company_filing, query_filing

app = FastAPI(
    title="Footnote API",
    description=(
        "Footnote — Institutional AI Equity Research & Earnings Intelligence Copilot. "
        "Interrogate real SEC 10-K filings with verbatim citations, compare peers side-by-side, "
        "and run deterministic DCF valuations."
    ),
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def on_startup() -> None:
    init_cache_db()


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
    form: str = Field(default="10-K", description="SEC filing form type (10-K or 10-Q)")
    force: bool = Field(default=False, description="Force re-chunking even if cached in ChromaDB")


@app.get("/api/health", tags=["System"])
def health_check() -> Dict[str, Any]:
    cfg = get_llm_config()
    return {
        "status": "ok",
        "service": "Footnote Equity Research Engine",
        "llm_provider": cfg["provider"],
        "llm_model": cfg["model"],
        "llm_key_configured": bool(cfg["api_key"]) or cfg["provider"] == "ollama",
        "embedding_model": cfg["embedding_model"],
    }


@app.get("/api/company/{ticker}/overview", tags=["Company Research"])
def api_company_overview(ticker: str) -> Dict[str, Any]:
    try:
        overview = get_company_overview(ticker)
        rag_status = get_ingestion_status(ticker)
        overview["rag_status"] = rag_status
        return overview
    except TickerNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Failed to retrieve market & SEC XBRL overview for '{ticker.upper()}': {exc}",
        ) from exc


@app.post("/api/company/{ticker}/ingest", tags=["Filing RAG"])
def api_ingest_company(ticker: str, body: Optional[IngestRequest] = None) -> Dict[str, Any]:
    req = body or IngestRequest()
    try:
        return ingest_company_filing(ticker=ticker, form=req.form, force=req.force)
    except TickerNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Failed to ingest SEC {req.form} filing for '{ticker.upper()}': {exc}",
        ) from exc


@app.post(
    "/api/company/{ticker}/ask",
    response_model=AskFilingResponse,
    tags=["Filing RAG"],
)
def api_ask_company(ticker: str, body: AskFilingRequest) -> Dict[str, Any]:
    try:
        return query_filing(ticker=ticker, question=body.question)
    except TickerNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Failed to interrogate 10-K filing for '{ticker.upper()}': {exc}",
        ) from exc


@app.get("/api/compare", tags=["Peer Comparison"])
def api_compare_peers(
    ticker_a: str = Query("NVDA", min_length=1, max_length=10, description="Primary ticker symbol"),
    ticker_b: str = Query("AMD", min_length=1, max_length=10, description="Peer ticker symbol"),
) -> Dict[str, Any]:
    if ticker_a.strip().upper() == ticker_b.strip().upper():
        raise HTTPException(status_code=400, detail="Please select two distinct stock tickers to compare.")
    try:
        return compare_peers(ticker_a=ticker_a, ticker_b=ticker_b)
    except TickerNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Peer comparison failed for '{ticker_a.upper()}' vs '{ticker_b.upper()}': {exc}",
        ) from exc


@app.post(
    "/api/dcf/calculate",
    response_model=DCFOutput,
    tags=["DCF Valuation"],
)
def api_calculate_dcf(body: DCFInput) -> DCFOutput:
    try:
        return calculate_dcf(body)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"DCF calculation error: {exc}") from exc
