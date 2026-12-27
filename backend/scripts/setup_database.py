"""Create a PostgreSQL database from a connection URL and seed FloorFinder sample data.

Connection URLs are read from arguments or environment variables and are never printed.
"""

from __future__ import annotations

import argparse
import os
import sys

import psycopg
from sqlalchemy import func, select, text
from sqlalchemy.engine import make_url


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--database-url",
        default=os.environ.get("TARGET_DATABASE_URL") or os.environ.get("DATABASE_URL"),
        help="Target PostgreSQL URL (or set TARGET_DATABASE_URL / DATABASE_URL).",
    )
    parser.add_argument(
        "--admin-url",
        default=os.environ.get("ADMIN_DATABASE_URL"),
        help=(
            "Admin PostgreSQL URL used only to create the database when missing. "
            "Defaults to the target URL with database=postgres."
        ),
    )
    parser.add_argument(
        "--skip-create",
        action="store_true",
        help="Skip CREATE DATABASE and only create tables / seed data.",
    )
    return parser.parse_args()


def create_database_if_missing(target_url, admin_url) -> None:
    database_name = target_url.database
    if not database_name:
        raise SystemExit("The target database URL must include a database name.")
    connection = psycopg.connect(
        host=admin_url.host or "localhost",
        port=admin_url.port or 5432,
        user=admin_url.username,
        password=admin_url.password,
        dbname=admin_url.database or "postgres",
        autocommit=True,
        connect_timeout=10,
    )
    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1 FROM pg_database WHERE datname = %s", (database_name,))
            exists = cursor.fetchone() is not None
            if exists:
                print(f"Database '{database_name}' already exists.")
                return
            from psycopg import sql

            cursor.execute(
                sql.SQL("CREATE DATABASE {}").format(sql.Identifier(database_name))
            )
            print(f"Created database '{database_name}'.")
    finally:
        connection.close()


def main() -> int:
    args = parse_args()
    if not args.database_url:
        print(
            "Missing target URL. Pass --database-url or set DATABASE_URL.",
            file=sys.stderr,
        )
        return 2

    target_url = make_url(args.database_url)
    if target_url.get_backend_name() != "postgresql":
        print("Only PostgreSQL URLs are supported.", file=sys.stderr)
        return 2
    if not target_url.database:
        print("The target database URL must include a database name.", file=sys.stderr)
        return 2

    if not args.skip_create:
        admin_url = make_url(args.admin_url) if args.admin_url else target_url.set(database="postgres")
        create_database_if_missing(target_url, admin_url)

    # Configure the app before importing modules that read settings.
    os.environ["DATABASE_URL"] = target_url.render_as_string(hide_password=False)

    from app import models, services  # noqa: PLC0415
    from app.database import SessionLocal, init_db  # noqa: PLC0415

    init_db()
    with SessionLocal() as db:
        services.seed_if_needed(db)

    with SessionLocal() as db:
        location_count = db.scalar(select(func.count()).select_from(models.StoreLocation)) or 0
        lot_count = db.scalar(select(func.count()).select_from(models.FlooringLot)) or 0
        user_count = db.scalar(select(func.count()).select_from(models.User)) or 0
        roles = dict(
            db.execute(
                select(models.User.role, func.count()).group_by(models.User.role)
            ).all()
        )
        reservation_count = db.scalar(select(func.count()).select_from(models.Reservation)) or 0
        db.execute(text("SELECT 1"))

    print(f"Seeded '{target_url.database}':")
    print(f"  store locations: {location_count}")
    print(f"  flooring lots:   {lot_count}")
    print(f"  users:           {user_count} ({', '.join(f'{k}={v}' for k, v in sorted(roles.items()))})")
    print(f"  reservations:    {reservation_count}")
    print("No credentials were printed or stored by this script.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
