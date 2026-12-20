"""The Zero Trust access pipeline (workflow steps 1–10).

1. Agent requests access          6. Continuous authentication (all of 2–5 re-run every time)
2. Agent identified               7. Risk engine evaluates the request
3. Credential validated           8. Access decision generated
4. Expiry / revocation checked    9. BLOCK ⇒ credential revoked + alert raised
5. Task & permissions verified   10. Everything written to the SHA-256 audit chain
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.timeutil import as_utc, utcnow
from app.models import AccessRequest
from app.services import alert_service, audit_service, auth_service, settings_service
from app.services.credential_service import revoke_credential
from app.services.errors import Conflict, NotFound, ServiceError
from app.services.risk_engine import RiskInput, RiskResult, evaluate

ACCESS_FOR_DECISION = {
    "ALLOW": "FULL",
    "RESTRICT": "READ_ONLY_MASKED",
    "ESCALATE": "PENDING_APPROVAL",
    "BLOCK": "NONE",
}

RECENT_WINDOW = timedelta(minutes=10)


@dataclass
class Simulation:
    """Demo-only overrides. Ignored unless DEMO_MODE is enabled."""

    request_hour: int | None = None
    extra_recent_requests: int = 0


@dataclass
class AccessOutcome:
    request: AccessRequest
    auth: auth_service.AuthResult
    risk: RiskResult | None
    alerts: list[str]
    credential_revoked: bool


def _request_hour(now: datetime, simulation: Simulation | None) -> int:
    if simulation and simulation.request_hour is not None and get_settings().demo_mode:
        return simulation.request_hour
    return as_utc(now).astimezone(get_settings().tz).hour


def build_risk_input(db: Session, *, agent, resource, action: str, prompt: str, now: datetime, simulation: Simulation | None) -> RiskInput:
    recent = db.execute(
        select(func.count())
        .select_from(AccessRequest)
        .where(AccessRequest.agent_id == agent.id, AccessRequest.created_at >= now - RECENT_WINDOW, AccessRequest.created_at <= now)
    ).scalar_one()
    if simulation and get_settings().demo_mode:
        recent += max(0, simulation.extra_recent_requests)
    recent += 1  # count this request too

    previously = db.execute(
        select(func.count())
        .select_from(AccessRequest)
        .where(
            AccessRequest.agent_id == agent.id,
            AccessRequest.resource == resource.name,
            AccessRequest.decision.in_(("ALLOW", "RESTRICT")),
            AccessRequest.created_at < now,
        )
    ).scalar_one()

    return RiskInput(
        resource_sensitivity=resource.sensitivity,
        action=action,
        resource_department=resource.department,
        agent_department=agent.department,
        request_hour=_request_hour(now, simulation),
        baseline_start_hour=agent.baseline_start_hour,
        baseline_end_hour=agent.baseline_end_hour,
        recent_request_count=recent,
        baseline_max_requests=agent.baseline_max_requests_per_10min,
        previously_accessed=previously > 0,
        prompt=prompt,
    )


def process_access_request(
    db: Session,
    *,
    agent_ref: str,
    token: str,
    resource: str,
    action: str,
    prompt: str = "",
    simulation: Simulation | None = None,
    is_simulated: bool = True,
    now: datetime | None = None,
) -> AccessOutcome:
    now = now or utcnow()
    action = action.lower()
    prompt = (prompt or "")[:4000]

    # Steps 2–6: continuous authentication --------------------------------------
    auth = auth_service.authenticate(db, agent_ref=agent_ref, token=token, resource_name=resource, action=action, now=now)
    agent = auth.agent
    actor = f"agent:{agent.agent_code}" if agent else f"unknown:{agent_ref[:40]}"

    request = AccessRequest(
        created_at=now,
        claimed_agent_id=agent_ref[:64],
        agent_id=agent.id if agent else None,
        agent_code=agent.agent_code if agent else None,
        credential_id=auth.credential.id if auth.credential else None,
        task_id=auth.task.id if auth.task else None,
        resource=resource[:80],
        action=action[:16],
        prompt=prompt,
        authenticated=auth.authenticated,
        auth_checks=auth.as_dicts(),
        failure_reason=auth.failure_reason,
        is_simulated=is_simulated,
        decision="BLOCK",
        access_granted="NONE",
    )
    db.add(request)
    db.flush()

    audit_service.append(
        db,
        event_type="AUTHENTICATION_SUCCEEDED" if auth.authenticated else "AUTHENTICATION_FAILED",
        actor=actor,
        agent_id=request.agent_id,
        agent_code=request.agent_code,
        action=f"Continuous authentication for {action} on {resource}",
        resource=resource[:80],
        details={
            "request_id": request.id,
            "checks_passed": sum(1 for c in auth.checks if c.passed),
            "failed_check": None if auth.authenticated else auth.checks[-1].check,
            "reason": auth.failure_reason,
            "credential_jti": auth.credential.jti if auth.credential else None,
        },
        timestamp=now,
    )
    if agent:
        agent.last_seen_at = now

    alerts: list[str] = []
    credential_revoked = False
    risk: RiskResult | None = None

    if not auth.authenticated:
        # Authentication failure is a hard BLOCK; the risk engine is not consulted.
        request.decision = "BLOCK"
        request.access_granted = "NONE"
        request.explanation = f"Authentication failed at '{auth.checks[-1].check}': {auth.failure_reason}"
        severity = "MEDIUM"
        if auth.theft_suspected and auth.credential is not None:
            severity = "CRITICAL"
            if auth.credential.revoked_at is None:
                revoke_credential(
                    db,
                    auth.credential.id,
                    "Presented by a different agent (suspected credential theft)",
                    actor="system",
                    now=now,
                    commit=False,
                    event_actor="system:identrix",
                )
                credential_revoked = True
                request.explanation += " The credential has been revoked."
        alert = alert_service.raise_alert(
            db,
            severity=severity,
            title="Suspected credential theft" if auth.theft_suspected else "Authentication failure",
            message=request.explanation,
            agent_id=request.agent_id,
            agent_code=request.agent_code,
            access_request_id=request.id,
            now=now,
        )
        alerts.append(alert.id)
    else:
        assert agent is not None and auth.resource is not None and auth.credential is not None
        # Successful authentication consumes one use of the credential.
        auth.credential.use_count += 1
        auth.credential.last_used_at = now

        # Step 7: risk engine ------------------------------------------------------
        risk_input = build_risk_input(
            db, agent=agent, resource=auth.resource, action=action, prompt=prompt, now=now, simulation=simulation
        )
        risk = evaluate(risk_input, settings_service.thresholds(db))

        # Step 8: decision ---------------------------------------------------------
        request.risk_score = risk.total
        request.sensitivity_score = risk.sensitivity_score
        request.behavior_score = risk.behavior_score
        request.injection_score = risk.injection_score
        request.risk_factors = risk.factors_as_dicts()
        request.decision = risk.decision
        request.access_granted = ACCESS_FOR_DECISION[risk.decision]
        request.explanation = risk.explanation

        if risk.decision == "ESCALATE":
            request.approval_status = "PENDING"
            alert = alert_service.raise_alert(
                db,
                severity="HIGH",
                title="Human approval required",
                message=f"{agent.agent_code} {action} on {resource} scored {risk.total}/100 and is waiting for review.",
                agent_id=agent.id,
                agent_code=agent.agent_code,
                access_request_id=request.id,
                now=now,
            )
            alerts.append(alert.id)

        # Step 9: BLOCK ⇒ revoke credential and alert --------------------------------
        if risk.decision == "BLOCK":
            revoke_credential(
                db,
                auth.credential.id,
                f"Blocked by risk engine (score {risk.total})",
                actor="system",
                now=now,
                commit=False,
                event_actor="system:identrix",
            )
            credential_revoked = True
            alert = alert_service.raise_alert(
                db,
                severity="CRITICAL",
                title="High-risk request blocked",
                message=f"{agent.agent_code} {action} on {resource} scored {risk.total}/100. Credential revoked.",
                agent_id=agent.id,
                agent_code=agent.agent_code,
                access_request_id=request.id,
                now=now,
            )
            alerts.append(alert.id)

    # Step 10: audit the decision ------------------------------------------------
    audit_service.append(
        db,
        event_type="ACCESS_DECISION",
        actor=actor,
        agent_id=request.agent_id,
        agent_code=request.agent_code,
        action=f"{action} {resource}",
        resource=resource[:80],
        risk_score=request.risk_score,
        decision=request.decision,
        details={
            "request_id": request.id,
            "access_granted": request.access_granted,
            "sensitivity": request.sensitivity_score,
            "behavior": request.behavior_score,
            "injection": request.injection_score,
            "factors": [f"{f['factor']} (+{f['points']})" for f in request.risk_factors],
            "credential_revoked": credential_revoked,
            "alerts": len(alerts),
            "simulated": is_simulated,
        },
        timestamp=now,
    )
    db.commit()
    return AccessOutcome(request=request, auth=auth, risk=risk, alerts=alerts, credential_revoked=credential_revoked)


def review_escalation(db: Session, request_id: str, approve: bool, note: str, actor: str) -> AccessRequest:
    request = db.get(AccessRequest, request_id)
    if request is None:
        raise NotFound("Access request")
    if request.decision != "ESCALATE":
        raise ServiceError("Only ESCALATE decisions can be reviewed.")
    if request.approval_status != "PENDING":
        raise Conflict(f"This request was already {request.approval_status}.")
    now = utcnow()
    request.approval_status = "APPROVED" if approve else "DENIED"
    request.access_granted = "APPROVED_BY_HUMAN" if approve else "NONE"
    request.reviewed_by = actor
    request.reviewed_at = now
    for alert in request.alerts:
        if not alert.acknowledged:
            alert.acknowledged = True
            alert.acknowledged_at = now
    audit_service.append(
        db,
        event_type="ESCALATION_APPROVED" if approve else "ESCALATION_DENIED",
        actor=f"admin:{actor}",
        agent_id=request.agent_id,
        agent_code=request.agent_code,
        action=f"Reviewed escalated {request.action} on {request.resource}",
        resource=request.resource,
        risk_score=request.risk_score,
        decision=request.decision,
        details={"request_id": request.id, "outcome": request.approval_status, "note": note[:500]},
    )
    db.commit()
    return request
