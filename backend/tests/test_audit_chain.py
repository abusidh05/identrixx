from sqlalchemy import delete

from app.core.database import session_factory
from app.models import AuditLog
from app.services import audit_service


def test_seeded_chain_is_valid(client):
    with session_factory()() as db:
        result = audit_service.verify_chain(db)
    assert result.valid
    assert result.records_checked > 50


def test_each_record_links_to_previous(client):
    with session_factory()() as db:
        records = db.query(AuditLog).order_by(AuditLog.sequence).limit(5).all()
    assert records[0].prev_hash == audit_service.GENESIS_HASH
    for prev, cur in zip(records, records[1:]):
        assert cur.prev_hash == prev.record_hash


def test_modified_record_is_detected(client):
    with session_factory()() as db:
        record = db.query(AuditLog).filter(AuditLog.sequence == 10).one()
        record.action = "something else"
        db.commit()
        result = audit_service.verify_chain(db)
    assert not result.valid
    assert result.first_broken_sequence == 10
    assert "Content altered" in result.issues[0].problem


def test_deleted_record_is_detected(client):
    with session_factory()() as db:
        db.execute(delete(AuditLog).where(AuditLog.sequence == 12))
        db.commit()
        result = audit_service.verify_chain(db)
    assert not result.valid
    assert result.first_broken_sequence == 13


def test_append_extends_chain(client):
    with session_factory()() as db:
        before = audit_service.verify_chain(db)
        rec = audit_service.append(db, event_type="TEST_EVENT", actor="test", action="unit test")
        db.commit()
        after = audit_service.verify_chain(db)
    assert after.valid
    assert after.records_checked == before.records_checked + 1
    assert rec.prev_hash == before.head_hash
