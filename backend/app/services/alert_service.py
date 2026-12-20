"""Security alerts raised by the access pipeline."""

from __future__ import annotations

from datetime import datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.timeutil import utcnow
from app.models import Alert
from app.services.errors import NotFound


def raise_alert(
    db: Session,
    *,
    severity: str,
    title: str,
    message: str,
    agent_id: str | None,
    agent_code: str | None,
    access_request_id: str | None,
    now: datetime,
) -> Alert:
    alert = Alert(
        severity=severity,
        title=title,
        message=message,
        agent_id=agent_id,
        agent_code=agent_code,
        access_request_id=access_request_id,
        created_at=now,
    )
    db.add(alert)
    db.flush()
    return alert


def list_alerts(db: Session, only_open: bool = False, limit: int = 100) -> list[Alert]:
    stmt = select(Alert).order_by(Alert.created_at.desc()).limit(limit)
    if only_open:
        stmt = stmt.where(Alert.acknowledged.is_(False))
    return list(db.execute(stmt).scalars())


def acknowledge(db: Session, alert_id: str) -> Alert:
    alert = db.get(Alert, alert_id)
    if alert is None:
        raise NotFound("Alert")
    if not alert.acknowledged:
        alert.acknowledged = True
        alert.acknowledged_at = utcnow()
        db.commit()
    return alert
