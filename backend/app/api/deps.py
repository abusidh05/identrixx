"""Shared API dependencies: database session, admin authentication, demo guard."""

from __future__ import annotations

from fastapi import Depends, Header, HTTPException, status

from app.core.config import get_settings
from app.core.database import get_db  # noqa: F401  (re-exported for routers)
from app.core.security import TokenError, verify_admin_token


def require_admin(authorization: str | None = Header(default=None)) -> str:
    """Validate the dashboard's ``Authorization: Bearer <session>`` header."""
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Sign in required.", headers={"WWW-Authenticate": "Bearer"})
    try:
        claims = verify_admin_token(authorization.split(" ", 1)[1].strip())
    except TokenError as exc:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, exc.message, headers={"WWW-Authenticate": "Bearer"}) from exc
    return str(claims["sub"])


def require_demo_mode(_: str = Depends(require_admin)) -> None:
    if not get_settings().demo_mode:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "This endpoint is only available when DEMO_MODE=true.")
