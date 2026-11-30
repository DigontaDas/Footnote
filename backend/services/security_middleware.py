"""
OWASP Security Headers, Body-Size DoS Guard, Tiered Sliding-Window Rate Limiter,
and Request Telemetry Middleware (`services/security_middleware.py`).
"""

from __future__ import annotations

import collections
import os
import re
import threading
import time
import uuid
from typing import Deque, Dict, Tuple

from fastapi import Request, Response
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware

from .auth import decode_jwt_token

MAX_REQUEST_BODY_BYTES = int(os.getenv("MAX_REQUEST_BODY_BYTES", "65536"))  # 64 KB cap

# Sliding-window 60-second limits per tier: (general_api_rpm, heavy_rag_rpm)
GUEST_LIMITS = (
    int(os.getenv("RATE_LIMIT_GUEST_RPM", "90")),
    int(os.getenv("RATE_LIMIT_GUEST_RAG_RPM", "20")),
)
ANALYST_LIMITS = (
    int(os.getenv("RATE_LIMIT_ANALYST_RPM", "240")),
    int(os.getenv("RATE_LIMIT_ANALYST_RAG_RPM", "60")),
)

TICKER_REGEX = re.compile(r"^[A-Z0-9.\-]{1,10}$")


def validate_ticker_symbol(raw_ticker: str) -> str:
    """Strict allowlist validation preventing path traversal, SSRF, and injection via ticker params."""
    clean = (raw_ticker or "").strip().upper()
    if not clean or not TICKER_REGEX.match(clean) or ".." in clean:
        raise ValueError(
            f"Invalid ticker symbol '{raw_ticker[:24]}'. Must be 1–10 alphanumeric US exchange characters."
        )
    return clean


def sanitize_user_question(raw_question: str) -> str:
    """Strip control characters and normalize whitespace before RAG/LLM processing."""
    # Remove ASCII control characters except newline/tab
    cleaned = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", "", raw_question)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return cleaned


class SlidingWindowRateLimiter:
    """Thread-safe bounded sliding-window rate limiter with automatic stale-bucket eviction."""

    def __init__(self, window_seconds: int = 60, max_tracked_keys: int = 10_000) -> None:
        self._window = window_seconds
        self._max_keys = max_tracked_keys
        self._buckets: Dict[str, Deque[float]] = {}
        self._lock = threading.Lock()
        self.total_requests = 0
        self.blocked_requests = 0

    def check_and_record(self, bucket_key: str, limit: int) -> Tuple[bool, int, int]:
        """Returns `(allowed, remaining, retry_after_seconds)`."""
        now = time.monotonic()
        cutoff = now - self._window

        with self._lock:
            self.total_requests += 1
            if len(self._buckets) > self._max_keys:
                # Evict expired buckets to bound memory usage under spoofed-IP floods
                stale_keys = [k for k, dq in self._buckets.items() if not dq or dq[-1] < cutoff]
                for k in stale_keys[: len(stale_keys) // 2 + 1]:
                    self._buckets.pop(k, None)

            dq = self._buckets.get(bucket_key)
            if dq is None:
                dq = collections.deque()
                self._buckets[bucket_key] = dq

            while dq and dq[0] < cutoff:
                dq.popleft()

            if len(dq) >= limit:
                self.blocked_requests += 1
                retry_after = max(1, int(self._window - (now - dq[0])) + 1)
                return False, 0, retry_after

            dq.append(now)
            remaining = max(0, limit - len(dq))
            return True, remaining, 0


GLOBAL_RATE_LIMITER = SlidingWindowRateLimiter()


class TelemetryMetrics:
    """Thread-safe operational counters for `/api/system/metrics`."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self.started_at = time.time()
        self.requests_by_status: Dict[int, int] = collections.defaultdict(int)
        self.total_latency_ms = 0.0
        self.request_count = 0

    def record(self, status_code: int, latency_ms: float) -> None:
        with self._lock:
            self.request_count += 1
            self.total_latency_ms += latency_ms
            self.requests_by_status[status_code] += 1

    def snapshot(self) -> dict:
        with self._lock:
            avg_ms = (self.total_latency_ms / self.request_count) if self.request_count else 0.0
            return {
                "uptime_seconds": round(time.time() - self.started_at, 1),
                "total_requests": self.request_count,
                "avg_latency_ms": round(avg_ms, 2),
                "status_breakdown": dict(self.requests_by_status),
                "rate_limiter": {
                    "evaluated": GLOBAL_RATE_LIMITER.total_requests,
                    "throttled_429": GLOBAL_RATE_LIMITER.blocked_requests,
                },
            }


SYSTEM_METRICS = TelemetryMetrics()


def _resolve_caller_identity_for_ratelimit(request: Request) -> Tuple[str, bool]:
    """Identify caller by verified JWT `sub` if authenticated, otherwise client IP."""
    auth_header = request.headers.get("authorization", "")
    if auth_header.lower().startswith("bearer "):
        token = auth_header[7:].strip()
        try:
            claims = decode_jwt_token(token)
            sub = claims.get("sub")
            if sub:
                return f"user:{sub}", True
        except Exception:
            pass

    admin_key = os.getenv("ADMIN_API_KEY", "").strip()
    req_key = request.headers.get("x-api-key", "").strip()
    if admin_key and req_key and req_key == admin_key:
        return "admin:api_key", True

    client_host = request.client.host if request.client else "unknown"
    return f"ip:{client_host}", False


class SecurityAndRateLimitMiddleware(BaseHTTPMiddleware):
    """
    Applies:
    1. Request correlation ID (`X-Request-ID`)
    2. Payload size cap (`413 Payload Too Large` > 64 KB)
    3. Tiered sliding-window rate limiting (`429 Too Many Requests`)
    4. OWASP HTTP security headers & latency telemetry
    """

    async def dispatch(self, request: Request, call_next) -> Response:
        req_id = request.headers.get("x-request-id") or uuid.uuid4().hex[:12]
        request.state.request_id = req_id
        start_perf = time.perf_counter()

        # 1. Body size DoS guard via Content-Length header & stream check
        content_length = request.headers.get("content-length")
        if content_length and content_length.isdigit() and int(content_length) > MAX_REQUEST_BODY_BYTES:
            resp = JSONResponse(
                status_code=413,
                content={
                    "detail": f"Request payload exceeds maximum allowed size ({MAX_REQUEST_BODY_BYTES} bytes).",
                    "request_id": req_id,
                },
            )
            self._attach_security_headers(resp, req_id, 0.1)
            return resp

        if request.method in ("POST", "PUT", "PATCH"):
            body_bytes = await request.body()
            if len(body_bytes) > MAX_REQUEST_BODY_BYTES:
                resp = JSONResponse(
                    status_code=413,
                    content={
                        "detail": f"Request payload exceeds maximum allowed size ({MAX_REQUEST_BODY_BYTES} bytes).",
                        "request_id": req_id,
                    },
                )
                self._attach_security_headers(resp, req_id, 0.2)
                return resp

        # 2. Tiered Sliding-Window Rate Limiting (skip OPTIONS preflight & /api/health)
        path = request.url.path
        rate_remaining = -1
        rate_limit_max = -1

        if request.method != "OPTIONS" and path != "/api/health":
            caller_key, is_authed = _resolve_caller_identity_for_ratelimit(request)
            general_rpm, rag_rpm = ANALYST_LIMITS if is_authed else GUEST_LIMITS

            is_heavy_endpoint = (
                path.endswith("/ask")
                or path.endswith("/ingest")
                or path == "/api/compare"
            )
            bucket_scope = "rag" if is_heavy_endpoint else "gen"
            rate_limit_max = rag_rpm if is_heavy_endpoint else general_rpm

            allowed, rate_remaining, retry_after = GLOBAL_RATE_LIMITER.check_and_record(
                f"{bucket_scope}:{caller_key}",
                limit=rate_limit_max,
            )
            if not allowed:
                elapsed_ms = (time.perf_counter() - start_perf) * 1000.0
                SYSTEM_METRICS.record(429, elapsed_ms)
                resp = JSONResponse(
                    status_code=429,
                    content={
                        "detail": (
                            "Rate limit exceeded. Sign in with a Footnote Analyst account for higher "
                            f"throughput, or retry in {retry_after}s."
                        ),
                        "retry_after_seconds": retry_after,
                        "request_id": req_id,
                    },
                    headers={"Retry-After": str(retry_after)},
                )
                self._attach_security_headers(resp, req_id, elapsed_ms, rate_limit_max, 0)
                return resp

        # 3. Execute downstream route
        response = await call_next(request)
        elapsed_ms = (time.perf_counter() - start_perf) * 1000.0
        SYSTEM_METRICS.record(response.status_code, elapsed_ms)
        self._attach_security_headers(response, req_id, elapsed_ms, rate_limit_max, rate_remaining)
        return response

    @staticmethod
    def _attach_security_headers(
        response: Response,
        req_id: str,
        elapsed_ms: float,
        rate_limit: int = -1,
        rate_remaining: int = -1,
    ) -> None:
        response.headers["X-Request-ID"] = req_id
        response.headers["X-Process-Time-Ms"] = f"{elapsed_ms:.2f}"
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
        # Apply strict API CSP on non-Swagger routes so `/docs` UI still renders cleanly
        if not response.headers.get("content-type", "").startswith("text/html"):
            response.headers["Content-Security-Policy"] = "default-src 'none'; frame-ancestors 'none'"
        if rate_limit >= 0:
            response.headers["X-RateLimit-Limit"] = str(rate_limit)
            response.headers["X-RateLimit-Remaining"] = str(max(0, rate_remaining))
