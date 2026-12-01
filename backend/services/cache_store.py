"""
Two-Tier Cache Store & Hardened SQLite DBMS Layer (`services/cache_store.py`):
- L1: Thread-safe bounded in-memory TTL LRU cache (`maxsize=320`) for sub-0.2ms hot ticker reads.
- L2: Persistent SQLite WAL store (`cache.db`) with per-connection `busy_timeout=15000`,
  `temp_store=MEMORY`, `cache_size=-8000` (8 MB page cache), composite & expiry indexes,
  automatic lazy expired-row pruning, and passive WAL checkpointing to prevent unbounded growth.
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
_L1_MAX_ITEMS = 320
_L1_CACHE: "collections.OrderedDict[str, Tuple[Any, float]]" = collections.OrderedDict()
_CACHE_STATS = {"l1_hits": 0, "l2_hits": 0, "misses": 0, "writes": 0, "pruned": 0}


def get_db_path() -> Path:
    env_path = os.getenv("CACHE_DB_PATH")
    if env_path:
        p = Path(env_path)
        if not p.is_absolute():
            p = Path(__file__).resolve().parent.parent / p
        return p
    return DEFAULT_DB_PATH


def get_sqlite_conn(db_path: Optional[Path] = None) -> sqlite3.Connection:
    """
    Open a properly tuned SQLite connection with per-connection PRAGMAs.
    SQLite `busy_timeout`, `foreign_keys`, `temp_store`, and `cache_size` are per-connection,
    so applying them here eliminates `database is locked` errors under concurrent FastAPI threads.
    """
    target = db_path or init_cache_db()
    conn = sqlite3.connect(str(target), timeout=15.0)
    conn.execute("PRAGMA busy_timeout=15000;")
    conn.execute("PRAGMA synchronous=NORMAL;")
    conn.execute("PRAGMA temp_store=MEMORY;")
    conn.execute("PRAGMA cache_size=-8000;")
    conn.execute("PRAGMA foreign_keys=ON;")
    return conn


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
            conn.execute("CREATE INDEX IF NOT EXISTS idx_kv_namespace ON kv_cache(namespace);")
            conn.execute("CREATE INDEX IF NOT EXISTS idx_kv_expires ON kv_cache(expires_at);")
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
    with get_sqlite_conn(db_path) as conn:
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

    should_prune = False
    with _L1_LOCK:
        _CACHE_STATS["writes"] += 1
        if _CACHE_STATS["writes"] % 100 == 0:
            should_prune = True
        _L1_CACHE[cache_key] = (copy.deepcopy(payload), expires_at)
        _L1_CACHE.move_to_end(cache_key)
        while len(_L1_CACHE) > _L1_MAX_ITEMS:
            _L1_CACHE.popitem(last=False)

    with get_sqlite_conn(db_path) as conn:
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
        if should_prune:
            # Keep stale entries up to 24h for circuit-breaker SWR, prune older expired rows
            cur = conn.execute("DELETE FROM kv_cache WHERE expires_at < ?", (now - 86_400.0,))
            if cur.rowcount:
                with _L1_LOCK:
                    _CACHE_STATS["pruned"] += cur.rowcount
            conn.execute("PRAGMA wal_checkpoint(PASSIVE);")
        conn.commit()


def get_cache_stats() -> Dict[str, Any]:
    db_path = get_db_path()
    db_size_kb = round(db_path.stat().st_size / 1024.0, 1) if db_path.exists() else 0.0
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
            "db_size_kb": db_size_kb,
        }


def get_cache_namespace_summary() -> list[Dict[str, Any]]:
    db_path = init_cache_db()
    now = time.time()
    with get_sqlite_conn(db_path) as conn:
        rows = conn.execute(
            """
            SELECT namespace,
                   COUNT(*) AS entries,
                   SUM(CASE WHEN expires_at >= ? THEN 1 ELSE 0 END) AS active_entries,
                   SUM(LENGTH(payload_json)) AS total_bytes
            FROM kv_cache
            GROUP BY namespace
            ORDER BY total_bytes DESC
            """,
            (now,),
        ).fetchall()
    return [
        {
            "namespace": r[0],
            "entries": int(r[1] or 0),
            "active_entries": int(r[2] or 0),
            "size_kb": round(float(r[3] or 0) / 1024.0, 1),
        }
        for r in rows
    ]


def clear_cache_entries(scope: str = "l1", target: Optional[str] = None) -> Dict[str, Any]:
    db_path = init_cache_db()
    removed_l2 = 0

    with _L1_LOCK:
        if scope in ("l1", "all"):
            removed_l1 = len(_L1_CACHE)
            _L1_CACHE.clear()
        elif scope == "ticker" and target:
            t_up = target.strip().upper()
            keys = [k for k in _L1_CACHE if k.endswith(f":{t_up}") or f":{t_up}_" in k or k.endswith(f"_{t_up}")]
            for k in keys:
                _L1_CACHE.pop(k, None)
            removed_l1 = len(keys)
        elif scope == "namespace" and target:
            keys = [k for k in _L1_CACHE if k.startswith(f"{target}:")]
            for k in keys:
                _L1_CACHE.pop(k, None)
            removed_l1 = len(keys)
        else:
            removed_l1 = 0

    if scope != "l1":
        with get_sqlite_conn(db_path) as conn:
            if scope == "all":
                cur = conn.execute("DELETE FROM kv_cache")
                removed_l2 = cur.rowcount
            elif scope == "expired":
                cur = conn.execute("DELETE FROM kv_cache WHERE expires_at < ?", (time.time(),))
                removed_l2 = cur.rowcount
            elif scope == "ticker" and target:
                t_up = target.strip().upper()
                cur = conn.execute(
                    "DELETE FROM kv_cache WHERE ticker = ? OR ticker LIKE ? OR ticker LIKE ?",
                    (t_up, f"{t_up}_%", f"%_{t_up}"),
                )
                removed_l2 = cur.rowcount
            elif scope == "namespace" and target:
                cur = conn.execute("DELETE FROM kv_cache WHERE namespace = ?", (target,))
                removed_l2 = cur.rowcount
            conn.commit()

    return {"scope": scope, "target": target, "removed_l1": removed_l1, "removed_l2": removed_l2}
