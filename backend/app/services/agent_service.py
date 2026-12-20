"""Module 1 – Agent identity management (agents and their tasks)."""

from __future__ import annotations

import secrets
import uuid
from datetime import datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.security import sha256_hex
from app.core.timeutil import iso, utcnow
from app.models import Agent, Credential, Resource, Task
from app.services import audit_service
from app.services.errors import Conflict, NotFound, ServiceError

DEPARTMENT_CODES = {"FINANCE": "FIN", "HR": "HR", "IT": "IT", "OPERATIONS": "OPS"}
AGENT_STATUSES = ("ACTIVE", "SUSPENDED", "DECOMMISSIONED")


def parse_scope(scope: str) -> tuple[str, str]:
    resource, _, action = scope.partition(":")
    return resource, action


def validate_scopes_exist(db: Session, scopes: list[str]) -> None:
    names = {parse_scope(s)[0] for s in scopes}
    known = set(db.execute(select(Resource.name).where(Resource.name.in_(names))).scalars())
    missing = sorted(names - known)
    if missing:
        raise ServiceError(f"Unknown resource(s) in scopes: {', '.join(missing)}")


def _next_agent_code(db: Session, department: str) -> str:
    prefix = f"AGT-{DEPARTMENT_CODES[department]}-"
    count = db.execute(select(func.count()).select_from(Agent).where(Agent.agent_code.like(f"{prefix}%"))).scalar_one()
    return f"{prefix}{count + 1:03d}"


def register_agent(db: Session, data: dict, actor: str, *, now: datetime | None = None, commit: bool = True) -> Agent:
    now = now or utcnow()
    department = data["department"]
    scopes = sorted(set(data["allowed_scopes"]))
    validate_scopes_exist(db, scopes)
    agent = Agent(
        id=str(uuid.uuid4()),
        agent_code=_next_agent_code(db, department),
        name=data["name"].strip(),
        department=department,
        owner_name=data["owner_name"].strip(),
        owner_email=str(data["owner_email"]).lower(),
        purpose=data["purpose"].strip(),
        allowed_scopes=scopes,
        baseline_start_hour=data["baseline_start_hour"],
        baseline_end_hour=data["baseline_end_hour"],
        baseline_max_requests_per_10min=data["baseline_max_requests_per_10min"],
        is_simulated=data.get("is_simulated", True),
        created_at=now,
        status="ACTIVE",
        identity_fingerprint="",
    )
    # Identity fingerprint: binds the agent's identity to its owner and declared
    # purpose. A random salt makes it unique even for identical metadata.
    agent.identity_fingerprint = sha256_hex(
        "|".join([agent.id, agent.agent_code, agent.owner_email, agent.purpose, iso(now) or "", secrets.token_hex(16)])
    )
    db.add(agent)
    db.flush()
    audit_service.append(
        db,
        event_type="AGENT_REGISTERED",
        actor=f"admin:{actor}",
        agent_id=agent.id,
        agent_code=agent.agent_code,
        action=f"Registered agent '{agent.name}'",
        details={"department": department, "owner": agent.owner_email, "scopes": scopes, "simulated": agent.is_simulated},
        timestamp=now,
    )
    if commit:
        db.commit()
    return agent


def get_agent(db: Session, agent_id: str) -> Agent:
    agent = db.get(Agent, agent_id)
    if agent is None:
        agent = db.execute(select(Agent).where(Agent.agent_code == agent_id)).scalar_one_or_none()
    if agent is None:
        raise NotFound("Agent")
    return agent


def list_agents(db: Session) -> list[Agent]:
    return list(db.execute(select(Agent).order_by(Agent.agent_code)).scalars())


def set_agent_status(db: Session, agent_id: str, status: str, reason: str, actor: str) -> Agent:
    if status not in AGENT_STATUSES:
        raise ServiceError(f"Status must be one of {', '.join(AGENT_STATUSES)}.")
    agent = get_agent(db, agent_id)
    if agent.status == status:
        raise Conflict(f"Agent is already {status}.")
    previous = agent.status
    agent.status = status
    revoked = 0
    now = utcnow()
    if status != "ACTIVE":
        # Suspending an identity immediately invalidates every live credential.
        for cred in agent.credentials:
            if cred.revoked_at is None:
                cred.revoked_at = now
                cred.revoke_reason = f"Agent {status.lower()}"
                revoked += 1
    audit_service.append(
        db,
        event_type="AGENT_STATUS_CHANGED",
        actor=f"admin:{actor}",
        agent_id=agent.id,
        agent_code=agent.agent_code,
        action=f"Agent status {previous} → {status}",
        details={"reason": reason, "credentials_revoked": revoked},
    )
    db.commit()
    return agent


# ---------------------------------------------------------------------------
# Tasks
# ---------------------------------------------------------------------------


def create_task(db: Session, data: dict, actor: str, *, now: datetime | None = None, commit: bool = True) -> Task:
    now = now or utcnow()
    agent = get_agent(db, data["agent_id"])
    if agent.status != "ACTIVE":
        raise ServiceError(f"Agent {agent.agent_code} is {agent.status}; tasks can only be created for ACTIVE agents.")
    scopes = sorted(set(data["allowed_scopes"]))
    outside = [s for s in scopes if s not in agent.allowed_scopes]
    if outside:
        raise ServiceError(f"Task scopes exceed the agent's authorised scope: {', '.join(outside)}")

    valid_from = now - timedelta(minutes=data.get("starts_minutes_ago", 0))
    task = Task(
        agent_id=agent.id,
        title=data["title"].strip(),
        description=(data.get("description") or "").strip(),
        allowed_scopes=scopes,
        valid_from=valid_from,
        valid_until=valid_from + timedelta(minutes=data["duration_minutes"]),
        status="ACTIVE",
        created_at=now,
    )
    db.add(task)
    db.flush()
    audit_service.append(
        db,
        event_type="TASK_CREATED",
        actor=f"admin:{actor}",
        agent_id=agent.id,
        agent_code=agent.agent_code,
        action=f"Created task '{task.title}'",
        details={"task_id": task.id, "scopes": scopes, "valid_until": iso(task.valid_until)},
        timestamp=now,
    )
    if commit:
        db.commit()
    return task


def list_tasks(db: Session, agent_id: str | None = None) -> list[Task]:
    stmt = select(Task).order_by(Task.created_at.desc())
    if agent_id:
        stmt = stmt.where(Task.agent_id == get_agent(db, agent_id).id)
    return list(db.execute(stmt).scalars())


def set_task_status(db: Session, task_id: str, status: str, actor: str) -> Task:
    if status not in ("ACTIVE", "COMPLETED", "CANCELLED"):
        raise ServiceError("Status must be ACTIVE, COMPLETED or CANCELLED.")
    task = db.get(Task, task_id)
    if task is None:
        raise NotFound("Task")
    previous = task.status
    task.status = status
    now = utcnow()
    revoked = 0
    if status != "ACTIVE":
        for cred in db.execute(select(Credential).where(Credential.task_id == task.id, Credential.revoked_at.is_(None))).scalars():
            cred.revoked_at = now
            cred.revoke_reason = f"Task {status.lower()}"
            revoked += 1
    audit_service.append(
        db,
        event_type="TASK_STATUS_CHANGED",
        actor=f"admin:{actor}",
        agent_id=task.agent_id,
        agent_code=task.agent.agent_code,
        action=f"Task '{task.title}' {previous} → {status}",
        details={"task_id": task.id, "credentials_revoked": revoked},
    )
    db.commit()
    return task
