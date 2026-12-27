"""Create or promote the bootstrap admin account from BOOTSTRAP_ADMIN_* variables.

Idempotent: an existing account keeps its password and is ensured to be an active admin.
"""

from __future__ import annotations

import sys


def main() -> int:
    from app.config import get_settings

    settings = get_settings()
    email = settings.bootstrap_admin_email.strip()
    password = settings.bootstrap_admin_password
    full_name = settings.bootstrap_admin_name
    if not email or not password:
        print(
            "Set BOOTSTRAP_ADMIN_EMAIL and BOOTSTRAP_ADMIN_PASSWORD before running "
            "this script.",
            file=sys.stderr,
        )
        return 2

    from app.auth_service import bootstrap_admin
    from app.database import SessionLocal, init_db

    if not settings.is_production_like:
        init_db()

    with SessionLocal() as db:
        try:
            _user, created = bootstrap_admin(
                db, email=email, full_name=full_name, password=password
            )
        except ValueError as exc:
            print(f"Bootstrap admin failed: {exc}", file=sys.stderr)
            return 2

    if created:
        print("Created bootstrap admin account.")
    else:
        print("Bootstrap admin account already exists; ensured active admin access.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
