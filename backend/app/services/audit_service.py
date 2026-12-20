"""Tamper-evident audit logging with a SHA-256 hash chain.

Each record stores ``prev_hash`` (the previous record's hash) and
``record_hash = SHA-256(canonical JSON of the record's fields + prev_hash)``.
Changing, deleting or re-ordering any record breaks the chain from that point
on, which :func:`verify_chain` detects and reports.
"""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import sha256_hex
from app.core.timeutil import iso, utcnow
from app.models import AuditChainHead, AuditLog

GENESIS_HASH = "0" * 64


def canonical_payload(
    *,
    sequence: int,
    timestamp: datetime,
    event_type: str,
    actor: str,
    agent_id: str | None,
    agent_code: str | None,
    action: str,
    resource: str | None,
    risk_score: int | None,
    decision: str | None,
    details: dict[str, Any],
    prev_hash: str,
) -> str:
    """Deterministic JSON serialisation used as hash input."""
    payload = {
        "sequence": sequence,
        "timestamp": iso(timestamp),
        "event_type": event_type,
        "actor": actor,
        "agent_id": agent_id,
        "agent_code": agent_code,
        "action": action,
        "resource": resource,
        "risk_score": risk_score,
        "decision": decision,
        "details": details or {},
        "prev_hash": prev_hash,
    }
    return json.dumps(payload, sort_keys=True, separators=(",", ":"), ensure_ascii=False, default=str)


def compute_hash(record: AuditLog) -> str:
    return sha256_hex(
        canonical_payload(
            sequence=record.sequence,
            timestamp=record.timestamp,
            event_type=record.event_type,
            actor=record.actor,
            agent_id=record.agent_id,
            agent_code=record.agent_code,
            action=record.action,
            resource=record.resource,
            risk_score=record.risk_score,
            decision=record.decision,
            details=record.details,
            prev_hash=record.prev_hash,
        )
    )


def _lock_head(db: Session) -> AuditChainHead:
    """Fetch the chain head with a row lock (SELECT ... FOR UPDATE on PostgreSQL)."""
    head = db.execute(select(AuditChainHead).where(AuditChainHead.id == 1).with_for_update()).scalar_one_or_none()
    if head is None:
        head = AuditChainHead(id=1, last_sequence=0, last_hash=GENESIS_HASH)
        db.add(head)
        db.flush()
    return head


def append(
    db: Session,
    *,
    event_type: str,
    actor: str,
    action: str,
    agent_id: str | None = None,
    agent_code: str | None = None,
    resource: str | None = None,
    risk_score: int | None = None,
    decision: str | None = None,
    details: dict[str, Any] | None = None,
    timestamp: datetime | None = None,
) -> AuditLog:
    """Append one record to the chain. The caller commits the transaction."""
    head = _lock_head(db)
    record = AuditLog(
        sequence=head.last_sequence + 1,
        timestamp=timestamp or utcnow(),
        event_type=event_type,
        actor=actor[:96],
        agent_id=agent_id,
        agent_code=agent_code,
        action=action[:255],
        resource=resource,
        risk_score=risk_score,
        decision=decision,
        details=details or {},
        prev_hash=head.last_hash,
    )
    record.record_hash = compute_hash(record)
    db.add(record)
    head.last_sequence = record.sequence
    head.last_hash = record.record_hash
    db.flush()
    return record


@dataclass
class ChainIssue:
    sequence: int
    record_id: int
    problem: str


@dataclass
class ChainVerification:
    valid: bool
    records_checked: int
    first_broken_sequence: int | None
    issues: list[ChainIssue] = field(default_factory=list)
    head_hash: str | None = None
    verified_at: str | None = None


def verify_chain(db: Session, max_issues: int = 50) -> ChainVerification:
    """Recompute every hash and check every link, oldest first."""
    expected_prev = GENESIS_HASH
    expected_seq = 1
    issues: list[ChainIssue] = []
    count = 0
    last_hash: str | None = None

    rows = db.execute(select(AuditLog).order_by(AuditLog.sequence)).scalars()
    for record in rows:
        count += 1
        if record.sequence != expected_seq:
            issues.append(ChainIssue(record.sequence, record.id, f"Sequence gap: expected {expected_seq} (a record was deleted or inserted)."))
        if record.prev_hash != expected_prev:
            issues.append(ChainIssue(record.sequence, record.id, "Link broken: prev_hash does not match the previous record's hash."))
        recomputed = compute_hash(record)
        if recomputed != record.record_hash:
            issues.append(ChainIssue(record.sequence, record.id, "Content altered: stored hash does not match recomputed SHA-256."))
        expected_prev = record.record_hash
        expected_seq = record.sequence + 1
        last_hash = record.record_hash
        if len(issues) >= max_issues:
            break

    head = db.get(AuditChainHead, 1)
    if head is not None and last_hash is not None and len(issues) < max_issues:
        if head.last_hash != last_hash or head.last_sequence != expected_seq - 1:
            issues.append(ChainIssue(expected_seq - 1, 0, "Chain tip mismatch: records were truncated or the head was altered."))

    return ChainVerification(
        valid=not issues,
        records_checked=count,
        first_broken_sequence=issues[0].sequence if issues else None,
        issues=issues,
        head_hash=last_hash,
        verified_at=iso(utcnow()),
    )
