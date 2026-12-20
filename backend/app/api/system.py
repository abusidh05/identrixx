"""Overview, alerts, settings and demo-mode endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.api.deps import get_db, require_admin, require_demo_mode
from app.core.config import get_settings
from app.models import AuditLog
from app.schemas.models import AccessRequestOut, AlertOut, SettingsOut, SettingsUpdate
from app.services import alert_service, audit_service, scenarios, seed, settings_service, stats_service
from app.services.errors import ServiceError

router = APIRouter()


@router.get("/health", tags=["System"])
def health(db: Session = Depends(get_db)) -> dict:
    db.execute(text("SELECT 1"))
    settings = get_settings()
    return {"status": "ok", "app": settings.app_name, "demo_mode": settings.demo_mode}


@router.get("/overview", tags=["Overview"])
def overview(db: Session = Depends(get_db), _: str = Depends(require_admin)) -> dict:
    return stats_service.overview(db)


# --- Alerts --------------------------------------------------------------------


@router.get("/alerts", response_model=list[AlertOut], tags=["Alerts"])
def list_alerts(only_open: bool = False, db: Session = Depends(get_db), _: str = Depends(require_admin)):
    return alert_service.list_alerts(db, only_open=only_open)


@router.post("/alerts/{alert_id}/acknowledge", response_model=AlertOut, tags=["Alerts"])
def acknowledge_alert(alert_id: str, db: Session = Depends(get_db), _: str = Depends(require_admin)):
    return alert_service.acknowledge(db, alert_id)


# --- Settings ------------------------------------------------------------------


@router.get("/settings", response_model=SettingsOut, tags=["Settings"])
def get_policy(db: Session = Depends(get_db), _: str = Depends(require_admin)):
    row = settings_service.get_settings_row(db)
    db.commit()
    return row


@router.put("/settings", response_model=SettingsOut, tags=["Settings"])
def update_policy(body: SettingsUpdate, db: Session = Depends(get_db), admin: str = Depends(require_admin)):
    try:
        return settings_service.update_settings(db, body.model_dump(), actor=admin)
    except ValueError as exc:
        raise ServiceError(str(exc)) from exc


# --- Demo mode -----------------------------------------------------------------


@router.get("/demo/scenarios", tags=["Demo"])
def list_scenarios(_: str = Depends(require_admin)) -> list[dict]:
    return [
        {
            "key": s.key,
            "title": s.title,
            "description": s.description,
            "department": s.agent_department,
            "resource": s.resource,
            "action": s.action,
            "expected": s.expected,
            "credential_mode": s.credential_mode,
        }
        for s in scenarios.SCENARIOS
    ]


@router.post("/demo/scenarios/{key}", tags=["Demo"])
def run_scenario(key: str, db: Session = Depends(get_db), admin: str = Depends(require_admin), __: None = Depends(require_demo_mode)) -> dict:
    scenario, outcome = scenarios.run_scenario(db, key, actor=admin)
    return {
        "scenario": scenario.key,
        "title": scenario.title,
        "expected": scenario.expected,
        "matched_expectation": outcome.request.decision == scenario.expected,
        "credential_revoked": outcome.credential_revoked,
        "alerts_raised": len(outcome.alerts),
        "request": AccessRequestOut.model_validate(outcome.request).model_dump(mode="json"),
    }


@router.post("/demo/tamper", tags=["Demo"], summary="Simulate an attacker editing one audit record in the database")
def tamper(db: Session = Depends(get_db), _: None = Depends(require_demo_mode)) -> dict:
    """Changes a stored record *without* recomputing its hash, exactly as an
    attacker with database access might. Run /audit/verify afterwards."""
    candidates = list(
        db.execute(select(AuditLog).where(AuditLog.event_type == "ACCESS_DECISION").order_by(AuditLog.sequence)).scalars()
    )
    if not candidates:
        raise ServiceError("No access decisions exist yet to tamper with.")
    target = candidates[len(candidates) // 2]
    original = target.decision
    target.decision = "ALLOW" if original != "ALLOW" else "BLOCK"
    target.details = {**target.details, "note": "edited directly in the database"}
    db.commit()
    return {"tampered_sequence": target.sequence, "field": "decision", "from": original, "to": target.decision}


@router.post("/demo/reset", tags=["Demo"], summary="Drop all data and reload the demonstration dataset")
def reset(db: Session = Depends(get_db), _: None = Depends(require_demo_mode)) -> dict:
    seed.reset_database(db, seed=True)
    return {"status": "reset", "audit_chain": audit_service.verify_chain(db).valid}
