import os

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import delete, select, text

# Always isolate tests from the development database. Override with TEST_DATABASE_URL.
os.environ["DATABASE_URL"] = os.environ.get(
    "TEST_DATABASE_URL",
    "postgresql+psycopg://postgres@localhost:5434/floorfinder_dummy_test",
)
os.environ.setdefault(
    "JWT_SECRET_KEY", "test-only-floorfinder-jwt-secret-change-me-please-1234567890"
)
os.environ.setdefault("ENVIRONMENT", "test")
os.environ.setdefault("PAYMENTS_PROVIDER", "manual")
os.environ.setdefault("SEED_DEMO_DATA", "true")

from app import models, notifications, payments, platform_settings_service  # noqa: E402
from app.config import clear_runtime_overrides, get_settings  # noqa: E402
from app.database import Base, SessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.rate_limit import (  # noqa: E402
    forgot_limiter,
    login_limiter,
    register_limiter,
    reset_limiter,
)
from app.seed_data import DEMO_USERS, LOCATION_SEEDS, build_lot_seeds  # noqa: E402
from app.services import utcnow  # noqa: E402
from tests.helpers import FakePaymentProvider, TEST_WEBHOOK_SECRET, login_headers  # noqa: E402

DEMO_EMAILS = [user["email"] for user in DEMO_USERS]
SEED_LOCATION_SLUGS = {seed["slug"] for seed in LOCATION_SEEDS}
SEED_LOT_SLUGS = {lot["slug"] for lot in build_lot_seeds()}


def _cleanup_database() -> None:
    now = utcnow()
    with SessionLocal() as db:
        db.execute(delete(models.PlatformSettingAudit))
        db.execute(delete(models.PlatformSetting))
        db.execute(delete(models.PasswordResetToken))
        db.execute(delete(models.RefreshToken))
        db.execute(delete(models.User).where(models.User.email.not_in(DEMO_EMAILS)))
        demo_admin = db.scalar(
            select(models.User).where(models.User.email == "admin@floorfinder.demo")
        )
        if demo_admin is not None:
            demo_admin.role = "admin"
            demo_admin.is_active = True
            demo_admin.is_platform_admin = True
        db.execute(delete(models.Reservation))
        db.execute(
            delete(models.FlooringLot).where(models.FlooringLot.slug.not_in(SEED_LOT_SLUGS))
        )
        for seed in build_lot_seeds(now):
            lot = db.scalar(
                select(models.FlooringLot).where(models.FlooringLot.slug == seed["slug"])
            )
            if lot is not None:
                lot.name = seed["name"]
                lot.flooring_type = seed["flooring_type"]
                lot.price_per_sqft = seed["price_per_sqft"]
                lot.sqft_per_box = seed["sqft_per_box"]
                lot.on_hand_boxes = seed["on_hand_boxes"]
                lot.image_url = seed["image_url"]
                lot.deal_tag = seed["deal_tag"]
                lot.description = None
                lot.sku = None
                lot.is_active = True
                lot.last_stock_checked_at = seed["last_stock_checked_at"]
        for seed in LOCATION_SEEDS:
            location = db.scalar(
                select(models.StoreLocation).where(models.StoreLocation.slug == seed["slug"])
            )
            if location is not None:
                location.store_name = seed["store_name"]
                location.city = seed["city"]
                location.address = seed["address"]
                location.phone = seed["phone"]
                location.description = None
                location.hours = None
                location.is_active = True
        db.execute(
            delete(models.StoreLocation).where(
                models.StoreLocation.slug.not_in(SEED_LOCATION_SLUGS)
            )
        )
        db.commit()


@pytest.fixture(scope="session")
def client():
    with engine.begin() as conn:
        Base.metadata.drop_all(bind=conn)
        conn.execute(text("DROP TABLE IF EXISTS alembic_version"))
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture(scope="session")
def demo_headers(client):
    password = get_settings().demo_user_password
    return {
        "customer": login_headers(client, "shopper@floorfinder.demo", password),
        "retailer": login_headers(client, "retailer@floorfinder.demo", password),
        "admin": login_headers(client, "admin@floorfinder.demo", password),
    }


@pytest.fixture(scope="session")
def customer_headers(demo_headers):
    return demo_headers["customer"]


@pytest.fixture(scope="session")
def retailer_headers(demo_headers):
    return demo_headers["retailer"]


@pytest.fixture(scope="session")
def admin_headers(demo_headers):
    return demo_headers["admin"]


@pytest.fixture(autouse=True)
def reset_demo_state(client, admin_headers):
    login_limiter.clear_all()
    register_limiter.clear_all()
    forgot_limiter.clear_all()
    reset_limiter.clear_all()
    notifications.set_email_sink(None)
    payments.set_payment_provider_override(None)
    client.cookies.clear()
    clear_runtime_overrides()
    platform_settings_service.reset_runtime_state()
    get_settings.cache_clear()
    response = client.post("/api/demo/reset", headers=admin_headers)
    assert response.status_code == 200, response.text
    _cleanup_database()
    yield
    login_limiter.clear_all()
    register_limiter.clear_all()
    forgot_limiter.clear_all()
    reset_limiter.clear_all()
    notifications.set_email_sink(None)
    payments.set_payment_provider_override(None)
    client.cookies.clear()
    clear_runtime_overrides()
    platform_settings_service.reset_runtime_state()
    _cleanup_database()


@pytest.fixture
def stripe_mode():
    overrides = {
        "PAYMENTS_PROVIDER": "stripe",
        "STRIPE_SECRET_KEY": "sk_test_51FloorFinderReviewKey0001",
        "STRIPE_WEBHOOK_SECRET": TEST_WEBHOOK_SECRET,
        "FRONTEND_URL": "https://app.floorfinder.test",
        "CORS_ORIGINS": "http://localhost:5173",
    }
    previous = {name: os.environ.get(name) for name in overrides}
    os.environ.update(overrides)
    get_settings.cache_clear()
    try:
        yield get_settings()
    finally:
        payments.set_payment_provider_override(None)
        for name, value in previous.items():
            if value is None:
                os.environ.pop(name, None)
            else:
                os.environ[name] = value
        get_settings.cache_clear()


@pytest.fixture
def fake_provider(stripe_mode):
    provider = FakePaymentProvider()
    payments.set_payment_provider_override(provider)
    yield provider
    payments.set_payment_provider_override(None)


@pytest.fixture
def email_outbox():
    messages = []
    notifications.set_email_sink(messages.append)
    yield messages
    notifications.set_email_sink(None)
