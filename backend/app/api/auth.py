"""Administrator sign-in for the dashboard (control plane)."""

from __future__ import annotations

import threading
import time

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.api.deps import get_db, require_admin
from app.core.config import get_settings
from app.core.security import constant_time_equals, issue_admin_token
from app.core.timeutil import iso, utcnow
from app.schemas.models import LoginRequest, LoginResponse
from app.services import audit_service

router = APIRouter(prefix="/auth", tags=["Admin authentication"])

# Simple in-memory brute-force protection: 5 failures per client lock it for 5 minutes.
_MAX_FAILURES = 5
_LOCK_SECONDS = 300
_failures: dict[str, list[float]] = {}
_lock = threading.Lock()


def _client_key(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def _is_locked(key: str) -> bool:
    now = time.monotonic()
    with _lock:
        recent = [t for t in _failures.get(key, []) if now - t < _LOCK_SECONDS]
        _failures[key] = recent
        return len(recent) >= _MAX_FAILURES


def _record_failure(key: str) -> None:
    with _lock:
        _failures.setdefault(key, []).append(time.monotonic())


@router.post("/login", response_model=LoginResponse, summary="Sign in as the dashboard administrator")
def login(body: LoginRequest, request: Request, db: Session = Depends(get_db)) -> LoginResponse:
    settings = get_settings()
    key = _client_key(request)
    if _is_locked(key):
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Too many failed sign-in attempts. Try again in 5 minutes.")

    valid = constant_time_equals(body.username, settings.admin_username) & constant_time_equals(
        body.password, settings.admin_password
    )
    if not valid:
        _record_failure(key)
        audit_service.append(
            db,
            event_type="ADMIN_LOGIN_FAILED",
            actor=f"client:{key}",
            action="Failed administrator sign-in",
            details={"username": body.username[:64]},
        )
        db.commit()
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid username or password.")

    token, expires_at = issue_admin_token(settings.admin_username, utcnow())
    audit_service.append(db, event_type="ADMIN_LOGIN", actor=f"admin:{settings.admin_username}", action="Administrator signed in")
    db.commit()
    return LoginResponse(access_token=token, expires_at=iso(expires_at) or "", username=settings.admin_username)


@router.get("/me", summary="Return the signed-in administrator")
def me(username: str = Depends(require_admin)) -> dict:
    settings = get_settings()
    return {"username": username, "demo_mode": settings.demo_mode, "environment": settings.environment}
