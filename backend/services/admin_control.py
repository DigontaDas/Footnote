"""
Admin Control Center Service (`services/admin_control.py`).
Provides live runtime configuration overrides, SQLite L1/L2 cache inspection & targeted eviction,
ChromaDB vector index inventory & management, user RBAC administration, and Admin passcode unlock.
"""

from __future__ import annotations

import hmac
import os
import sqlite3
import threading
from typing import Any, Dict, List, Optional

from fastapi import HTTPException, status
from pydantic import BaseModel, Field

from .auth import create_jwt_token, init_auth_tables
from .cache_store import clear_cache_entries, get_cache_namespace_summary, get_cache_stats, get_db_path
from .concurrency import SINGLEFLIGHT
from .rag_engine import get_filing_collection, ingest_company_filing
from .security_middleware import (
    ADMIN_BRUTEFORCE_GUARD,
    GLOBAL_RATE_LIMITER,
    SYSTEM_METRICS,
    validate_ticker_symbol,
)

_CONFIG_LOCK = threading.Lock()
_RUNTIME_OVERRIDES: Dict[str, Any] = {
    "llm_provider": None,  # None = defer to .env
    "llm_model": None,
    "guest_rpm": int(os.getenv("RATE_LIMIT_GUEST_RPM", "90")),
    "guest_rag_rpm": int(os.getenv("RATE_LIMIT_GUEST_RAG_RPM", "20")),
    "analyst_rpm": int(os.getenv("RATE_LIMIT_ANALYST_RPM", "240")),
    "analyst_rag_rpm": int(os.getenv("RATE_LIMIT_ANALYST_RAG_RPM", "60")),
}


def get_runtime_overrides() -> Dict[str, Any]:
    with _CONFIG_LOCK:
        return dict(_RUNTIME_OVERRIDES)


class AdminUnlockRequest(BaseModel):
    passcode: str = Field(..., min_length=4, max_length=128)


class RuntimeConfigUpdate(BaseModel):
    llm_provider: Optional[str] = Field(default=None, description="gemini | openai | ollama | extractive")
    llm_model: Optional[str] = Field(default=None, max_length=80)
    guest_rpm: Optional[int] = Field(default=None, ge=10, le=2000)
    guest_rag_rpm: Optional[int] = Field(default=None, ge=3, le=500)
    analyst_rpm: Optional[int] = Field(default=None, ge=20, le=5000)
    analyst_rag_rpm: Optional[int] = Field(default=None, ge=5, le=1000)


class CachePurgeRequest(BaseModel):
    scope: str = Field(
        default="l1",
        description="'l1' | 'expired' | 'ticker' | 'namespace' | 'all'",
    )
    target: Optional[str] = Field(default=None, max_length=40)


class RoleUpdateRequest(BaseModel):
    role: str = Field(..., pattern="^(analyst|admin)$")


def unlock_admin_session(passcode: str, client_ip: str = "unknown") -> Dict[str, Any]:
    locked, retry_after = ADMIN_BRUTEFORCE_GUARD.is_locked(client_ip)
    if locked:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Too many failed admin attempts. Locked for {retry_after}s.",
            headers={"Retry-After": str(retry_after)},
        )

    expected = os.getenv("ADMIN_PASSCODE", "footnote-admin-2026").strip()
    if not hmac.compare_digest(passcode.strip(), expected):
        ADMIN_BRUTEFORCE_GUARD.record_failure(client_ip)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid Admin passcode.",
        )

    ADMIN_BRUTEFORCE_GUARD.reset(client_ip)
    token = create_jwt_token(
        user_id=0,
        email="admin@footnote.terminal",
        display_name="Terminal Admin",
        role="admin",
    )
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": {
            "id": 0,
            "email": "admin@footnote.terminal",
            "display_name": "Terminal Admin",
            "role": "admin",
        },
    }


def update_runtime_config(update: RuntimeConfigUpdate) -> Dict[str, Any]:
    import services.security_middleware as sec_mw

    with _CONFIG_LOCK:
        if update.llm_provider is not None:
            prov = update.llm_provider.strip().lower()
            if prov not in {"gemini", "openai", "ollama", "extractive", ""}:
                raise HTTPException(status_code=400, detail="Unsupported LLM provider.")
            _RUNTIME_OVERRIDES["llm_provider"] = prov or None

        if update.llm_model is not None:
            _RUNTIME_OVERRIDES["llm_model"] = update.llm_model.strip() or None

        if update.guest_rpm is not None:
            _RUNTIME_OVERRIDES["guest_rpm"] = update.guest_rpm
        if update.guest_rag_rpm is not None:
            _RUNTIME_OVERRIDES["guest_rag_rpm"] = update.guest_rag_rpm
        if update.analyst_rpm is not None:
            _RUNTIME_OVERRIDES["analyst_rpm"] = update.analyst_rpm
        if update.analyst_rag_rpm is not None:
            _RUNTIME_OVERRIDES["analyst_rag_rpm"] = update.analyst_rag_rpm

        # Apply updated rate limits directly to active middleware tuple
        sec_mw.GUEST_LIMITS = (_RUNTIME_OVERRIDES["guest_rpm"], _RUNTIME_OVERRIDES["guest_rag_rpm"])
        sec_mw.ANALYST_LIMITS = (_RUNTIME_OVERRIDES["analyst_rpm"], _RUNTIME_OVERRIDES["analyst_rag_rpm"])

        return dict(_RUNTIME_OVERRIDES)


def get_chroma_inventory() -> List[Dict[str, Any]]:
    collection = get_filing_collection()
    got = collection.get(include=["metadatas"])
    metas = got.get("metadatas") or []

    by_ticker: Dict[str, Dict[str, Any]] = {}
    for m in metas:
        if not m:
            continue
        sym = str(m.get("ticker", "UNKNOWN"))
        entry = by_ticker.get(sym)
        if entry is None:
            by_ticker[sym] = {
                "ticker": sym,
                "form": m.get("form", "10-K"),
                "filing_date": m.get("filing_date", ""),
                "chunk_count": 1,
                "sections": {m.get("section", "10-K")},
            }
        else:
            entry["chunk_count"] += 1
            if m.get("section"):
                entry["sections"].add(m["section"])

    inventory = []
    for sym in sorted(by_ticker.keys()):
        item = by_ticker[sym]
        inventory.append(
            {
                "ticker": item["ticker"],
                "form": item["form"],
                "filing_date": item["filing_date"],
                "chunk_count": item["chunk_count"],
                "sections": sorted(list(item["sections"])),
            }
        )
    return inventory


def delete_chroma_ticker(ticker: str) -> Dict[str, Any]:
    clean = validate_ticker_symbol(ticker)
    collection = get_filing_collection()
    existing = collection.get(where={"ticker": clean})
    ids = existing.get("ids") or []
    if ids:
        collection.delete(ids=ids)
    clear_cache_entries(scope="ticker", target=clean)
    return {"ticker": clean, "deleted_chunks": len(ids)}


def force_reindex_chroma_ticker(ticker: str) -> Dict[str, Any]:
    clean = validate_ticker_symbol(ticker)
    clear_cache_entries(scope="ticker", target=clean)
    return ingest_company_filing(ticker=clean, form="10-K", force=True)


def list_registered_users() -> List[Dict[str, Any]]:
    init_auth_tables()
    db_path = get_db_path()
    with sqlite3.connect(str(db_path), timeout=15.0) as conn:
        rows = conn.execute(
            "SELECT id, email, display_name, role, created_at FROM users ORDER BY created_at DESC LIMIT 100"
        ).fetchall()
    return [
        {
            "id": int(r[0]),
            "email": r[1],
            "display_name": r[2],
            "role": r[3],
            "created_at": r[4],
        }
        for r in rows
    ]


def update_user_role(user_id: int, new_role: str) -> Dict[str, Any]:
    init_auth_tables()
    db_path = get_db_path()
    with sqlite3.connect(str(db_path), timeout=15.0) as conn:
        cur = conn.execute("UPDATE users SET role = ? WHERE id = ?", (new_role, user_id))
        conn.commit()
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="User not found.")
    return {"id": user_id, "role": new_role}


def get_admin_dashboard_snapshot(effective_llm_cfg: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "telemetry": {
            "http": SYSTEM_METRICS.snapshot(),
            "cache": get_cache_stats(),
            "singleflight": SINGLEFLIGHT.stats(),
            "rate_limiter_buckets": len(getattr(GLOBAL_RATE_LIMITER, "_buckets", {})),
        },
        "runtime_config": {
            **get_runtime_overrides(),
            "effective_provider": effective_llm_cfg["provider"],
            "effective_model": effective_llm_cfg["model"],
            "llm_key_configured": bool(effective_llm_cfg["api_key"])
            or effective_llm_cfg["provider"] == "ollama",
        },
        "cache_namespaces": get_cache_namespace_summary(),
        "chroma_inventory": get_chroma_inventory(),
        "users": list_registered_users(),
    }
