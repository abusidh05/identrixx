"""ORM models for IDENTRIX.

Relationships
-------------
Agent 1─* Task 1─* Credential
Agent 1─* Credential
Agent 1─* AccessRequest *─1 Credential (optional)
AccessRequest 1─* Alert
AuditLog is an append-only hash chain; AuditChainHead stores its tip and is
row-locked on append so concurrent writers cannot fork the chain.
"""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import JSON, Boolean, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.core.timeutil import as_utc, utcnow


def _uuid() -> str:
    return str(uuid.uuid4())


class Agent(Base):
    __tablename__ = "agents"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    agent_code: Mapped[str] = mapped_column(String(32), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(120))
    department: Mapped[str] = mapped_column(String(16), index=True)  # FINANCE | HR | IT | OPERATIONS
    owner_name: Mapped[str] = mapped_column(String(120))
    owner_email: Mapped[str] = mapped_column(String(254))
    purpose: Mapped[str] = mapped_column(Text)
    allowed_scopes: Mapped[list[str]] = mapped_column(JSON, default=list)
    status: Mapped[str] = mapped_column(String(16), default="ACTIVE", index=True)  # ACTIVE | SUSPENDED | DECOMMISSIONED
    # Behavioural baseline used by the risk engine.
    baseline_start_hour: Mapped[int] = mapped_column(Integer, default=8)
    baseline_end_hour: Mapped[int] = mapped_column(Integer, default=20)
    baseline_max_requests_per_10min: Mapped[int] = mapped_column(Integer, default=10)
    identity_fingerprint: Mapped[str] = mapped_column(String(64), unique=True)
    is_simulated: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    last_seen_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    tasks: Mapped[list[Task]] = relationship(back_populates="agent", cascade="all, delete-orphan")
    credentials: Mapped[list[Credential]] = relationship(back_populates="agent", cascade="all, delete-orphan")


class Task(Base):
    __tablename__ = "tasks"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    agent_id: Mapped[str] = mapped_column(ForeignKey("agents.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(160))
    description: Mapped[str] = mapped_column(Text, default="")
    allowed_scopes: Mapped[list[str]] = mapped_column(JSON, default=list)
    valid_from: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    valid_until: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    status: Mapped[str] = mapped_column(String(16), default="ACTIVE")  # ACTIVE | COMPLETED | CANCELLED
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    agent: Mapped[Agent] = relationship(back_populates="tasks")
    credentials: Mapped[list[Credential]] = relationship(back_populates="task")


class Credential(Base):
    __tablename__ = "credentials"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    jti: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    agent_id: Mapped[str] = mapped_column(ForeignKey("agents.id", ondelete="CASCADE"), index=True)
    task_id: Mapped[str] = mapped_column(ForeignKey("tasks.id", ondelete="CASCADE"), index=True)
    # Only the SHA-256 of the token is stored; the token itself is shown once.
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    scopes: Mapped[list[str]] = mapped_column(JSON, default=list)
    issued_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    max_uses: Mapped[int] = mapped_column(Integer, default=50)
    use_count: Mapped[int] = mapped_column(Integer, default=0)
    last_used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    revoke_reason: Mapped[str | None] = mapped_column(String(255), nullable=True)
    issued_by: Mapped[str] = mapped_column(String(64), default="system")

    agent: Mapped[Agent] = relationship(back_populates="credentials")
    task: Mapped[Task] = relationship(back_populates="credentials")

    def status_at(self, now: datetime) -> str:
        """ACTIVE, EXPIRED, REVOKED or EXHAUSTED at the given instant."""
        if self.revoked_at is not None:
            return "REVOKED"
        if as_utc(self.expires_at) <= now:
            return "EXPIRED"
        if self.use_count >= self.max_uses:
            return "EXHAUSTED"
        return "ACTIVE"


class Resource(Base):
    """Catalogue of protected organisational resources (simulated)."""

    __tablename__ = "resources"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(80), unique=True, index=True)  # e.g. finance.invoices
    display_name: Mapped[str] = mapped_column(String(120))
    department: Mapped[str] = mapped_column(String(16))  # FINANCE | HR | IT | SHARED
    sensitivity: Mapped[str] = mapped_column(String(16))  # LOW | MEDIUM | HIGH | CRITICAL
    description: Mapped[str] = mapped_column(Text, default="")


class AccessRequest(Base):
    """One access attempt by an agent and everything decided about it."""

    __tablename__ = "access_requests"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)
    claimed_agent_id: Mapped[str] = mapped_column(String(64))
    agent_id: Mapped[str | None] = mapped_column(ForeignKey("agents.id", ondelete="SET NULL"), nullable=True, index=True)
    agent_code: Mapped[str | None] = mapped_column(String(32), nullable=True)
    credential_id: Mapped[str | None] = mapped_column(ForeignKey("credentials.id", ondelete="SET NULL"), nullable=True)
    task_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    resource: Mapped[str] = mapped_column(String(80))
    action: Mapped[str] = mapped_column(String(16))
    prompt: Mapped[str] = mapped_column(Text, default="")
    authenticated: Mapped[bool] = mapped_column(Boolean, default=False)
    auth_checks: Mapped[list[dict]] = mapped_column(JSON, default=list)
    failure_reason: Mapped[str | None] = mapped_column(String(255), nullable=True)
    risk_score: Mapped[int | None] = mapped_column(Integer, nullable=True)
    sensitivity_score: Mapped[int | None] = mapped_column(Integer, nullable=True)
    behavior_score: Mapped[int | None] = mapped_column(Integer, nullable=True)
    injection_score: Mapped[int | None] = mapped_column(Integer, nullable=True)
    risk_factors: Mapped[list[dict]] = mapped_column(JSON, default=list)
    decision: Mapped[str] = mapped_column(String(16), index=True)  # ALLOW | RESTRICT | ESCALATE | BLOCK
    access_granted: Mapped[str] = mapped_column(String(32))
    explanation: Mapped[str] = mapped_column(Text, default="")
    approval_status: Mapped[str | None] = mapped_column(String(16), nullable=True)  # PENDING | APPROVED | DENIED
    reviewed_by: Mapped[str | None] = mapped_column(String(64), nullable=True)
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    is_simulated: Mapped[bool] = mapped_column(Boolean, default=True)

    alerts: Mapped[list[Alert]] = relationship(back_populates="access_request")


class Alert(Base):
    __tablename__ = "alerts"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)
    severity: Mapped[str] = mapped_column(String(16))  # MEDIUM | HIGH | CRITICAL
    title: Mapped[str] = mapped_column(String(160))
    message: Mapped[str] = mapped_column(Text)
    agent_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    agent_code: Mapped[str | None] = mapped_column(String(32), nullable=True)
    access_request_id: Mapped[str | None] = mapped_column(
        ForeignKey("access_requests.id", ondelete="SET NULL"), nullable=True
    )
    acknowledged: Mapped[bool] = mapped_column(Boolean, default=False)
    acknowledged_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    access_request: Mapped[AccessRequest | None] = relationship(back_populates="alerts")


class AuditLog(Base):
    """Append-only, SHA-256 hash-chained audit record."""

    __tablename__ = "audit_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    sequence: Mapped[int] = mapped_column(Integer, unique=True, index=True)
    timestamp: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    event_type: Mapped[str] = mapped_column(String(48), index=True)
    actor: Mapped[str] = mapped_column(String(96))
    agent_id: Mapped[str | None] = mapped_column(String(36), nullable=True, index=True)
    agent_code: Mapped[str | None] = mapped_column(String(32), nullable=True)
    action: Mapped[str] = mapped_column(String(255))
    resource: Mapped[str | None] = mapped_column(String(80), nullable=True)
    risk_score: Mapped[int | None] = mapped_column(Integer, nullable=True)
    decision: Mapped[str | None] = mapped_column(String(16), nullable=True)
    details: Mapped[dict] = mapped_column(JSON, default=dict)
    prev_hash: Mapped[str] = mapped_column(String(64))
    record_hash: Mapped[str] = mapped_column(String(64), unique=True)


class AuditChainHead(Base):
    """Single row that tracks the tip of the audit chain."""

    __tablename__ = "audit_chain_head"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    last_sequence: Mapped[int] = mapped_column(Integer, default=0)
    last_hash: Mapped[str] = mapped_column(String(64))


class SystemSettings(Base):
    """Single row of runtime-configurable policy values."""

    __tablename__ = "system_settings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    restrict_threshold: Mapped[int] = mapped_column(Integer, default=30)
    escalate_threshold: Mapped[int] = mapped_column(Integer, default=50)
    block_threshold: Mapped[int] = mapped_column(Integer, default=70)
    injection_floor_enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    injection_floor_score: Mapped[int] = mapped_column(Integer, default=25)
    credential_ttl_minutes: Mapped[int] = mapped_column(Integer, default=15)
    credential_max_uses: Mapped[int] = mapped_column(Integer, default=50)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_by: Mapped[str] = mapped_column(String(64), default="system")
