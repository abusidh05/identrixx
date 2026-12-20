"""Modules 3 & 4 endpoints – continuous authentication and risk-based access."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.api.deps import get_db, require_admin
from app.core.timeutil import utcnow
from app.models import AccessRequest, Resource
from app.schemas.models import AccessDecisionOut, AccessRequestIn, AccessRequestOut, ReviewIn, RiskEvaluateIn
from app.services import access_service, agent_service, settings_service
from app.services.access_service import Simulation
from app.services.errors import NotFound
from app.services.risk_engine import (
    ACTION_MODIFIER,
    INJECTION_INDICATORS,
    MAX_BEHAVIOR,
    MAX_INJECTION,
    MAX_SENSITIVITY,
    SENSITIVITY_BASE,
    evaluate,
)

router = APIRouter(tags=["Access control"])


@router.post(
    "/access/request",
    response_model=AccessDecisionOut,
    summary="Agent-facing: request access to a resource with a short-lived credential",
)
def request_access(body: AccessRequestIn, db: Session = Depends(get_db)):
    """The single entry point an AI agent calls. It is authenticated by the
    credential in the body, not by an admin session."""
    outcome = access_service.process_access_request(
        db,
        agent_ref=body.agent_id,
        token=body.token,
        resource=body.resource,
        action=body.action,
        prompt=body.prompt,
        simulation=Simulation(**body.simulation.model_dump()) if body.simulation else None,
    )
    return AccessDecisionOut(
        request=AccessRequestOut.model_validate(outcome.request),
        credential_revoked=outcome.credential_revoked,
        alerts_raised=len(outcome.alerts),
    )


@router.get("/access/requests", response_model=dict)
def list_requests(
    decision: str | None = Query(default=None, pattern="^(ALLOW|RESTRICT|ESCALATE|BLOCK)$"),
    authenticated: bool | None = None,
    agent_id: str | None = None,
    pending_only: bool = False,
    search: str | None = Query(default=None, max_length=100),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    _: str = Depends(require_admin),
):
    stmt = select(AccessRequest)
    if decision:
        stmt = stmt.where(AccessRequest.decision == decision)
    if authenticated is not None:
        stmt = stmt.where(AccessRequest.authenticated.is_(authenticated))
    if agent_id:
        stmt = stmt.where(AccessRequest.agent_id == agent_service.get_agent(db, agent_id).id)
    if pending_only:
        stmt = stmt.where(AccessRequest.approval_status == "PENDING")
    if search:
        like = f"%{search.lower()}%"
        stmt = stmt.where(
            or_(
                func.lower(AccessRequest.resource).like(like),
                func.lower(AccessRequest.agent_code).like(like),
                func.lower(AccessRequest.explanation).like(like),
            )
        )
    total = db.execute(select(func.count()).select_from(stmt.subquery())).scalar_one()
    rows = db.execute(stmt.order_by(AccessRequest.created_at.desc()).limit(limit).offset(offset)).scalars()
    return {"total": total, "items": [AccessRequestOut.model_validate(r).model_dump(mode="json") for r in rows]}


@router.get("/access/requests/{request_id}", response_model=AccessRequestOut)
def get_request(request_id: str, db: Session = Depends(get_db), _: str = Depends(require_admin)):
    row = db.get(AccessRequest, request_id)
    if row is None:
        raise NotFound("Access request")
    return row


@router.post("/access/requests/{request_id}/review", response_model=AccessRequestOut)
def review(request_id: str, body: ReviewIn, db: Session = Depends(get_db), admin: str = Depends(require_admin)):
    return access_service.review_escalation(db, request_id, body.approve, body.note, actor=admin)


@router.post("/risk/evaluate", summary="Dry-run the risk engine (no credential, nothing recorded)")
def evaluate_risk(body: RiskEvaluateIn, db: Session = Depends(get_db), _: str = Depends(require_admin)) -> dict:
    agent = agent_service.get_agent(db, body.agent_id)
    resource = db.execute(select(Resource).where(Resource.name == body.resource)).scalar_one_or_none()
    if resource is None:
        raise NotFound("Resource")
    risk_input = access_service.build_risk_input(
        db,
        agent=agent,
        resource=resource,
        action=body.action,
        prompt=body.prompt,
        now=utcnow(),
        simulation=Simulation(request_hour=body.request_hour, extra_recent_requests=body.extra_recent_requests),
    )
    result = evaluate(risk_input, settings_service.thresholds(db))
    return {
        "total": result.total,
        "sensitivity_score": result.sensitivity_score,
        "behavior_score": result.behavior_score,
        "injection_score": result.injection_score,
        "decision": result.decision,
        "explanation": result.explanation,
        "floor_applied": result.floor_applied,
        "factors": result.factors_as_dicts(),
        "inputs": risk_input.__dict__,
    }


@router.get("/risk/model", summary="Describe the risk scoring model and current thresholds")
def risk_model(db: Session = Depends(get_db), _: str = Depends(require_admin)) -> dict:
    t = settings_service.thresholds(db)
    return {
        "max_points": {"sensitivity": MAX_SENSITIVITY, "behavior": MAX_BEHAVIOR, "injection": MAX_INJECTION},
        "sensitivity_base": SENSITIVITY_BASE,
        "action_modifier": ACTION_MODIFIER,
        "behavior_signals": {
            "Outside usual working hours": 8,
            "Unusual request rate (above baseline / ≥2× baseline)": "5 / 9",
            "Cross-department access": 8,
            "First access to this resource": 4,
        },
        "injection_indicators": [{"label": i.label, "points": i.points} for i in INJECTION_INDICATORS],
        "thresholds": t.__dict__,
    }
