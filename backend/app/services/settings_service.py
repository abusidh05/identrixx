"""Runtime policy settings (risk thresholds, credential lifetime)."""

from __future__ import annotations

from sqlalchemy.orm import Session

from app.core.timeutil import utcnow
from app.models import SystemSettings
from app.services import audit_service
from app.services.risk_engine import RiskThresholds


def get_settings_row(db: Session) -> SystemSettings:
    row = db.get(SystemSettings, 1)
    if row is None:
        row = SystemSettings(id=1)
        db.add(row)
        db.flush()
    return row


def thresholds(db: Session) -> RiskThresholds:
    row = get_settings_row(db)
    return RiskThresholds(
        restrict=row.restrict_threshold,
        escalate=row.escalate_threshold,
        block=row.block_threshold,
        injection_floor_enabled=row.injection_floor_enabled,
        injection_floor_score=row.injection_floor_score,
    )


def update_settings(db: Session, changes: dict, actor: str) -> SystemSettings:
    row = get_settings_row(db)
    before = {
        "restrict_threshold": row.restrict_threshold,
        "escalate_threshold": row.escalate_threshold,
        "block_threshold": row.block_threshold,
        "injection_floor_enabled": row.injection_floor_enabled,
        "injection_floor_score": row.injection_floor_score,
        "credential_ttl_minutes": row.credential_ttl_minutes,
        "credential_max_uses": row.credential_max_uses,
    }
    merged = {**before, **{k: v for k, v in changes.items() if v is not None}}
    RiskThresholds(
        restrict=merged["restrict_threshold"],
        escalate=merged["escalate_threshold"],
        block=merged["block_threshold"],
        injection_floor_enabled=merged["injection_floor_enabled"],
        injection_floor_score=merged["injection_floor_score"],
    ).validate()

    for key, value in merged.items():
        setattr(row, key, value)
    row.updated_at = utcnow()
    row.updated_by = actor

    changed = {k: {"from": before[k], "to": merged[k]} for k in before if before[k] != merged[k]}
    audit_service.append(
        db,
        event_type="SETTINGS_UPDATED",
        actor=f"admin:{actor}",
        action="Updated risk and credential policy",
        details={"changes": changed},
    )
    db.commit()
    return row
