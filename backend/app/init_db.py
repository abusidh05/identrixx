"""Database initialisation command.

    python -m app.init_db            # create tables + resource catalogue (keeps data)
    python -m app.init_db --seed     # also load demo data if the database is empty
    python -m app.init_db --reset    # DROP everything and reload demo data
"""

from __future__ import annotations

import argparse

from app.core.database import create_all, session_factory
from app.services import audit_service, seed


def main() -> None:
    parser = argparse.ArgumentParser(description="Initialise the IDENTRIX database")
    parser.add_argument("--seed", action="store_true", help="load demonstration data if the database is empty")
    parser.add_argument("--reset", action="store_true", help="drop all tables and reload demonstration data")
    args = parser.parse_args()

    if args.reset:
        confirm = input("This deletes ALL IDENTRIX data. Type RESET to continue: ")
        if confirm.strip() != "RESET":
            print("Cancelled.")
            return
        with session_factory()() as db:
            seed.reset_database(db, seed=True)
        print("Database reset and demo data loaded.")
        return

    create_all()
    with session_factory()() as db:
        seed.seed_catalogue(db)
        db.commit()
        if args.seed and seed.is_empty(db):
            seed.seed_demo(db)
            print("Demo data loaded.")
        result = audit_service.verify_chain(db)
        print(f"Tables ready. Audit records: {result.records_checked}, chain valid: {result.valid}")


if __name__ == "__main__":
    main()
