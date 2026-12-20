"""Aggregates for the Overview dashboard."""

from __future__ import annotations

from datetime import timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.timeutil import as_utc, iso, utcnow
from app.models import AccessRequest, Agent, Alert, AuditLog, Credential
from app.services import audit_service, settings_service


def overview(db: Session) -> dict:
    now = utcnow()
    policy = settings_service.thresholds(db)

    agents_total = db.execute(select(func.count()).select_from(Agent)).scalar_one()
    agents_active = db.execute(select(func.count()).select_from(Agent).where(Agent.status == "ACTIVE")).scalar_one()

    active_credentials = 0
    for cred in db.execute(select(Credential).where(Credential.revoked_at.is_(None))).scalars():
        if cred.status_at(now) == "ACTIVE":
            active_credentials += 1

    decisions = dict(
        db.execute(select(AccessRequest.decision, func.count()).group_by(AccessRequest.decision)).all()
    )
    total_requests = sum(decisions.values())
    auth_failures = db.execute(
        select(func.count()).select_from(AccessRequest).where(AccessRequest.authenticated.is_(False))
    ).scalar_one()
    pending_reviews = db.execute(
        select(func.count()).select_from(AccessRequest).where(AccessRequest.approval_status == "PENDING")
    ).scalar_one()
    open_alerts = db.execute(select(func.count()).select_from(Alert).where(Alert.acknowledged.is_(False))).scalar_one()

    # Risk distribution uses the live thresholds so the bands always match policy.
    bands = [
        ("Low", 0, policy.restrict - 1),
        ("Elevated", policy.restrict, policy.escalate - 1),
        ("High", policy.escalate, policy.block - 1),
        ("Critical", policy.block, 100),
    ]
    scores = [s for (s,) in db.execute(select(AccessRequest.risk_score).where(AccessRequest.risk_score.is_not(None))).all()]
    risk_distribution = [
        {"band": name, "range": f"{lo}–{hi}", "count": sum(1 for s in scores if lo <= s <= hi)} for name, lo, hi in bands
    ]

    # Hourly activity for the last 24 hours, split by decision.
    since = now - timedelta(hours=24)
    buckets: dict[str, dict] = {}
    for h in range(24, -1, -1):
        start = (now - timedelta(hours=h)).replace(minute=0, second=0, microsecond=0)
        buckets[iso(start)] = {"hour": iso(start), "ALLOW": 0, "RESTRICT": 0, "ESCALATE": 0, "BLOCK": 0}
    for created, decision in db.execute(
        select(AccessRequest.created_at, AccessRequest.decision).where(AccessRequest.created_at >= since)
    ).all():
        key = iso(as_utc(created).replace(minute=0, second=0, microsecond=0))
        if key in buckets:
            buckets[key][decision] += 1

    recent = db.execute(select(AuditLog).order_by(AuditLog.sequence.desc()).limit(12)).scalars().all()
    chain = audit_service.verify_chain(db)

    return {
        "generated_at": iso(now),
        "agents_total": agents_total,
        "agents_active": agents_active,
        "active_credentials": active_credentials,
        "authentication_requests": total_requests,
        "authentication_failures": auth_failures,
        "decisions": {d: decisions.get(d, 0) for d in ("ALLOW", "RESTRICT", "ESCALATE", "BLOCK")},
        "pending_reviews": pending_reviews,
        "open_alerts": open_alerts,
        "risk_distribution": risk_distribution,
        "activity_24h": list(buckets.values()),
        "recent_events": [
            {
                "sequence": r.sequence,
                "timestamp": iso(r.timestamp),
                "event_type": r.event_type,
                "actor": r.actor,
                "agent_code": r.agent_code,
                "action": r.action,
                "decision": r.decision,
                "risk_score": r.risk_score,
            }
            for r in recent
        ],
        "audit_chain": {"valid": chain.valid, "records": chain.records_checked, "head_hash": chain.head_hash},
        "thresholds": {"restrict": policy.restrict, "escalate": policy.escalate, "block": policy.block},
    }
