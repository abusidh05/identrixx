"""Test configuration: every test run uses a throw-away SQLite database and
freshly generated secrets, so no real credentials are needed."""

import os
import secrets
import tempfile

import pytest

_TMP = tempfile.mkdtemp(prefix="identrix-tests-")
os.environ["DATABASE_URL"] = f"sqlite:///{os.path.join(_TMP, 'test.db')}"
os.environ["IDENTRIX_SECRET_KEY"] = secrets.token_urlsafe(48)
os.environ["ADMIN_USERNAME"] = "admin"
os.environ["ADMIN_PASSWORD"] = "test-" + secrets.token_urlsafe(12)
os.environ["DEMO_MODE"] = "true"
os.environ["SEED_ON_STARTUP"] = "true"
os.environ["BUSINESS_TIMEZONE"] = "UTC"

from fastapi.testclient import TestClient  # noqa: E402

from app.core.database import drop_all  # noqa: E402
from app.main import app  # noqa: E402


@pytest.fixture()
def client():
    """A client backed by a freshly seeded database."""
    drop_all()
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture()
def admin_headers(client):
    response = client.post(
        "/api/auth/login", json={"username": "admin", "password": os.environ["ADMIN_PASSWORD"]}
    )
    assert response.status_code == 200, response.text
    return {"Authorization": f"Bearer {response.json()['access_token']}"}
