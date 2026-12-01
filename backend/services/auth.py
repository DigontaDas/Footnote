"""
Authentication & Role-Based Authorization (RBAC) Service (`services/auth.py`).

Design Principles:
- Preserves zero-login public Guest access (`role="guest"`) for core equity research UX.
- Provides full PBKDF2-HMAC-SHA256 user registration/login + stateless HMAC-SHA256 JWT tokens
  and `X-API-Key` support for `analyst` and `admin` roles.
- Enforces strict RBAC (`require_role`) on privileged/expensive operations (such as `force=True`
  vector re-indexing and system telemetry) and unlocks elevated rate-limit tiers.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import sqlite3
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Optional

from fastapi import Depends, Header, HTTPException, Request, status
from pydantic import BaseModel, Field, field_validator

from .cache_store import get_db_path

PBKDF2_ITERATIONS = 260_000
TOKEN_TTL_SECONDS = int(os.getenv("JWT_TTL_SECONDS", "86400"))  # 24h default

ROLE_HIERARCHY = {
    "guest": 0,
    "analyst": 1,
    "admin": 2,
}

_RUNTIME_FALLBACK_SECRET: Optional[str] = None


def _get_jwt_secret() -> bytes:
    """Load JWT_SECRET from env, or persist/generate a local 256-bit secret key."""
    global _RUNTIME_FALLBACK_SECRET
    env_secret = os.getenv("JWT_SECRET", "").strip()
    if len(env_secret) >= 32:
        return env_secret.encode("utf-8")

    if _RUNTIME_FALLBACK_SECRET:
        return _RUNTIME_FALLBACK_SECRET.encode("utf-8")

    secret_file = get_db_path().parent / ".jwt_secret"
    secret_file.parent.mkdir(parents=True, exist_ok=True)
    if secret_file.exists():
        stored = secret_file.read_text(encoding="utf-8").strip()
        if len(stored) >= 32:
            _RUNTIME_FALLBACK_SECRET = stored
            return stored.encode("utf-8")

    generated = secrets.token_hex(32)
    secret_file.write_text(generated, encoding="utf-8")
    _RUNTIME_FALLBACK_SECRET = generated
    return generated.encode("utf-8")


def init_auth_tables() -> None:
    """Initialize SQLite `users` table for analyst & admin accounts."""
    db_path: Path = get_db_path()
    db_path.parent.mkdir(parents=True, exist_ok=True)
    with sqlite3.connect(str(db_path), timeout=15.0) as conn:
        conn.execute("PRAGMA journal_mode=WAL;")
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                email TEXT UNIQUE NOT NULL,
                display_name TEXT NOT NULL,
                password_hash TEXT NOT NULL,
                salt_hex TEXT NOT NULL,
                role TEXT NOT NULL DEFAULT 'analyst',
                created_at REAL NOT NULL
            )
            """
        )
        conn.commit()


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(segment: str) -> bytes:
    padding = "=" * (-len(segment) % 4)
    return base64.urlsafe_b64decode((segment + padding).encode("ascii"))


def hash_password(password: str, salt_hex: Optional[str] = None) -> tuple[str, str]:
    salt = bytes.fromhex(salt_hex) if salt_hex else secrets.token_bytes(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, PBKDF2_ITERATIONS)
    return dk.hex(), salt.hex()


def verify_password(password: str, expected_hash_hex: str, salt_hex: str) -> bool:
    computed_hex, _ = hash_password(password, salt_hex=salt_hex)
    return hmac.compare_digest(computed_hex, expected_hash_hex)


def create_jwt_token(user_id: int, email: str, display_name: str, role: str) -> str:
    header = {"alg": "HS256", "typ": "JWT"}
    now = int(time.time())
    payload = {
        "sub": str(user_id),
        "email": email,
        "name": display_name,
        "role": role,
        "iat": now,
        "exp": now + TOKEN_TTL_SECONDS,
        "jti": secrets.token_hex(8),
    }
    h_b64 = _b64url_encode(json.dumps(header, separators=(",", ":")).encode("utf-8"))
    p_b64 = _b64url_encode(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    signing_input = f"{h_b64}.{p_b64}".encode("ascii")
    sig = hmac.new(_get_jwt_secret(), signing_input, hashlib.sha256).digest()
    return f"{h_b64}.{p_b64}.{_b64url_encode(sig)}"


def decode_jwt_token(token: str) -> dict:
    parts = token.split(".")
    if len(parts) != 3:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Malformed authentication token.")

    h_b64, p_b64, sig_b64 = parts

    # Explicitly validate JWT header to prevent alg=none / algorithm confusion attacks
    try:
        header = json.loads(_b64url_decode(h_b64).decode("utf-8"))
        if header.get("alg") != "HS256" or header.get("typ") != "JWT":
            raise ValueError("Unsupported JWT algorithm")
    except Exception as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token header.") from exc

    signing_input = f"{h_b64}.{p_b64}".encode("ascii")
    expected_sig = hmac.new(_get_jwt_secret(), signing_input, hashlib.sha256).digest()

    try:
        actual_sig = _b64url_decode(sig_b64)
    except Exception as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token signature encoding.") from exc

    if not hmac.compare_digest(actual_sig, expected_sig):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token signature.")

    try:
        payload = json.loads(_b64url_decode(p_b64).decode("utf-8"))
    except Exception as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token payload.") from exc

    if int(payload.get("exp", 0)) < int(time.time()):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication token has expired.")

    return payload


@dataclass
class Principal:
    user_id: Optional[int]
    email: Optional[str]
    display_name: str
    role: str  # 'guest' | 'analyst' | 'admin'
    is_authenticated: bool


class RegisterRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=120)
    display_name: str = Field(..., min_length=2, max_length=60)
    password: str = Field(..., min_length=8, max_length=128)

    @field_validator("email")
    @classmethod
    def validate_email(cls, v: str) -> str:
        clean = v.strip().lower()
        if not re.match(r"^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$", clean):
            raise ValueError("Please provide a valid institutional or personal email address.")
        return clean

    @field_validator("display_name")
    @classmethod
    def validate_name(cls, v: str) -> str:
        clean = re.sub(r"[<>\"']", "", v.strip())
        if len(clean) < 2:
            raise ValueError("Display name must contain at least 2 valid characters.")
        return clean


class LoginRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=120)
    password: str = Field(..., min_length=1, max_length=128)


class AuthTokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int = TOKEN_TTL_SECONDS
    user: dict


def register_user(req: RegisterRequest) -> AuthTokenResponse:
    init_auth_tables()
    pw_hash, salt_hex = hash_password(req.password)
    now = time.time()
    db_path = get_db_path()

    try:
        with sqlite3.connect(str(db_path), timeout=15.0) as conn:
            cursor = conn.execute(
                """
                INSERT INTO users (email, display_name, password_hash, salt_hex, role, created_at)
                VALUES (?, ?, ?, ?, 'analyst', ?)
                """,
                (req.email, req.display_name, pw_hash, salt_hex, now),
            )
            user_id = int(cursor.lastrowid)
            conn.commit()
    except sqlite3.IntegrityError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An analyst account with this email already exists.",
        ) from exc

    token = create_jwt_token(user_id=user_id, email=req.email, display_name=req.display_name, role="analyst")
    return AuthTokenResponse(
        access_token=token,
        user={"id": user_id, "email": req.email, "display_name": req.display_name, "role": "analyst"},
    )


def authenticate_user(req: LoginRequest) -> AuthTokenResponse:
    init_auth_tables()
    clean_email = req.email.strip().lower()
    db_path = get_db_path()

    with sqlite3.connect(str(db_path), timeout=15.0) as conn:
        row = conn.execute(
            "SELECT id, email, display_name, password_hash, salt_hex, role FROM users WHERE email = ?",
            (clean_email,),
        ).fetchone()

    if not row:
        # Constant-work dummy hash check to mitigate user-enumeration timing side-channels
        hash_password(req.password, salt_hex="00" * 16)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    user_id, email, display_name, pw_hash, salt_hex, role = row
    if not verify_password(req.password, pw_hash, salt_hex):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    token = create_jwt_token(user_id=int(user_id), email=email, display_name=display_name, role=role)
    return AuthTokenResponse(
        access_token=token,
        user={"id": int(user_id), "email": email, "display_name": display_name, "role": role},
    )


def get_current_principal(
    request: Request,
    authorization: Optional[str] = Header(default=None),
    x_api_key: Optional[str] = Header(default=None),
) -> Principal:
    """
    Resolve caller identity from Bearer JWT or `X-API-Key`, falling back to `guest`
    when no credentials are supplied (preserving zero-friction public access).
    Invalid credentials explicitly raise 401 so broken tokens are never silently ignored.
    """
    configured_admin_key = os.getenv("ADMIN_API_KEY", "").strip()
    if x_api_key:
        if configured_admin_key and hmac.compare_digest(x_api_key.strip(), configured_admin_key):
            principal = Principal(
                user_id=0,
                email="admin@footnote.internal",
                display_name="System Admin Key",
                role="admin",
                is_authenticated=True,
            )
            request.state.principal = principal
            return principal
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid X-API-Key header.")

    if authorization:
        scheme, _, param = authorization.partition(" ")
        if scheme.lower() != "bearer" or not param.strip():
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Authorization header must use 'Bearer <token>' format.",
            )
        claims = decode_jwt_token(param.strip())
        principal = Principal(
            user_id=int(claims["sub"]) if str(claims.get("sub", "")).isdigit() else None,
            email=claims.get("email"),
            display_name=claims.get("name", "Analyst"),
            role=claims.get("role", "analyst"),
            is_authenticated=True,
        )
        request.state.principal = principal
        return principal

    guest = Principal(
        user_id=None,
        email=None,
        display_name="Public Guest",
        role="guest",
        is_authenticated=False,
    )
    request.state.principal = guest
    return guest


def require_role(minimum_role: str):
    """FastAPI dependency enforcing RBAC minimum role ('analyst' or 'admin')."""
    min_rank = ROLE_HIERARCHY.get(minimum_role, 1)

    def _checker(principal: Principal = Depends(get_current_principal)) -> Principal:
        if not principal.is_authenticated:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail=f"Authentication required ({minimum_role} role or higher).",
            )
        caller_rank = ROLE_HIERARCHY.get(principal.role, 0)
        if caller_rank < min_rank:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Insufficient permissions: requires '{minimum_role}' role.",
            )
        return principal

    return _checker
