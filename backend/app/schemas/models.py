"""Pydantic request and response schemas (input validation lives here)."""

from __future__ import annotations

from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, PlainSerializer, field_validator

from app.core.timeutil import iso

SCOPE_PATTERN = r"^[a-z]+\.[a-z_]+:(read|write|export|delete)$"
Department = Literal["FINANCE", "HR", "IT", "OPERATIONS"]
Action = Literal["read", "write", "export", "delete"]


# Every datetime leaves the API as canonical UTC ISO-8601 ("...Z").
UtcDT = Annotated[datetime, PlainSerializer(lambda v: iso(v), return_type=str)]


class ORMModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# --- Auth --------------------------------------------------------------------


class LoginRequest(BaseModel):
    username: str = Field(min_length=1, max_length=64)
    password: str = Field(min_length=1, max_length=256)


class LoginResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_at: str
    username: str


# --- Agents & tasks ------------------------------------------------------------


class AgentCreate(BaseModel):
    name: str = Field(min_length=3, max_length=120)
    department: Department
    owner_name: str = Field(min_length=2, max_length=120)
    owner_email: EmailStr
    purpose: str = Field(min_length=10, max_length=1000)
    allowed_scopes: list[str] = Field(min_length=1, max_length=40)
    baseline_start_hour: int = Field(default=8, ge=0, le=23)
    baseline_end_hour: int = Field(default=20, ge=0, le=23)
    baseline_max_requests_per_10min: int = Field(default=10, ge=1, le=1000)

    @field_validator("allowed_scopes")
    @classmethod
    def _scopes(cls, value: list[str]) -> list[str]:
        import re

        bad = [s for s in value if not re.match(SCOPE_PATTERN, s)]
        if bad:
            raise ValueError(f"Invalid scope format (expected resource.name:action): {', '.join(bad)}")
        return value


class AgentStatusUpdate(BaseModel):
    status: Literal["ACTIVE", "SUSPENDED", "DECOMMISSIONED"]
    reason: str = Field(default="", max_length=255)


class AgentOut(ORMModel):
    id: str
    agent_code: str
    name: str
    department: str
    owner_name: str
    owner_email: str
    purpose: str
    allowed_scopes: list[str]
    status: str
    baseline_start_hour: int
    baseline_end_hour: int
    baseline_max_requests_per_10min: int
    identity_fingerprint: str
    is_simulated: bool
    created_at: UtcDT
    last_seen_at: UtcDT | None


class TaskCreate(BaseModel):
    agent_id: str = Field(min_length=1, max_length=64)
    title: str = Field(min_length=3, max_length=160)
    description: str = Field(default="", max_length=1000)
    allowed_scopes: list[str] = Field(min_length=1, max_length=40)
    duration_minutes: int = Field(default=60, ge=5, le=60 * 24 * 7)


class TaskStatusUpdate(BaseModel):
    status: Literal["ACTIVE", "COMPLETED", "CANCELLED"]


class TaskOut(ORMModel):
    id: str
    agent_id: str
    title: str
    description: str
    allowed_scopes: list[str]
    valid_from: UtcDT
    valid_until: UtcDT
    status: str
    created_at: UtcDT


# --- Credentials -----------------------------------------------------------------


class CredentialCreate(BaseModel):
    agent_id: str = Field(min_length=1, max_length=64)
    task_id: str = Field(min_length=1, max_length=64)
    scopes: list[str] | None = Field(default=None, max_length=40)
    ttl_minutes: int | None = Field(default=None, ge=1, le=120)
    max_uses: int | None = Field(default=None, ge=1, le=10000)


class CredentialOut(ORMModel):
    id: str
    jti: str
    agent_id: str
    agent_code: str
    task_id: str
    task_title: str
    scopes: list[str]
    issued_at: UtcDT
    expires_at: UtcDT
    max_uses: int
    use_count: int
    last_used_at: UtcDT | None
    revoked_at: UtcDT | None
    revoke_reason: str | None
    status: str
    token_fingerprint: str


class CredentialIssued(BaseModel):
    credential: CredentialOut
    token: str = Field(description="Shown once. Only its SHA-256 hash is stored.")


class RevokeRequest(BaseModel):
    reason: str = Field(default="Revoked by administrator", min_length=3, max_length=255)


class IntrospectRequest(BaseModel):
    token: str = Field(min_length=10, max_length=4096)


# --- Access ------------------------------------------------------------------------


class SimulationIn(BaseModel):
    request_hour: int | None = Field(default=None, ge=0, le=23)
    extra_recent_requests: int = Field(default=0, ge=0, le=500)


class AccessRequestIn(BaseModel):
    agent_id: str = Field(min_length=1, max_length=64, description="Agent UUID or agent code")
    token: str = Field(min_length=10, max_length=4096)
    resource: str = Field(min_length=3, max_length=80, pattern=r"^[a-z]+\.[a-z_]+$")
    action: Action
    prompt: str = Field(default="", max_length=4000)
    simulation: SimulationIn | None = Field(default=None, description="Demo mode only; ignored otherwise.")


class AccessRequestOut(ORMModel):
    id: str
    created_at: UtcDT
    claimed_agent_id: str
    agent_id: str | None
    agent_code: str | None
    credential_id: str | None
    task_id: str | None
    resource: str
    action: str
    prompt: str
    authenticated: bool
    auth_checks: list[dict]
    failure_reason: str | None
    risk_score: int | None
    sensitivity_score: int | None
    behavior_score: int | None
    injection_score: int | None
    risk_factors: list[dict]
    decision: str
    access_granted: str
    explanation: str
    approval_status: str | None
    reviewed_by: str | None
    reviewed_at: UtcDT | None
    is_simulated: bool


class AccessDecisionOut(BaseModel):
    request: AccessRequestOut
    credential_revoked: bool
    alerts_raised: int


class ReviewIn(BaseModel):
    approve: bool
    note: str = Field(default="", max_length=500)


class RiskEvaluateIn(BaseModel):
    agent_id: str = Field(min_length=1, max_length=64)
    resource: str = Field(min_length=3, max_length=80)
    action: Action
    prompt: str = Field(default="", max_length=4000)
    request_hour: int | None = Field(default=None, ge=0, le=23)
    extra_recent_requests: int = Field(default=0, ge=0, le=500)


# --- Settings / alerts / audit ------------------------------------------------------


class SettingsOut(ORMModel):
    restrict_threshold: int
    escalate_threshold: int
    block_threshold: int
    injection_floor_enabled: bool
    injection_floor_score: int
    credential_ttl_minutes: int
    credential_max_uses: int
    updated_at: UtcDT
    updated_by: str


class SettingsUpdate(BaseModel):
    restrict_threshold: int | None = Field(default=None, ge=1, le=99)
    escalate_threshold: int | None = Field(default=None, ge=2, le=99)
    block_threshold: int | None = Field(default=None, ge=3, le=100)
    injection_floor_enabled: bool | None = None
    injection_floor_score: int | None = Field(default=None, ge=1, le=35)
    credential_ttl_minutes: int | None = Field(default=None, ge=1, le=120)
    credential_max_uses: int | None = Field(default=None, ge=1, le=10000)


class AlertOut(ORMModel):
    id: str
    created_at: UtcDT
    severity: str
    title: str
    message: str
    agent_id: str | None
    agent_code: str | None
    access_request_id: str | None
    acknowledged: bool
    acknowledged_at: UtcDT | None


class AuditOut(ORMModel):
    id: int
    sequence: int
    timestamp: UtcDT
    event_type: str
    actor: str
    agent_id: str | None
    agent_code: str | None
    action: str
    resource: str | None
    risk_score: int | None
    decision: str | None
    details: dict
    prev_hash: str
    record_hash: str


class AuditPage(BaseModel):
    total: int
    items: list[AuditOut]


class ResourceOut(ORMModel):
    id: int
    name: str
    display_name: str
    department: str
    sensitivity: str
    description: str
