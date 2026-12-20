from datetime import timedelta

import pytest

from app.core.security import (
    TokenError,
    issue_admin_token,
    issue_agent_token,
    sha256_hex,
    verify_admin_token,
    verify_agent_token_signature,
)
from app.core.timeutil import utcnow


def _token():
    now = utcnow()
    return issue_agent_token(
        jti="abc123",
        agent_id="agent-1",
        agent_code="AGT-FIN-001",
        task_id="task-1",
        scopes=["finance.invoices:read"],
        issued_at=now,
        expires_at=now + timedelta(minutes=15),
    )


def test_agent_token_round_trip():
    claims = verify_agent_token_signature(_token())
    assert claims["sub"] == "agent-1"
    assert claims["scopes"] == ["finance.invoices:read"]


def test_tampered_token_is_rejected():
    header, payload, signature = _token().split(".")
    forged = f"{header}.{payload}.{signature[:-2]}AA"
    with pytest.raises(TokenError) as err:
        verify_agent_token_signature(forged)
    assert err.value.code in {"bad_signature", "malformed"}


def test_admin_session_cannot_be_used_as_agent_credential():
    admin_token, _ = issue_admin_token("admin", utcnow())
    with pytest.raises(TokenError):
        verify_agent_token_signature(admin_token)


def test_agent_credential_cannot_be_used_as_admin_session():
    with pytest.raises(TokenError):
        verify_admin_token(_token())


def test_sha256_known_vector():
    assert sha256_hex("abc") == "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
