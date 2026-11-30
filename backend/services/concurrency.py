"""
High-Concurrency Scalability Primitives (`services/concurrency.py`):
- `KeyedSingleFlight`: Eliminates cache stampedes / thundering herds by coalescing concurrent
  in-flight requests for the same resource key into a single upstream execution.
- `OutboundRateGovernor`: Enforces SEC EDGAR Fair-Access (< 8 req/sec) and bounded upstream
  concurrency across all worker threads.
"""

from __future__ import annotations

import threading
import time
from typing import Any, Callable, Dict, Optional


class _InFlightCall:
    def __init__(self) -> None:
        self.event = threading.Event()
        self.result: Any = None
        self.error: Optional[BaseException] = None
        self.waiters = 0


class KeyedSingleFlight:
    """Coalesces concurrent calls sharing `key` so upstream I/O runs only once."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._calls: Dict[str, _InFlightCall] = {}
        self.leader_executions = 0
        self.coalesced_followers = 0

    def run(self, key: str, fn: Callable[[], Any]) -> Any:
        with self._lock:
            existing = self._calls.get(key)
            if existing is not None:
                existing.waiters += 1
                self.coalesced_followers += 1
                is_leader = False
                call = existing
            else:
                call = _InFlightCall()
                self._calls[key] = call
                self.leader_executions += 1
                is_leader = True

        if not is_leader:
            call.event.wait(timeout=90.0)
            if call.error is not None:
                raise call.error
            return call.result

        try:
            call.result = fn()
            return call.result
        except BaseException as exc:
            call.error = exc
            raise
        finally:
            with self._lock:
                self._calls.pop(key, None)
            call.event.set()

    def stats(self) -> Dict[str, int]:
        with self._lock:
            return {
                "active_inflight_keys": len(self._calls),
                "leader_executions": self.leader_executions,
                "coalesced_followers": self.coalesced_followers,
            }


class OutboundRateGovernor:
    """
    Thread-safe outbound rate limiter + concurrency semaphore ensuring SEC EDGAR
    never receives more than `max_rps` requests per second regardless of user traffic spikes.
    """

    def __init__(self, max_rps: float = 7.5, max_concurrent: int = 6) -> None:
        self._min_interval = 1.0 / max_rps
        self._semaphore = threading.BoundedSemaphore(max_concurrent)
        self._rate_lock = threading.Lock()
        self._last_ts = 0.0

    def __enter__(self) -> "OutboundRateGovernor":
        self._semaphore.acquire()
        with self._rate_lock:
            now = time.monotonic()
            elapsed = now - self._last_ts
            if elapsed < self._min_interval:
                time.sleep(self._min_interval - elapsed)
            self._last_ts = time.monotonic()
        return self

    def __exit__(self, exc_type, exc_val, exc_tb) -> None:
        self._semaphore.release()


SINGLEFLIGHT = KeyedSingleFlight()
UPSTREAM_GOVERNOR = OutboundRateGovernor(max_rps=7.5, max_concurrent=6)
