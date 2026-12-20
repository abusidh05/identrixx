"""Cryptographic helpers: hashing, key derivation and signed tokens.

Two kinds of signed token exist:

* **Agent credentials** – short-lived JWTs (HS256) bound to one agent, one task
  and an explicit list of scopes. Only the SHA-256 hash of each token is stored.
* **Admin sessions** – JWTs for the dashboard administrator.

Each kind is signed with its own key, derived from ``IDENTRIX_SECRET_KEY`` with
HMAC-SHA256, so an admin session can never be replayed as an agent credential
(and vice versa).
"""

from __future__ import annotations

import hashlib
import hmac
import secrets
from datetime import datetime, timedelta
from typing import Any

import jwt

from app.core.config import get_settings

ISSUER = "identrix"
AGENT_AUDIENCE = "identrix-resources"
ADMIN_AUDIENCE = "identrix-control-plane"
ALGORITHM = "HS256"


class TokenError(Exception):
    """Raised when a token is malformed, forged or of the wrong type."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


def sha256_hex(data: str | bytes) -> str:
    if isinstance(data, str):
        data = data.encode("utf-8")
    return hashlib.sha256(data).hexdigest()


def _derive_key(purpose: str) -> bytes:
    master = get_settings().identrix_secret_key.encode("utf-8")
    return hmac.new(master, purpose.encode("utf-8"), hashlib.sha256).digest()


def constant_time_equals(a: str, b: str) -> bool:
    return hmac.compare_digest(a.encode("utf-8"), b.encode("utf-8"))


def new_jti() -> str:
    """Unique credential identifier (128 bits of randomness)."""
    return secrets.token_hex(16)


# ---------------------------------------------------------------------------
# Agent credentials
# ---------------------------------------------------------------------------


def issue_agent_token(
    *,
    jti: str,
    agent_id: str,
    agent_code: str,
    task_id: str,
    scopes: list[str],
    issued_at: datetime,
    expires_at: datetime,
) -> str:
    claims = {
        "iss": ISSUER,
        "aud": AGENT_AUDIENCE,
        "typ": "agent_credential",
        "sub": agent_id,
        "agent_code": agent_code,
        "task_id": task_id,
        "scopes": scopes,
        "jti": jti,
        "iat": int(issued_at.timestamp()),
        "nbf": int(issued_at.timestamp()),
        "exp": int(expires_at.timestamp()),
    }
    return jwt.encode(claims, _derive_key("agent-credential"), algorithm=ALGORITHM)


def verify_agent_token_signature(token: str) -> dict[str, Any]:
    """Verify signature, issuer, audience and type.

    Expiry and not-before are deliberately *not* checked here: the continuous
    authentication service checks them against its own clock so that every
    failure gets a precise, auditable reason.
    """
    if not token or len(token) > 4096:
        raise TokenError("malformed", "Credential is missing or too long.")
    try:
        claims = jwt.decode(
            token,
            _derive_key("agent-credential"),
            algorithms=[ALGORITHM],
            audience=AGENT_AUDIENCE,
            issuer=ISSUER,
            options={
                "verify_exp": False,
                "verify_nbf": False,
                "verify_iat": False,
                "require": ["sub", "jti", "exp", "iat", "task_id", "scopes"],
            },
        )
    except jwt.InvalidSignatureError as exc:
        raise TokenError("bad_signature", "Credential signature is invalid (forged or altered).") from exc
    except jwt.InvalidAudienceError as exc:
        raise TokenError("wrong_audience", "Credential was not issued for IDENTRIX resources.") from exc
    except jwt.InvalidIssuerError as exc:
        raise TokenError("wrong_issuer", "Credential was not issued by IDENTRIX.") from exc
    except jwt.PyJWTError as exc:
        raise TokenError("malformed", f"Credential could not be parsed: {exc}") from exc

    if claims.get("typ") != "agent_credential":
        raise TokenError("wrong_type", "Token is not an agent credential.")
    if not isinstance(claims.get("scopes"), list):
        raise TokenError("malformed", "Credential scopes claim is invalid.")
    return claims


# ---------------------------------------------------------------------------
# Admin sessions
# ---------------------------------------------------------------------------


def issue_admin_token(username: str, now: datetime) -> tuple[str, datetime]:
    expires_at = now + timedelta(minutes=get_settings().admin_session_minutes)
    claims = {
        "iss": ISSUER,
        "aud": ADMIN_AUDIENCE,
        "typ": "admin_session",
        "sub": username,
        "iat": int(now.timestamp()),
        "exp": int(expires_at.timestamp()),
        "jti": new_jti(),
    }
    return jwt.encode(claims, _derive_key("admin-session"), algorithm=ALGORITHM), expires_at


def verify_admin_token(token: str) -> dict[str, Any]:
    try:
        claims = jwt.decode(
            token,
            _derive_key("admin-session"),
            algorithms=[ALGORITHM],
            audience=ADMIN_AUDIENCE,
            issuer=ISSUER,
            options={"require": ["sub", "exp", "iat"]},
        )
    except jwt.ExpiredSignatureError as exc:
        raise TokenError("expired", "Session expired. Please sign in again.") from exc
    except jwt.PyJWTError as exc:
        raise TokenError("invalid", "Invalid session token.") from exc
    if claims.get("typ") != "admin_session":
        raise TokenError("wrong_type", "Token is not an admin session.")
    return claims
