import os
import uuid
from pathlib import Path

import psycopg
from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, inspect, select
from sqlalchemy.engine import make_url
from sqlalchemy.orm import sessionmaker

from app import models
from app.database import Base

BACKEND_DIR = Path(__file__).resolve().parents[1]


def _admin_connection(base_url):
    admin_url = base_url.set(database="postgres")
    return psycopg.connect(
        host=admin_url.host or "localhost",
        port=admin_url.port or 5432,
        user=admin_url.username,
        password=admin_url.password,
        dbname="postgres",
        autocommit=True,
        connect_timeout=10,
    )


def test_fresh_database_alembic_upgrade_head_and_downgrade():
    base_url = make_url(os.environ["DATABASE_URL"])
    temp_db = f"floorfinder_migration_test_{uuid.uuid4().hex[:10]}"
    with _admin_connection(base_url) as connection:
        connection.execute(f'CREATE DATABASE "{temp_db}"')
    temp_url = base_url.set(database=temp_db).render_as_string(hide_password=False)
    previous_env = os.environ.get("DATABASE_URL")
    os.environ["DATABASE_URL"] = temp_url
    engine = None
    try:
        alembic_config = Config(str(BACKEND_DIR / "alembic.ini"))
        alembic_config.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
        command.upgrade(alembic_config, "head")

        engine = create_engine(temp_url, future=True)
        inspector = inspect(engine)
        tables = set(inspector.get_table_names())
        expected_tables = {
            "alembic_version",
            "demo_sequences",
            "flooring_lots",
            "password_reset_tokens",
            "platform_setting_audit",
            "platform_settings",
            "refresh_tokens",
            "reservations",
            "store_locations",
            "users",
        }
        assert expected_tables <= tables
        for table in Base.metadata.sorted_tables:
            migrated_columns = {column["name"] for column in inspector.get_columns(table.name)}
            model_columns = {column.name for column in table.columns}
            assert migrated_columns == model_columns, table.name

        migrated_indexes = {
            index["name"]
            for index in inspector.get_indexes("reservations")
        }
        assert "ix_reservations_status_expires" in migrated_indexes
        assert "ix_reservations_lot_status" in migrated_indexes
        unique_sets = {tuple(item["column_names"]) for item in inspector.get_unique_constraints("reservations")}
        assert ("pickup_code",) in unique_sets
        assert ("reference",) in unique_sets

        session_factory = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
        with session_factory() as db:
            location = models.StoreLocation(
                slug="migration-store",
                store_name="Migration Store",
                city="Toronto",
                address="1 Migration Way",
                phone="(416) 555-0100",
            )
            db.add(location)
            db.flush()
            user = models.User(
                email="migration@example.com",
                full_name="Migration User",
                hashed_password="not-a-real-hash",
                role="admin",
                is_active=True,
            )
            db.add(user)
            db.flush()
            lot = models.FlooringLot(
                slug="migration-lot",
                location_id=location.id,
                name="Migration Oak",
                flooring_type="Engineered hardwood",
                price_per_sqft=4,
                sqft_per_box=25,
                on_hand_boxes=10,
                image_url="/images/migration.webp",
                deal_tag="Test",
                sku="MIG-1",
            )
            db.add(lot)
            db.flush()
            reservation = models.Reservation(
                reference="FF-99001",
                lot_id=lot.id,
                customer_user_id=user.id,
                status="pending_payment",
                payment_status="unpaid",
                payment_provider="stripe",
                pickup_code="MIGRATIO",
                expires_at=models.utcnow(),
                customer_name="Migration User",
                area_sqft=100,
                waste_percent=0,
                sqft_with_waste=100,
                quantity_boxes=4,
                project_total=400,
                deposit_amount=20,
                balance_amount=380,
            )
            db.add(reservation)
            db.commit()
            assert db.scalar(select(models.StoreLocation.is_active)) is True
            assert db.scalar(select(models.Reservation.payment_status)) == "unpaid"

        command.downgrade(alembic_config, "base")
        inspector_after = inspect(engine)
        assert "reservations" not in inspector_after.get_table_names()
    finally:
        if engine is not None:
            engine.dispose()
        if previous_env is None:
            os.environ.pop("DATABASE_URL", None)
        else:
            os.environ["DATABASE_URL"] = previous_env
        with _admin_connection(base_url) as connection:
            connection.execute(f'DROP DATABASE IF EXISTS "{temp_db}" WITH (FORCE)')
