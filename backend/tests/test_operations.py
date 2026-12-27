import logging
import os

from fastapi.testclient import TestClient
from sqlalchemy import func, select

from app import models
from app.config import get_settings
from app.database import SessionLocal, get_db
from app.main import app
from tests.helpers import set_cookie_header, login_cookie_headers


class _ListHandler(logging.Handler):
    def __init__(self) -> None:
        super().__init__()
        self.records: list[logging.LogRecord] = []

    def emit(self, record: logging.LogRecord) -> None:
        self.records.append(record)


def test_health_and_ready_endpoints(client: TestClient):
    health = client.get("/api/health")
    assert health.status_code == 200
    assert health.json() == {"status": "ok"}
    ready = client.get("/api/ready")
    assert ready.status_code == 200
    body = ready.json()
    assert body == {
        "status": "ok",
        "version": "1.0.0",
        "environment": "test",
        "payments_provider": "manual",
    }


def test_ready_reports_stripe_provider(client: TestClient, fake_provider):
    body = client.get("/api/ready").json()
    assert body["payments_provider"] == "stripe"
    assert body["status"] == "ok"


def test_ready_returns_503_when_database_fails(client: TestClient):
    class BrokenSession:
        def execute(self, *args, **kwargs):
            raise RuntimeError("database unavailable")

    def broken_db():
        yield BrokenSession()

    app.dependency_overrides[get_db] = broken_db
    try:
        response = client.get("/api/ready")
    finally:
        app.dependency_overrides.pop(get_db, None)
    assert response.status_code == 503
    body = response.json()
    assert body["status"] == "unavailable"
    assert body["version"] == "1.0.0"
    assert body["environment"] == "test"


def test_ready_hides_runtime_details_in_production(client: TestClient, monkeypatch):
    from app import main as main_module
    from app.config import Settings

    production = Settings(
        _env_file=None,
        environment="production",
        jwt_secret_key="x" * 40,
    )
    monkeypatch.setattr(main_module, "get_settings", lambda: production)

    class WorkingSession:
        def execute(self, *args, **kwargs):
            return None

    assert main_module.ready(WorkingSession()) == {"status": "ok"}

    class BrokenSession:
        def execute(self, *args, **kwargs):
            raise RuntimeError("database unavailable")

    response = main_module.ready(BrokenSession())
    assert response.status_code == 503
    import json

    assert json.loads(response.body) == {"status": "unavailable"}


def test_request_id_header_and_structured_request_logging(client: TestClient):
    logger = logging.getLogger("floorfinder.request")
    handler = _ListHandler()
    logger.addHandler(handler)
    logger.setLevel(logging.INFO)
    try:
        plain = client.get("/api/health")
        assert plain.headers.get("x-request-id")
        echoed = client.get("/api/health", headers={"X-Request-ID": "req-test-123"})
        assert echoed.headers["x-request-id"] == "req-test-123"
        rejected = client.get(
            "/api/health", headers={"X-Request-ID": "not valid id with spaces!"}
        )
        assert rejected.headers["x-request-id"] != "not valid id with spaces!"
        assert len(rejected.headers["x-request-id"]) == 32
        missing = client.get("/api/offers/99999")
        assert missing.status_code == 404
        assert missing.headers.get("x-request-id")
    finally:
        logger.removeHandler(handler)

    completed = [
        record for record in handler.records if record.getMessage() == "request_completed"
    ]
    assert completed
    record = completed[0]
    assert getattr(record, "method", "") == "GET"
    assert getattr(record, "path", "") == "/api/health"
    assert getattr(record, "status", None) == 200
    assert isinstance(getattr(record, "duration_ms", None), (int, float))
    assert getattr(record, "request_id", "")
    echo_records = [
        item for item in completed if getattr(item, "request_id", "") == "req-test-123"
    ]
    assert echo_records
    not_found_records = [
        item for item in completed if getattr(item, "path", "") == "/api/offers/99999"
    ]
    assert not_found_records
    assert getattr(not_found_records[0], "status", None) == 404


def test_cookie_secure_override(client: TestClient):
    previous = os.environ.get("COOKIE_SECURE")
    os.environ["COOKIE_SECURE"] = "true"
    get_settings.cache_clear()
    try:
        response = client.post(
            "/api/auth/login",
            data={
                "username": "shopper@floorfinder.demo",
                "password": "FloorFinder!Demo2026",
            },
        )
    finally:
        if previous is None:
            os.environ.pop("COOKIE_SECURE", None)
        else:
            os.environ["COOKIE_SECURE"] = previous
        get_settings.cache_clear()
    assert response.status_code == 200
    header = set_cookie_header(response)
    assert "Secure" in header


def test_bootstrap_admin_script_is_idempotent(monkeypatch, capsys):
    from scripts import bootstrap_admin

    monkeypatch.setenv("BOOTSTRAP_ADMIN_EMAIL", "bootstrap.admin@example.com")
    monkeypatch.setenv("BOOTSTRAP_ADMIN_PASSWORD", "BootStrap!Pass2026")
    monkeypatch.setenv("BOOTSTRAP_ADMIN_NAME", "Bootstrap Admin")
    get_settings.cache_clear()

    first_code = bootstrap_admin.main()
    first_output = capsys.readouterr()
    assert first_code == 0
    assert "Created bootstrap admin" in first_output.out
    assert "BootStrap!Pass2026" not in first_output.out
    assert "BootStrap!Pass2026" not in first_output.err

    with SessionLocal() as db:
        users = db.scalars(
            select(models.User).where(
                models.User.email == "bootstrap.admin@example.com"
            )
        ).all()
        assert len(users) == 1
        assert users[0].role == "admin"
        assert users[0].is_active is True
        assert users[0].hashed_password.startswith("$argon2")
        assert users[0].full_name == "Bootstrap Admin"

    monkeypatch.setenv("BOOTSTRAP_ADMIN_PASSWORD", "SecondRun!Pass2027")
    get_settings.cache_clear()
    second_code = bootstrap_admin.main()
    second_output = capsys.readouterr()
    assert second_code == 0
    assert "already exists" in second_output.out
    assert "SecondRun!Pass2027" not in second_output.out

    with SessionLocal() as db:
        count = db.scalar(
            select(func.count())
            .select_from(models.User)
            .where(models.User.email == "bootstrap.admin@example.com")
        )
        assert count == 1

    original_login = client_login("bootstrap.admin@example.com", "BootStrap!Pass2026")
    assert original_login is not None
    changed_login = client_login("bootstrap.admin@example.com", "SecondRun!Pass2027")
    assert changed_login is None


def client_login(email: str, password: str):
    from fastapi.testclient import TestClient as _TestClient

    # A fresh client avoids sharing the session client's cookie jar; the app is reused.
    from app.main import app as _app

    with _TestClient(_app) as fresh:
        response = fresh.post(
            "/api/auth/login", data={"username": email, "password": password}
        )
        return response.json() if response.status_code == 200 else None


def test_bootstrap_admin_requires_env_and_strong_password(monkeypatch, capsys):
    from scripts import bootstrap_admin

    monkeypatch.delenv("BOOTSTRAP_ADMIN_EMAIL", raising=False)
    monkeypatch.delenv("BOOTSTRAP_ADMIN_PASSWORD", raising=False)
    get_settings.cache_clear()
    code = bootstrap_admin.main()
    captured = capsys.readouterr()
    assert code == 2
    assert "BOOTSTRAP_ADMIN_EMAIL" in captured.err
    assert "BOOTSTRAP_ADMIN_PASSWORD" in captured.err

    monkeypatch.setenv("BOOTSTRAP_ADMIN_EMAIL", "weak.bootstrap@example.com")
    monkeypatch.setenv("BOOTSTRAP_ADMIN_PASSWORD", "weak")
    get_settings.cache_clear()
    weak_code = bootstrap_admin.main()
    weak_captured = capsys.readouterr()
    assert weak_code == 2
    assert "Password must be" in weak_captured.err
    assert "weak" not in weak_captured.out
