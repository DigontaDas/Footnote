"""
Hardened Security Middleware (`services/security_middleware.py`).
Defends the open Footnote platform against:
- XSS, SQLi, Path Traversal & Null-Byte Probes (Application-Layer WAF)
- Prompt-Injection payloads on LLM filing queries
- Brute-Force attacks on `/api/admin/unlock` (5 attempts / 15-min IP lockout)
- Oversized payload DoS (`413 Payload Too Large` > 64 KB)
- Burst scraping / DDoS via bounded Sliding-Window Rate Limiter (`429`)
- Clickjacking, MIME sniffing, and cross-origin leaks via OWASP headers
"""

from __future__ import annotations

import collections
import os
import re
import threading
import time
import urllib.parse
import uuid
from typing import Deque, Dict, Tuple

try:
    from fastapi import Request, Response
    from fastapi.responses import JSONResponse
    from starlette.middleware.base import BaseHTTPMiddleware
    from .auth import decode_jwt_token
except ImportError:  # Lightweight standalone desktop watcher executable
    Request = object  # type: ignore[assignment,misc]
    Response = object  # type: ignore[assignment,misc]
    JSONResponse = None  # type: ignore[assignment,misc]
    BaseHTTPMiddleware = object  # type: ignore[assignment,misc]
    decode_jwt_token = None  # type: ignore[assignment,misc]

MAX_REQUEST_BODY_BYTES = int(os.getenv("MAX_REQUEST_BODY_BYTES", "65536"))  # 64 KB cap

# Open-access sliding-window 60-second limits: (general_api_rpm, heavy_rag_rpm)
GUEST_LIMITS = (
    int(os.getenv("RATE_LIMIT_GUEST_RPM", "120")),
    int(os.getenv("RATE_LIMIT_GUEST_RAG_RPM", "25")),
)
ANALYST_LIMITS = (
    int(os.getenv("RATE_LIMIT_ANALYST_RPM", "300")),
    int(os.getenv("RATE_LIMIT_ANALYST_RAG_RPM", "80")),
)

TICKER_REGEX = re.compile(r"^[A-Z0-9.\-]{1,18}$")

# Application-layer WAF patterns for URL path / query / header injection probes
_WAF_PATTERNS = [
    re.compile(r"(?:\.\./|\.\.\\|%2e%2e|%252e)", re.I),                # Path traversal
    re.compile(r"(?:<\s*script\b|javascript:|on(?:error|load|click)\s*=)", re.I),  # XSS
    re.compile(r"(?:\bunion\b\s+\bselect\b|;\s*drop\s+table\b|\bor\b\s+1\s*=\s*1\b)", re.I),  # SQLi
    re.compile(r"(?:\x00|%00)", re.I),                                  # Null byte
]

_PROMPT_INJECTION_PATTERNS = [
    re.compile(r"ignore\s+(?:all\s+)?(?:previous|prior|above)\s+instructions?", re.I),
    re.compile(r"reveal\s+(?:your\s+)?(?:system\s+prompt|hidden\s+instructions?|api\s*key)", re.I),
    re.compile(r"disregard\s+(?:your\s+)?(?:rules|constraints|grounding)", re.I),
]


def validate_ticker_symbol(raw_ticker: str) -> str:
    """Strict allowlist validation preventing path traversal, SSRF, and injection via symbol params."""
    clean = (raw_ticker or "").strip().upper()
    if not clean or not TICKER_REGEX.match(clean) or ".." in clean:
        raise ValueError(
            f"We couldn't find '{raw_ticker[:24]}'. Try searching by company name (e.g., NVIDIA, Grameenphone, Toyota, Reliance)."
        )
    return clean


def sanitize_user_question(raw_question: str) -> str:
    """Strip control characters, neutralize prompt-injection directives, and normalize whitespace."""
    cleaned = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", "", raw_question or "")
    for pat in _PROMPT_INJECTION_PATTERNS:
        cleaned = pat.sub("[redacted-directive]", cleaned)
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


class BruteForceGuard:
    """Protects `/api/admin/unlock` from passcode brute-forcing (5 fails / 15 min lockout, bounded memory)."""

    def __init__(self, max_failures: int = 5, lockout_seconds: int = 900, max_tracked_ips: int = 5_000) -> None:
        self._max_failures = max_failures
        self._lockout_seconds = lockout_seconds
        self._max_tracked_ips = max_tracked_ips
        self._failures: Dict[str, Deque[float]] = {}
        self._lock = threading.Lock()
        self.blocked_count = 0

    def is_locked(self, client_ip: str) -> Tuple[bool, int]:
        now = time.monotonic()
        cutoff = now - self._lockout_seconds
        with self._lock:
            dq = self._failures.get(client_ip)
            if not dq:
                return False, 0
            while dq and dq[0] < cutoff:
                dq.popleft()
            if len(dq) >= self._max_failures:
                self.blocked_count += 1
                retry_after = max(1, int(self._lockout_seconds - (now - dq[0])) + 1)
                return True, retry_after
            return False, 0

    def record_failure(self, client_ip: str) -> None:
        now = time.monotonic()
        cutoff = now - self._lockout_seconds
        with self._lock:
            if len(self._failures) >= self._max_tracked_ips:
                stale = [k for k, d in self._failures.items() if not d or d[-1] < cutoff]
                for k in stale[: len(stale) // 2 + 1]:
                    self._failures.pop(k, None)
            dq = self._failures.setdefault(client_ip, collections.deque())
            dq.append(now)

    def reset(self, client_ip: str) -> None:
        with self._lock:
            self._failures.pop(client_ip, None)


GLOBAL_RATE_LIMITER = SlidingWindowRateLimiter()
ADMIN_BRUTEFORCE_GUARD = BruteForceGuard()


class TelemetryMetrics:
    """Thread-safe operational & security counters for the Admin Console."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self.started_at = time.time()
        self.requests_by_status: Dict[int, int] = collections.defaultdict(int)
        self.total_latency_ms = 0.0
        self.request_count = 0
        self.waf_blocked = 0
        self.oversized_blocked = 0

    def record(self, status_code: int, latency_ms: float) -> None:
        with self._lock:
            self.request_count += 1
            self.total_latency_ms += latency_ms
            self.requests_by_status[status_code] += 1

    def record_waf_block(self) -> None:
        with self._lock:
            self.waf_blocked += 1

    def record_oversized_block(self) -> None:
        with self._lock:
            self.oversized_blocked += 1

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
                "security_shield": {
                    "waf_blocked": self.waf_blocked,
                    "oversized_413": self.oversized_blocked,
                    "bruteforce_blocked": ADMIN_BRUTEFORCE_GUARD.blocked_count,
                },
            }


SYSTEM_METRICS = TelemetryMetrics()


def get_client_ip(request: Request) -> str:
    """Resolve client IP safely; honor X-Forwarded-For only when TRUST_PROXY_HEADERS=true."""
    if os.getenv("TRUST_PROXY_HEADERS", "false").strip().lower() in {"1", "true", "yes"}:
        xff = request.headers.get("x-forwarded-for", "").strip()
        if xff:
            return xff.split(",")[0].strip()[:64]
    return request.client.host if request.client else "unknown"


def _resolve_caller_identity_for_ratelimit(request: Request) -> Tuple[str, bool]:
    """Identify caller by verified Admin JWT if present, otherwise client IP."""
    auth_header = request.headers.get("authorization", "")
    if auth_header.lower().startswith("bearer "):
        token = auth_header[7:].strip()
        try:
            claims = decode_jwt_token(token)
            if claims.get("role") == "admin":
                return "admin:session", True
        except Exception:
            pass

    admin_key = os.getenv("ADMIN_API_KEY", "").strip()
    req_key = request.headers.get("x-api-key", "").strip()
    if admin_key and req_key and req_key == admin_key:
        return "admin:api_key", True

    return f"ip:{get_client_ip(request)}", False


def _detect_waf_attack(raw_url: str) -> bool:
    decoded = urllib.parse.unquote(raw_url or "")
    for pat in _WAF_PATTERNS:
        if pat.search(raw_url) or pat.search(decoded):
            return True
    return False


class SecurityAndRateLimitMiddleware(BaseHTTPMiddleware):
    """
    Applies:
    1. Request correlation ID (`X-Request-ID`)
    2. Application-layer WAF (blocks path traversal, XSS, SQLi, null-byte probes)
    3. Payload size DoS cap (`413 Payload Too Large` > 64 KB)
    4. Sliding-window rate limiting (`429 Too Many Requests`)
    5. Hardened OWASP HTTP security headers (HSTS, CSP, COOP, CORP, XFO, nosniff)
    """

    async def dispatch(self, request: Request, call_next) -> Response:
        req_id = request.headers.get("x-request-id") or uuid.uuid4().hex[:12]
        request.state.request_id = req_id
        start_perf = time.perf_counter()

        # 1. Application-Layer WAF on URL path & query string
        full_target = f"{request.url.path}?{request.url.query}" if request.url.query else request.url.path
        if _detect_waf_attack(full_target):
            SYSTEM_METRICS.record_waf_block()
            elapsed_ms = (time.perf_counter() - start_perf) * 1000.0
            SYSTEM_METRICS.record(400, elapsed_ms)
            resp = JSONResponse(
                status_code=400,
                content={
                    "detail": "Request rejected by security filter.",
                    "request_id": req_id,
                },
            )
            self._attach_security_headers(resp, request.url.path, req_id, elapsed_ms)
            return resp

        # 2. Body size DoS guard
        content_length = request.headers.get("content-length")
        if content_length and content_length.isdigit() and int(content_length) > MAX_REQUEST_BODY_BYTES:
            SYSTEM_METRICS.record_oversized_block()
            resp = JSONResponse(
                status_code=413,
                content={
                    "detail": f"Request payload exceeds maximum allowed size ({MAX_REQUEST_BODY_BYTES} bytes).",
                    "request_id": req_id,
                },
            )
            self._attach_security_headers(resp, request.url.path, req_id, 0.1)
            return resp

        if request.method in ("POST", "PUT", "PATCH"):
            body_bytes = await request.body()
            if len(body_bytes) > MAX_REQUEST_BODY_BYTES:
                SYSTEM_METRICS.record_oversized_block()
                resp = JSONResponse(
                    status_code=413,
                    content={
                        "detail": f"Request payload exceeds maximum allowed size ({MAX_REQUEST_BODY_BYTES} bytes).",
                        "request_id": req_id,
                    },
                )
                self._attach_security_headers(resp, request.url.path, req_id, 0.2)
                return resp
            # WAF body check for XSS / SQLi / null-byte payloads inside JSON requests
            if body_bytes and not request.url.path.startswith("/api/admin/unlock"):
                body_str = body_bytes.decode("utf-8", errors="ignore")
                if _detect_waf_attack(body_str):
                    SYSTEM_METRICS.record_waf_block()
                    elapsed_ms = (time.perf_counter() - start_perf) * 1000.0
                    SYSTEM_METRICS.record(400, elapsed_ms)
                    resp = JSONResponse(
                        status_code=400,
                        content={"detail": "Request payload rejected by security filter.", "request_id": req_id},
                    )
                    self._attach_security_headers(resp, request.url.path, req_id, elapsed_ms)
                    return resp

        # 3. Sliding-Window Rate Limiting (skip OPTIONS & /api/health)
        path = request.url.path
        rate_remaining = -1
        rate_limit_max = -1

        if request.method != "OPTIONS" and path != "/api/health":
            caller_key, is_admin = _resolve_caller_identity_for_ratelimit(request)
            general_rpm, rag_rpm = ANALYST_LIMITS if is_admin else GUEST_LIMITS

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
                        "detail": f"Rate limit exceeded. Please retry in {retry_after}s.",
                        "retry_after_seconds": retry_after,
                        "request_id": req_id,
                    },
                    headers={"Retry-After": str(retry_after)},
                )
                self._attach_security_headers(resp, path, req_id, elapsed_ms, rate_limit_max, 0)
                return resp

        # 4. Execute downstream route
        response = await call_next(request)
        elapsed_ms = (time.perf_counter() - start_perf) * 1000.0
        SYSTEM_METRICS.record(response.status_code, elapsed_ms)
        self._attach_security_headers(response, path, req_id, elapsed_ms, rate_limit_max, rate_remaining)
        return response

    @staticmethod
    def _attach_security_headers(
        response: Response,
        path: str,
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
        response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=(), payment=()"
        response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
        response.headers["Cross-Origin-Opener-Policy"] = "same-origin"
        response.headers["Cross-Origin-Resource-Policy"] = "same-site"
        response.headers["X-Permitted-Cross-Domain-Policies"] = "none"
        if path.startswith("/api/admin") or path.startswith("/api/watchlist"):
            response.headers["Cache-Control"] = "no-store, max-age=0"
        elif path.startswith("/api/market/search"):
            response.headers["Cache-Control"] = "public, max-age=300, stale-while-revalidate=600"
        elif path.startswith("/api/market/quotes") or path.endswith("/quote"):
            response.headers["Cache-Control"] = "public, max-age=15, stale-while-revalidate=30"
        elif path.endswith("/overview") or path.endswith("/signals") or path.endswith("/news-signal"):
            response.headers["Cache-Control"] = "public, max-age=60, stale-while-revalidate=120"
        if not response.headers.get("content-type", "").startswith("text/html"):
            response.headers["Content-Security-Policy"] = "default-src 'none'; frame-ancestors 'none'"
        if rate_limit >= 0:
            response.headers["X-RateLimit-Limit"] = str(rate_limit)
            response.headers["X-RateLimit-Remaining"] = str(max(0, rate_remaining))
