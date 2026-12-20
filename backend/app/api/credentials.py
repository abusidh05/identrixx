"""Module 2 endpoints – short-lived, task-bound credentials."""

from __future__ import annotations

from fastapi import APIRouter, Depends, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_db, require_admin
from app.core.security import TokenError, sha256_hex, verify_agent_token_signature
from app.core.timeutil import iso, utcnow
from app.models import Credential
from app.schemas.models import CredentialCreate, CredentialIssued, CredentialOut, IntrospectRequest, RevokeRequest
from app.services import credential_service

router = APIRouter(prefix="/credentials", tags=["Credential management"])


def to_out(cred: Credential) -> CredentialOut:
    return CredentialOut(
        id=cred.id,
        jti=cred.jti,
        agent_id=cred.agent_id,
        agent_code=cred.agent.agent_code,
        task_id=cred.task_id,
        task_title=cred.task.title,
        scopes=cred.scopes,
        issued_at=cred.issued_at,
        expires_at=cred.expires_at,
        max_uses=cred.max_uses,
        use_count=cred.use_count,
        last_used_at=cred.last_used_at,
        revoked_at=cred.revoked_at,
        revoke_reason=cred.revoke_reason,
        status=cred.status_at(utcnow()),
        token_fingerprint=cred.token_hash[:16],
    )


@router.get("", response_model=list[CredentialOut])
def list_credentials(agent_id: str | None = None, db: Session = Depends(get_db), _: str = Depends(require_admin)):
    return [to_out(c) for c in credential_service.list_credentials(db, agent_id)]


@router.post("", response_model=CredentialIssued, status_code=status.HTTP_201_CREATED)
def issue(body: CredentialCreate, db: Session = Depends(get_db), admin: str = Depends(require_admin)):
    issued = credential_service.issue_credential(
        db,
        agent_id=body.agent_id,
        task_id=body.task_id,
        scopes=body.scopes,
        ttl_minutes=body.ttl_minutes,
        max_uses=body.max_uses,
        actor=admin,
    )
    return CredentialIssued(credential=to_out(issued.credential), token=issued.token)


@router.post("/{credential_id}/revoke", response_model=CredentialOut)
def revoke(credential_id: str, body: RevokeRequest, db: Session = Depends(get_db), admin: str = Depends(require_admin)):
    return to_out(credential_service.revoke_credential(db, credential_id, body.reason, actor=admin))


@router.post("/introspect", summary="Check whether a credential is currently usable (agent-facing)")
def introspect(body: IntrospectRequest, db: Session = Depends(get_db)) -> dict:
    """Token introspection in the spirit of RFC 7662: returns ``active`` and, if
    active, the agent, task, scopes and expiry. Never reveals why a forged
    token failed beyond a short reason code."""
    try:
        claims = verify_agent_token_signature(body.token)
    except TokenError as exc:
        return {"active": False, "reason": exc.code}
    cred = db.execute(select(Credential).where(Credential.jti == claims["jti"])).scalar_one_or_none()
    if cred is None or cred.token_hash != sha256_hex(body.token):
        return {"active": False, "reason": "unknown_credential"}
    state = cred.status_at(utcnow())
    if state != "ACTIVE":
        return {"active": False, "reason": state.lower()}
    return {
        "active": True,
        "agent_code": cred.agent.agent_code,
        "task_id": cred.task_id,
        "scopes": cred.scopes,
        "expires_at": iso(cred.expires_at),
        "uses_remaining": cred.max_uses - cred.use_count,
    }
