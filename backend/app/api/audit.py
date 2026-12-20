"""Module 5 endpoints – tamper-evident audit log."""

from __future__ import annotations

from dataclasses import asdict

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.api.deps import get_db, require_admin
from app.models import AuditLog
from app.schemas.models import AuditOut, AuditPage
from app.services import audit_service

router = APIRouter(prefix="/audit", tags=["Audit log"])


@router.get("", response_model=AuditPage)
def list_audit(
    search: str | None = Query(default=None, max_length=100),
    event_type: str | None = Query(default=None, max_length=48),
    decision: str | None = Query(default=None, pattern="^(ALLOW|RESTRICT|ESCALATE|BLOCK)$"),
    agent_code: str | None = Query(default=None, max_length=32),
    limit: int = Query(default=50, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    _: str = Depends(require_admin),
):
    stmt = select(AuditLog)
    if event_type:
        stmt = stmt.where(AuditLog.event_type == event_type)
    if decision:
        stmt = stmt.where(AuditLog.decision == decision)
    if agent_code:
        stmt = stmt.where(AuditLog.agent_code == agent_code)
    if search:
        like = f"%{search.lower()}%"
        stmt = stmt.where(
            or_(
                func.lower(AuditLog.action).like(like),
                func.lower(AuditLog.actor).like(like),
                func.lower(AuditLog.resource).like(like),
                func.lower(AuditLog.record_hash).like(like),
            )
        )
    total = db.execute(select(func.count()).select_from(stmt.subquery())).scalar_one()
    rows = db.execute(stmt.order_by(AuditLog.sequence.desc()).limit(limit).offset(offset)).scalars()
    return AuditPage(total=total, items=[AuditOut.model_validate(r) for r in rows])


@router.get("/event-types", response_model=list[str])
def event_types(db: Session = Depends(get_db), _: str = Depends(require_admin)):
    return sorted(db.execute(select(AuditLog.event_type).distinct()).scalars())


@router.get("/verify", summary="Recompute every SHA-256 hash and check every link")
def verify(db: Session = Depends(get_db), _: str = Depends(require_admin)) -> dict:
    result = audit_service.verify_chain(db)
    data = asdict(result)
    return data
