"""
SQLite-backed cache store (`cache.db`) for SEC filings, parsed financial statements,
and market overview snapshots so repeat queries are sub-millisecond and respect SEC rate limits.
"""

from __future__ import annotations

import json
import os
import sqlite3
import time
from pathlib import Path
from typing import Any, Optional


DEFAULT_DB_PATH = Path(__file__).resolve().parent.parent / "data" / "cache.db"


def _get_db_path() -> Path:
    env_path = os.getenv("CACHE_DB_PATH")
    if env_path:
        p = Path(env_path)
        if not p.is_absolute():
            p = Path(__file__).resolve().parent / p
        return p
    return DEFAULT_DB_PATH


def init_cache_db() -> Path:
    db_path = _get_db_path()
    db_path.parent.mkdir(parents=True, exist_ok=True)
    with sqlite3.connect(str(db_path), timeout=15.0) as conn:
        conn.execute("PRAGMA journal_mode=WAL;")
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS kv_cache (
                cache_key TEXT PRIMARY KEY,
                namespace TEXT NOT NULL,
                ticker TEXT NOT NULL,
                payload_json TEXT NOT NULL,
                created_at REAL NOT NULL,
                expires_at REAL NOT NULL
            )
            """
        )
        conn.execute("CREATE INDEX IF NOT EXISTS idx_kv_ticker ON kv_cache(ticker, namespace);")
        conn.commit()
    return db_path


def get_cached(namespace: str, ticker: str, allow_stale: bool = False) -> Optional[Any]:
    db_path = init_cache_db()
    cache_key = f"{namespace}:{ticker.upper()}"
    now = time.time()
    with sqlite3.connect(str(db_path), timeout=15.0) as conn:
        row = conn.execute(
            "SELECT payload_json, expires_at FROM kv_cache WHERE cache_key = ?",
            (cache_key,),
        ).fetchone()
    if not row:
        return None
    payload_json, expires_at = row
    if not allow_stale and expires_at < now:
        return None
    try:
        return json.loads(payload_json)
    except json.JSONDecodeError:
        return None


def set_cached(namespace: str, ticker: str, payload: Any, ttl_seconds: int = 3600) -> None:
    db_path = init_cache_db()
    cache_key = f"{namespace}:{ticker.upper()}"
    now = time.time()
    expires_at = now + ttl_seconds
    serialized = json.dumps(payload, default=str)
    with sqlite3.connect(str(db_path), timeout=15.0) as conn:
        conn.execute(
            """
            INSERT INTO kv_cache (cache_key, namespace, ticker, payload_json, created_at, expires_at)
            VALUES (?, ?, ?, ?, ?, ?)
            ON CONFLICT(cache_key) DO UPDATE SET
                payload_json = excluded.payload_json,
                created_at = excluded.created_at,
                expires_at = excluded.expires_at
            """,
            (cache_key, namespace, ticker.upper(), serialized, now, expires_at),
        )
        conn.commit()
