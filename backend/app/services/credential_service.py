"""Module 2 – Short-lived, task-bound credentials."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import issue_agent_token, new_jti, sha256_hex
from app.core.timeutil import as_utc, iso, utcnow
from app.models import Credential, Task
from app.services import audit_service, settings_service
from app.services.agent_service import get_agent
from app.services.errors import Conflict, NotFound, ServiceError

MAX_TTL_MINUTES = 120


@dataclass
class IssuedCredential:
    credential: Credential
    token: str  # returned exactly once; never stored


def issue_credential(
    db: Session,
    *,
    agent_id: str,
    task_id: str,
    scopes: list[str] | None,
    ttl_minutes: int | None,
    max_uses: int | None,
    actor: str,
    now: datetime | None = None,
    commit: bool = True,
) -> IssuedCredential:
    now = now or utcnow()
    policy = settings_service.get_settings_row(db)
    agent = get_agent(db, agent_id)
    task = db.get(Task, task_id)
    if task is None or task.agent_id != agent.id:
        raise NotFound("Task for this agent")
    if agent.status != "ACTIVE":
        raise ServiceError(f"Agent {agent.agent_code} is {agent.status}; credentials cannot be issued.")
    if task.status != "ACTIVE":
        raise ServiceError(f"Task is {task.status}; credentials can only be issued for ACTIVE tasks.")
    if not (as_utc(task.valid_from) <= now < as_utc(task.valid_until)):
        raise ServiceError("Task is outside its permitted time window.")

    requested = sorted(set(scopes or task.allowed_scopes))
    outside = [s for s in requested if s not in task.allowed_scopes]
    if outside:
        raise ServiceError(f"Requested scopes exceed the task's scope: {', '.join(outside)}")
    if not requested:
        raise ServiceError("A credential needs at least one scope.")

    ttl = ttl_minutes or policy.credential_ttl_minutes
    if not 1 <= ttl <= MAX_TTL_MINUTES:
        raise ServiceError(f"TTL must be between 1 and {MAX_TTL_MINUTES} minutes.")
    # A credential never outlives the task it was issued for.
    expires_at = min(now + timedelta(minutes=ttl), as_utc(task.valid_until))

    jti = new_jti()
    token = issue_agent_token(
        jti=jti,
        agent_id=agent.id,
        agent_code=agent.agent_code,
        task_id=task.id,
        scopes=requested,
        issued_at=now,
        expires_at=expires_at,
    )
    credential = Credential(
        jti=jti,
        agent_id=agent.id,
        task_id=task.id,
        token_hash=sha256_hex(token),
        scopes=requested,
        issued_at=now,
        expires_at=expires_at,
        max_uses=max_uses or policy.credential_max_uses,
        use_count=0,
        issued_by=actor,
    )
    db.add(credential)
    db.flush()
    audit_service.append(
        db,
        event_type="CREDENTIAL_ISSUED",
        actor=f"admin:{actor}" if actor != "system" else "system",
        agent_id=agent.id,
        agent_code=agent.agent_code,
        action=f"Issued short-lived credential for task '{task.title}'",
        details={
            "credential_id": credential.id,
            "jti": jti,
            "scopes": requested,
            "expires_at": iso(expires_at),
            "max_uses": credential.max_uses,
            "token_sha256": credential.token_hash,
        },
        timestamp=now,
    )
    if commit:
        db.commit()
    return IssuedCredential(credential=credential, token=token)


def revoke_credential(
    db: Session,
    credential_id: str,
    reason: str,
    actor: str,
    *,
    now: datetime | None = None,
    commit: bool = True,
    event_actor: str | None = None,
) -> Credential:
    now = now or utcnow()
    credential = db.get(Credential, credential_id)
    if credential is None:
        raise NotFound("Credential")
    if credential.revoked_at is not None:
        raise Conflict("Credential is already revoked.")
    credential.revoked_at = now
    credential.revoke_reason = reason[:255]
    audit_service.append(
        db,
        event_type="CREDENTIAL_REVOKED",
        actor=event_actor or f"admin:{actor}",
        agent_id=credential.agent_id,
        agent_code=credential.agent.agent_code,
        action="Credential revoked",
        details={"credential_id": credential.id, "jti": credential.jti, "reason": reason},
        timestamp=now,
    )
    if commit:
        db.commit()
    return credential


def list_credentials(db: Session, agent_id: str | None = None, limit: int = 200) -> list[Credential]:
    stmt = select(Credential).order_by(Credential.issued_at.desc()).limit(limit)
    if agent_id:
        stmt = stmt.where(Credential.agent_id == get_agent(db, agent_id).id)
    return list(db.execute(stmt).scalars())
