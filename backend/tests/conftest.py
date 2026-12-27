import os

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import delete

# Always isolate tests from the development database. Override with TEST_DATABASE_URL.
os.environ["DATABASE_URL"] = os.environ.get(
    "TEST_DATABASE_URL",
    "postgresql+psycopg://postgres@localhost:5434/floorfinder_dummy_test",
)
os.environ.setdefault(
    "JWT_SECRET_KEY", "test-only-floorfinder-jwt-secret-change-me-please-1234567890"
)
os.environ.setdefault("ENVIRONMENT", "test")

from app import models  # noqa: E402
from app.config import get_settings  # noqa: E402
from app.database import SessionLocal  # noqa: E402
from app.main import app  # noqa: E402
from app.rate_limit import login_limiter, register_limiter  # noqa: E402
from app.seed_data import DEMO_USERS  # noqa: E402
from tests.helpers import login_headers  # noqa: E402

DEMO_EMAILS = [user["email"] for user in DEMO_USERS]


def _delete_non_demo_users() -> None:
    with SessionLocal() as db:
        db.execute(delete(models.User).where(models.User.email.not_in(DEMO_EMAILS)))
        db.commit()


@pytest.fixture(scope="session")
def client():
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
    response = client.post("/api/demo/reset", headers=admin_headers)
    assert response.status_code == 200, response.text
    _delete_non_demo_users()
    yield
    _delete_non_demo_users()
