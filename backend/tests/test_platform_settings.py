import json

from fastapi.testclient import TestClient
from sqlalchemy import select

from app import models, platform_settings_service
from app.config import clear_runtime_overrides, get_settings
from app.database import SessionLocal
from tests.helpers import create_admin_user, login_cookie_headers


def _create_regular_admin(client: TestClient, admin_headers, email: str) -> dict:
    response = create_admin_user(client, admin_headers, email=email, role="admin")
    assert response.status_code == 201, response.text
    body = response.json()
    assert body["is_platform_admin"] is False
    headers, _refresh = login_cookie_headers(client, email, "StrongPass!2026")
    return {"user": body, "headers": headers}


def test_platform_admin_can_view_and_update_settings(
    client: TestClient, admin_headers
):
    initial = client.get("/api/admin/platform-settings", headers=admin_headers)
    assert initial.status_code == 200, initial.text
    initial_body = initial.json()
    assert initial_body["values"]["reservation_hold_minutes"] >= 30
    assert "stripe_secret_key" in initial_body["secrets"]
    assert "smtp_password" in initial_body["secrets"]

    updated = client.patch(
        "/api/admin/platform-settings",
        headers=admin_headers,
        json={
            "reservation_hold_minutes": 45,
            "smtp_host": "smtp.example.test",
            "smtp_port": 2525,
            "smtp_from": "FloorFinder <no-reply@example.test>",
            "smtp_starttls": True,
            "login_max_attempts": 7,
            "login_window_seconds": 600,
            "password_reset_max_attempts": 8,
            "log_level": "INFO",
        },
    )
    assert updated.status_code == 200, updated.text
    body = updated.json()
    assert body["values"]["reservation_hold_minutes"] == 45
    assert body["values"]["smtp_host"] == "smtp.example.test"
    assert body["values"]["smtp_port"] == 2525
    assert body["values"]["smtp_starttls"] is True
    assert body["values"]["login_max_attempts"] == 7
    assert body["values"]["login_window_seconds"] == 600
    assert body["values"]["password_reset_max_attempts"] == 8
    assert "reservation_hold_minutes" in body["overridden_keys"]
    assert any(
        item["key"] == "reservation_hold_minutes"
        and item["action"] == "updated"
        and item["changed_by_email"] == "admin@floorfinder.demo"
        for item in body["history"]
    )

    effective = get_settings()
    assert effective.reservation_hold_minutes == 45
    assert effective.smtp_host == "smtp.example.test"
    assert effective.smtp_port == 2525
    assert effective.login_max_attempts == 7

    restored = client.patch(
        "/api/admin/platform-settings",
        headers=admin_headers,
        json={"reservation_hold_minutes": initial_body["values"]["reservation_hold_minutes"]},
    )
    assert restored.status_code == 200, restored.text
    restored_body = restored.json()
    assert "reservation_hold_minutes" not in restored_body["overridden_keys"]
    assert get_settings().reservation_hold_minutes == initial_body["values"][
        "reservation_hold_minutes"
    ]
    assert any(
        item["key"] == "reservation_hold_minutes" and item["action"] == "cleared"
        for item in restored_body["history"]
    )
    with SessionLocal() as db:
        assert db.get(models.PlatformSetting, "reservation_hold_minutes") is None


def test_platform_secrets_are_encrypted_and_write_only(
    client: TestClient, admin_headers
):
    secrets = {
        "payments_provider": "stripe",
        "stripe_secret_key": "sk_test_51PlatformAdminSecret0001",
        "stripe_webhook_secret": "whsec_PlatformAdminWebhookSecret0001",
        "smtp_host": "smtp.example.test",
        "smtp_username": "mailer@example.test",
        "smtp_password": "SmtpSecret!Password2026",
    }
    response = client.patch(
        "/api/admin/platform-settings", headers=admin_headers, json=secrets
    )
    assert response.status_code == 200, response.text
    serialized = json.dumps(response.json())
    for secret in (
        secrets["stripe_secret_key"],
        secrets["stripe_webhook_secret"],
        secrets["smtp_password"],
    ):
        assert secret not in serialized
    body = response.json()
    assert body["secrets"]["stripe_secret_key"] == {
        "configured": True,
        "overridden": True,
    }
    assert body["secrets"]["stripe_webhook_secret"]["configured"] is True
    assert body["secrets"]["smtp_password"]["configured"] is True

    effective = get_settings()
    assert effective.payments_provider == "stripe"
    assert effective.stripe_secret_key == secrets["stripe_secret_key"]
    assert effective.stripe_webhook_secret == secrets["stripe_webhook_secret"]
    assert effective.smtp_password == secrets["smtp_password"]

    with SessionLocal() as db:
        stored = db.get(models.PlatformSetting, "stripe_secret_key")
        assert stored is not None
        assert stored.is_secret is True
        assert stored.value != secrets["stripe_secret_key"]
        assert "PlatformAdminSecret" not in (stored.value or "")
        assert platform_settings_service.decrypt_secret(stored.value or "") == secrets[
            "stripe_secret_key"
        ]
        audit_text = " ".join(
            f"{row.key} {row.action} {row.changed_by_email or ''}"
            for row in db.scalars(select(models.PlatformSettingAudit)).all()
        )
        assert "PlatformAdminSecret" not in audit_text
        assert "SmtpSecret" not in audit_text

    cleared = client.patch(
        "/api/admin/platform-settings",
        headers=admin_headers,
        json={
            "payments_provider": "manual",
            "clear_secrets": [
                "stripe_secret_key",
                "stripe_webhook_secret",
                "smtp_password",
            ],
        },
    )
    assert cleared.status_code == 200, cleared.text
    cleared_body = cleared.json()
    assert cleared_body["secrets"]["stripe_secret_key"]["overridden"] is False
    assert cleared_body["secrets"]["smtp_password"]["configured"] is False
    assert get_settings().payments_provider == "manual"
    assert get_settings().smtp_password == ""


def test_platform_settings_validation_and_reload(
    client: TestClient, admin_headers
):
    long_secret = "SENSITIVE_SECRET_START_" + "x" * 600
    overlong = client.patch(
        "/api/admin/platform-settings",
        headers=admin_headers,
        json={"stripe_secret_key": long_secret},
    )
    assert overlong.status_code == 422
    assert "SENSITIVE_SECRET_START_" not in overlong.text

    invalid_provider = client.patch(
        "/api/admin/platform-settings",
        headers=admin_headers,
        json={"payments_provider": "stripe"},
    )
    assert invalid_provider.status_code == 422
    assert invalid_provider.json()["code"] == "invalid_configuration"

    placeholder = client.patch(
        "/api/admin/platform-settings",
        headers=admin_headers,
        json={
            "payments_provider": "stripe",
            "stripe_secret_key": "CHANGE_ME_stripe_secret_key",
            "stripe_webhook_secret": "whsec_ValidWebhookSecret0001",
        },
    )
    assert placeholder.status_code == 422

    too_short_hold = client.patch(
        "/api/admin/platform-settings",
        headers=admin_headers,
        json={"reservation_hold_minutes": 5},
    )
    assert too_short_hold.status_code == 422

    saved = client.patch(
        "/api/admin/platform-settings",
        headers=admin_headers,
        json={
            "stripe_secret_key": "sk_test_51ReloadSecret0001",
            "stripe_webhook_secret": "whsec_ReloadWebhookSecret0001",
            "smtp_password": "ReloadSmtp!Secret2026",
        },
    )
    assert saved.status_code == 200, saved.text

    clear_runtime_overrides()
    assert get_settings().stripe_secret_key != "sk_test_51ReloadSecret0001"
    with SessionLocal() as db:
        platform_settings_service.load_runtime_overrides(db)
    reloaded = get_settings()
    assert reloaded.stripe_secret_key == "sk_test_51ReloadSecret0001"
    assert reloaded.stripe_webhook_secret == "whsec_ReloadWebhookSecret0001"
    assert reloaded.smtp_password == "ReloadSmtp!Secret2026"


def test_platform_settings_are_limited_to_platform_administrators(
    client: TestClient, admin_headers, customer_headers, retailer_headers
):
    for headers in (customer_headers, retailer_headers):
        assert client.get("/api/admin/platform-settings", headers=headers).status_code == 403
        assert (
            client.patch(
                "/api/admin/platform-settings",
                headers=headers,
                json={"reservation_hold_minutes": 45},
            ).status_code
            == 403
        )

    regular = _create_regular_admin(client, admin_headers, "regular.admin@example.com")
    regular_headers = regular["headers"]
    assert (
        client.get("/api/admin/platform-settings", headers=regular_headers).status_code
        == 403
    )
    assert (
        client.patch(
            "/api/admin/platform-settings",
            headers=regular_headers,
            json={"reservation_hold_minutes": 45},
        ).status_code
        == 403
    )

    denied_create = client.post(
        "/api/admin/users",
        headers=regular_headers,
        json={
            "email": "denied.platform@example.com",
            "full_name": "Denied Platform",
            "password": "StrongPass!2026",
            "role": "admin",
            "is_platform_admin": True,
        },
    )
    assert denied_create.status_code == 403
    assert denied_create.json()["code"] == "platform_admin_required"

    denied_grant = client.patch(
        f"/api/admin/users/{regular['user']['id']}",
        headers=regular_headers,
        json={"is_platform_admin": True},
    )
    assert denied_grant.status_code == 403

    platform_me = client.get("/api/auth/me", headers=admin_headers).json()
    denied_password_takeover = client.patch(
        f"/api/admin/users/{platform_me['id']}",
        headers=regular_headers,
        json={"password": "Takeover!Pass2026"},
    )
    assert denied_password_takeover.status_code == 403
    assert denied_password_takeover.json()["code"] == "platform_admin_protected"

    denied_demote_platform = client.patch(
        f"/api/admin/users/{platform_me['id']}",
        headers=regular_headers,
        json={"role": "customer"},
    )
    assert denied_demote_platform.status_code == 403

    granted = client.patch(
        f"/api/admin/users/{regular['user']['id']}",
        headers=admin_headers,
        json={"is_platform_admin": True},
    )
    assert granted.status_code == 200, granted.text
    assert granted.json()["is_platform_admin"] is True
    assert (
        client.get("/api/admin/platform-settings", headers=regular_headers).status_code
        == 200
    )

    admin_me = client.get("/api/auth/me", headers=admin_headers).json()
    self_remove = client.patch(
        f"/api/admin/users/{admin_me['id']}",
        headers=admin_headers,
        json={"is_platform_admin": False},
    )
    assert self_remove.status_code == 409
    assert self_remove.json()["code"] == "self_platform_admin"

    retailer_flagged = client.patch(
        f"/api/admin/users/{regular['user']['id']}",
        headers=admin_headers,
        json={"role": "customer", "is_platform_admin": True},
    )
    assert retailer_flagged.status_code == 422
    assert retailer_flagged.json()["code"] == "platform_admin_requires_admin"


def test_corrupt_stored_setting_falls_back_and_blocks_unrelated_updates(
    client: TestClient, admin_headers
):
    valid = client.patch(
        "/api/admin/platform-settings",
        headers=admin_headers,
        json={"reservation_hold_minutes": 50},
    )
    assert valid.status_code == 200, valid.text
    with SessionLocal() as db:
        db.add(
            models.PlatformSetting(
                key="stripe_secret_key",
                value="not-a-fernet-token",
                is_secret=True,
            )
        )
        db.commit()
        platform_settings_service.load_runtime_overrides(db)

    settings = get_settings()
    assert settings.reservation_hold_minutes != 50
    assert get_settings().stripe_secret_key != "not-a-fernet-token"

    state = client.get("/api/admin/platform-settings", headers=admin_headers)
    assert state.status_code == 200, state.text
    body = state.json()
    assert body["ignored_keys"] == ["stripe_secret_key"]
    assert body["overridden_keys"] == []
    assert body["secrets"]["stripe_secret_key"] == {
        "configured": False,
        "overridden": False,
    }

    blocked = client.patch(
        "/api/admin/platform-settings",
        headers=admin_headers,
        json={"reservation_hold_minutes": 55},
    )
    assert blocked.status_code == 409
    assert blocked.json()["code"] == "platform_settings_degraded"

    cleared = client.patch(
        "/api/admin/platform-settings",
        headers=admin_headers,
        json={"clear_secrets": ["stripe_secret_key"]},
    )
    assert cleared.status_code == 200, cleared.text
    cleared_body = cleared.json()
    assert cleared_body["ignored_keys"] == []
    assert "reservation_hold_minutes" in cleared_body["overridden_keys"]
    assert get_settings().reservation_hold_minutes == 50


def test_platform_settings_reject_conflicting_secret_update_and_clear(
    client: TestClient, admin_headers
):
    response = client.patch(
        "/api/admin/platform-settings",
        headers=admin_headers,
        json={
            "smtp_password": "Conflicting!Secret2026",
            "clear_secrets": ["smtp_password"],
        },
    )
    assert response.status_code == 422
    assert response.json()["code"] == "conflicting_update"
