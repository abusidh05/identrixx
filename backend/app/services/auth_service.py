"""Module 3 – Continuous authentication.

Every access request is re-authenticated from scratch. Nothing is cached
between requests: identity, credential, task and scope are verified each time.
Checks run in order and stop at the first failure; each check's outcome is
returned so it can be shown in the dashboard and written to the audit log.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import TokenError, constant_time_equals, sha256_hex, verify_agent_token_signature
from app.core.timeutil import as_utc
from app.models import Agent, Credential, Resource, Task


@dataclass
class AuthCheck:
    check: str
    passed: bool
    detail: str


@dataclass
class AuthResult:
    authenticated: bool
    checks: list[AuthCheck] = field(default_factory=list)
    failure_code: str | None = None
    failure_reason: str | None = None
    agent: Agent | None = None
    credential: Credential | None = None
    task: Task | None = None
    resource: Resource | None = None
    theft_suspected: bool = False

    def as_dicts(self) -> list[dict]:
        return [c.__dict__ for c in self.checks]


def _resolve_agent(db: Session, agent_ref: str) -> Agent | None:
    agent = db.get(Agent, agent_ref)
    if agent is None:
        agent = db.execute(select(Agent).where(Agent.agent_code == agent_ref)).scalar_one_or_none()
    return agent


def authenticate(
    db: Session,
    *,
    agent_ref: str,
    token: str,
    resource_name: str,
    action: str,
    now: datetime,
) -> AuthResult:
    result = AuthResult(authenticated=False)

    def ok(name: str, detail: str) -> None:
        result.checks.append(AuthCheck(name, True, detail))

    def fail(name: str, code: str, detail: str) -> AuthResult:
        result.checks.append(AuthCheck(name, False, detail))
        result.failure_code = code
        result.failure_reason = detail
        return result

    # 1. Agent identity -----------------------------------------------------
    agent = _resolve_agent(db, agent_ref)
    if agent is None:
        return fail("agent_identity", "unknown_agent", f"No registered agent matches '{agent_ref[:64]}'.")
    result.agent = agent
    ok("agent_identity", f"Identity resolved: {agent.agent_code} (fingerprint {agent.identity_fingerprint[:12]}…)")

    # 2. Agent status ---------------------------------------------------------
    if agent.status != "ACTIVE":
        return fail("agent_status", "agent_inactive", f"Agent is {agent.status}.")
    ok("agent_status", "Agent is ACTIVE")

    # 3. Token signature ------------------------------------------------------
    try:
        claims = verify_agent_token_signature(token)
    except TokenError as exc:
        return fail("token_signature", exc.code, exc.message)
    ok("token_signature", "HMAC-SHA256 signature, issuer and audience verified")

    # 4. Credential record ------------------------------------------------------
    credential = db.execute(select(Credential).where(Credential.jti == claims["jti"])).scalar_one_or_none()
    if credential is None or not constant_time_equals(credential.token_hash, sha256_hex(token)):
        return fail("credential_record", "unknown_credential", "Credential is not registered with IDENTRIX.")
    result.credential = credential
    ok("credential_record", f"Credential {credential.jti[:10]}… found")

    # 5. Agent binding (detects stolen / replayed credentials) ----------------
    if claims["sub"] != agent.id or credential.agent_id != agent.id:
        result.theft_suspected = True
        return fail(
            "agent_binding",
            "credential_misuse",
            f"Credential belongs to {claims.get('agent_code', 'another agent')} but was presented by {agent.agent_code}.",
        )
    ok("agent_binding", "Credential is bound to the presenting agent")

    # 6. Revocation -------------------------------------------------------------
    if credential.revoked_at is not None:
        return fail("revocation", "revoked", f"Credential was revoked ({credential.revoke_reason or 'no reason given'}).")
    ok("revocation", "Credential is not revoked")

    # 7. Expiry / not-before ----------------------------------------------------
    if now < as_utc(credential.issued_at):
        return fail("expiry", "not_yet_valid", "Credential is not valid yet.")
    if now >= as_utc(credential.expires_at) or now.timestamp() >= claims["exp"]:
        return fail("expiry", "expired", "Credential has expired.")
    remaining = int((as_utc(credential.expires_at) - now).total_seconds() // 60)
    ok("expiry", f"Credential valid for another {remaining} min")

    # 8. Usage limit (prevents unlimited replay) -------------------------------
    if credential.use_count >= credential.max_uses:
        return fail("usage_limit", "exhausted", f"Credential use limit reached ({credential.max_uses}).")
    ok("usage_limit", f"Use {credential.use_count + 1} of {credential.max_uses}")

    # 9. Task identity & status ------------------------------------------------
    task = db.get(Task, credential.task_id)
    if task is None or claims["task_id"] != task.id:
        return fail("task_identity", "task_mismatch", "Credential task does not match a registered task.")
    result.task = task
    if task.status != "ACTIVE":
        return fail("task_identity", "task_inactive", f"Task '{task.title}' is {task.status}.")
    ok("task_identity", f"Task '{task.title}' is ACTIVE")

    # 10. Task time window -----------------------------------------------------
    if not (as_utc(task.valid_from) <= now < as_utc(task.valid_until)):
        return fail("time_window", "outside_window", "Request is outside the task's permitted time window.")
    ok("time_window", "Request is inside the task's time window")

    # 11. Scope -----------------------------------------------------------------
    resource = db.execute(select(Resource).where(Resource.name == resource_name)).scalar_one_or_none()
    if resource is None:
        return fail("scope", "unknown_resource", f"Resource '{resource_name[:80]}' is not in the catalogue.")
    result.resource = resource
    required = f"{resource_name}:{action}"
    if required not in claims["scopes"] or required not in credential.scopes:
        return fail("scope", "scope_denied", f"Credential does not grant '{required}'.")
    if required not in task.allowed_scopes or required not in agent.allowed_scopes:
        return fail("scope", "scope_denied", f"'{required}' is outside the task or agent authorisation.")
    ok("scope", f"Scope '{required}' granted by credential, task and agent")

    result.authenticated = True
    return result
