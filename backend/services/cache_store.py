"""
Two-Tier Cache Store (`services/cache_store.py`):
- L1: Thread-safe bounded in-memory TTL LRU cache (`maxsize=256`) for sub-0.2ms hot ticker reads.
- L2: Persistent SQLite WAL store (`cache.db`) initialized once at startup to avoid DDL contention.
Supports Stale-While-Revalidate (`allow_stale=True`) for upstream circuit-breaker resilience.
"""

from __future__ import annotations

import collections
import copy
import json
import os
import sqlite3
import threading
import time
from pathlib import Path
from typing import Any, Dict, Optional, Tuple

DEFAULT_DB_PATH = Path(__file__).resolve().parent.parent / "data" / "cache.db"

_INIT_LOCK = threading.Lock()
_INITIALIZED_PATH: Optional[Path] = None

_L1_LOCK = threading.Lock()
_L1_MAX_ITEMS = 256
_L1_CACHE: "collections.OrderedDict[str, Tuple[Any, float]]" = collections.OrderedDict()
_CACHE_STATS = {"l1_hits": 0, "l2_hits": 0, "misses": 0, "writes": 0}


def get_db_path() -> Path:
    env_path = os.getenv("CACHE_DB_PATH")
    if env_path:
        p = Path(env_path)
        if not p.is_absolute():
            p = Path(__file__).resolve().parent.parent / p
        return p
    return DEFAULT_DB_PATH


def init_cache_db() -> Path:
    global _INITIALIZED_PATH
    db_path = get_db_path()
    if _INITIALIZED_PATH == db_path and db_path.exists():
        return db_path

    with _INIT_LOCK:
        if _INITIALIZED_PATH == db_path and db_path.exists():
            return db_path
        db_path.parent.mkdir(parents=True, exist_ok=True)
        with sqlite3.connect(str(db_path), timeout=15.0) as conn:
            conn.execute("PRAGMA journal_mode=WAL;")
            conn.execute("PRAGMA synchronous=NORMAL;")
            conn.execute("PRAGMA busy_timeout=15000;")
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
        _INITIALIZED_PATH = db_path
    return db_path


def get_cached(namespace: str, ticker: str, allow_stale: bool = False) -> Optional[Any]:
    cache_key = f"{namespace}:{ticker.upper()}"
    now = time.time()

    # 1. L1 RAM check
    if not allow_stale:
        with _L1_LOCK:
            entry = _L1_CACHE.get(cache_key)
            if entry is not None:
                val, exp = entry
                if exp >= now:
                    _L1_CACHE.move_to_end(cache_key)
                    _CACHE_STATS["l1_hits"] += 1
                    return copy.deepcopy(val)
                _L1_CACHE.pop(cache_key, None)

    # 2. L2 SQLite WAL check
    db_path = init_cache_db()
    with sqlite3.connect(str(db_path), timeout=15.0) as conn:
        row = conn.execute(
            "SELECT payload_json, expires_at FROM kv_cache WHERE cache_key = ?",
            (cache_key,),
        ).fetchone()

    if not row:
        with _L1_LOCK:
            _CACHE_STATS["misses"] += 1
        return None

    payload_json, expires_at = row
    if not allow_stale and expires_at < now:
        with _L1_LOCK:
            _CACHE_STATS["misses"] += 1
        return None

    try:
        parsed = json.loads(payload_json)
    except json.JSONDecodeError:
        return None

    with _L1_LOCK:
        _CACHE_STATS["l2_hits"] += 1
        if expires_at >= now:
            _L1_CACHE[cache_key] = (copy.deepcopy(parsed), expires_at)
            _L1_CACHE.move_to_end(cache_key)
            while len(_L1_CACHE) > _L1_MAX_ITEMS:
                _L1_CACHE.popitem(last=False)

    return parsed


def set_cached(namespace: str, ticker: str, payload: Any, ttl_seconds: int = 3600) -> None:
    db_path = init_cache_db()
    cache_key = f"{namespace}:{ticker.upper()}"
    now = time.time()
    expires_at = now + ttl_seconds
    serialized = json.dumps(payload, default=str)

    with _L1_LOCK:
        _CACHE_STATS["writes"] += 1
        _L1_CACHE[cache_key] = (copy.deepcopy(payload), expires_at)
        _L1_CACHE.move_to_end(cache_key)
        while len(_L1_CACHE) > _L1_MAX_ITEMS:
            _L1_CACHE.popitem(last=False)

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


def get_cache_stats() -> Dict[str, Any]:
    with _L1_LOCK:
        total_reads = _CACHE_STATS["l1_hits"] + _CACHE_STATS["l2_hits"] + _CACHE_STATS["misses"]
        hit_ratio = (
            ((_CACHE_STATS["l1_hits"] + _CACHE_STATS["l2_hits"]) / total_reads) * 100.0
            if total_reads
            else 0.0
        )
        return {
            **_CACHE_STATS,
            "l1_items": len(_L1_CACHE),
            "hit_ratio_pct": round(hit_ratio, 2),
        }
