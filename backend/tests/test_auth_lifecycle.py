import hashlib
import re
from datetime import timedelta

from fastapi.testclient import TestClient
from sqlalchemy import select

from app import models
from app.database import SessionLocal
from app.services import utcnow
from tests.helpers import (
    login_cookie_headers,
    refresh_cookie_value,
    refresh_with_cookie,
    register_customer,
    set_cookie_header,
)


def _password_reset_token(message) -> str:
    match = re.search(r"token=([A-Za-z0-9_\-%]+)", message.body)
    assert match, message.body
    return match.group(1)


def test_login_and_register_set_refresh_cookie(
    client: TestClient, admin_headers
):
    login = client.post(
        "/api/auth/login",
        data={"username": "shopper@floorfinder.demo", "password": "FloorFinder!Demo2026"},
    )
    assert login.status_code == 200
    body = login.json()
    assert body["token_type"] == "bearer"
    assert body["expires_in"] == 900
    assert body["user"]["email"] == "shopper@floorfinder.demo"
    header = set_cookie_header(login)
    assert header.startswith("ff_refresh=")
    assert "HttpOnly" in header
    assert "Path=/api/auth" in header
    assert "samesite=lax" in header.lower()
    assert "Secure" not in header
    assert "Max-Age=1209600" in header
    assert refresh_cookie_value(login)

    registered = client.post(
        "/api/auth/register",
        json={
            "email": "cookie.customer@example.com",
            "full_name": "Cookie Customer",
            "password": "StrongPass!2026",
        },
    )
    assert registered.status_code == 201
    register_header = set_cookie_header(registered)
    assert register_header.startswith("ff_refresh=")
    assert "HttpOnly" in register_header
    assert "Path=/api/auth" in register_header
    assert registered.json()["user"]["phone"] is None


def test_refresh_rotation_reuse_revokes_family(client: TestClient):
    registered = register_customer(client, "rotate@example.com")
    assert registered["user"]["email"] == "rotate@example.com"
    cookie1 = registered["refresh_cookie"]
    assert cookie1

    first_refresh = refresh_with_cookie(client, cookie1)
    assert first_refresh.status_code == 200, first_refresh.text
    cookie2 = refresh_cookie_value(first_refresh)
    assert cookie2 and cookie2 != cookie1
    assert first_refresh.json()["user"]["email"] == "rotate@example.com"
    me = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {first_refresh.json()['access_token']}"},
    )
    assert me.status_code == 200

    second_refresh = refresh_with_cookie(client, cookie2)
    assert second_refresh.status_code == 200
    cookie3 = refresh_cookie_value(second_refresh)
    assert cookie3 and cookie3 not in {cookie1, cookie2}

    with SessionLocal() as db:
        records = db.scalars(select(models.RefreshToken)).all()
        assert len(records) == 3
        assert all(len(record.token_hash) == 64 for record in records)
        assert cookie3 not in {record.token_hash for record in records}
        assert hashlib.sha256(cookie1.encode()).hexdigest() in {
            record.token_hash for record in records
        }
        assert len({record.family_id for record in records}) == 1

    reused = refresh_with_cookie(client, cookie1)
    assert reused.status_code == 401
    assert reused.json()["code"] == "refresh_token_reused"

    family_after = refresh_with_cookie(client, cookie3)
    assert family_after.status_code == 401
    assert family_after.json()["code"] == "refresh_token_reused"

    with SessionLocal() as db:
        records = db.scalars(select(models.RefreshToken)).all()
        assert all(record.revoked_at is not None for record in records)


def test_refresh_rejects_missing_invalid_and_expired_tokens(client: TestClient):
    missing = client.post("/api/auth/refresh")
    assert missing.status_code == 401
    assert missing.json()["code"] == "invalid_refresh_token"
    bogus = refresh_with_cookie(client, "not-a-real-refresh-token")
    assert bogus.status_code == 401

    _headers, cookie = login_cookie_headers(
        client, "shopper@floorfinder.demo", "FloorFinder!Demo2026"
    )
    with SessionLocal() as db:
        record = db.scalar(
            select(models.RefreshToken).where(
                models.RefreshToken.token_hash == hashlib.sha256(cookie.encode()).hexdigest()
            )
        )
        assert record is not None
        record.expires_at = utcnow() - timedelta(minutes=1)
        db.commit()
    expired = refresh_with_cookie(client, cookie)
    assert expired.status_code == 401
    assert expired.json()["code"] == "invalid_refresh_token"


def test_logout_revokes_refresh_and_clears_cookie(client: TestClient):
    _headers, cookie = login_cookie_headers(
        client, "shopper@floorfinder.demo", "FloorFinder!Demo2026"
    )
    logout = client.post("/api/auth/logout", cookies={"ff_refresh": cookie})
    assert logout.status_code == 204
    header = set_cookie_header(logout)
    assert header.startswith("ff_refresh=")
    assert "Max-Age=0" in header or "expires=" in header.lower()
    assert "Path=/api/auth" in header

    after = refresh_with_cookie(client, cookie)
    assert after.status_code == 401
    again = client.post("/api/auth/logout")
    assert again.status_code == 204


def test_forgot_and_reset_password_lifecycle(
    client: TestClient, email_outbox
):
    register_customer(client, "reset.flow@example.com")
    _headers, cookie = login_cookie_headers(
        client, "reset.flow@example.com", "StrongPass!2026"
    )

    forgot = client.post(
        "/api/auth/forgot-password", json={"email": "reset.flow@example.com"}
    )
    assert forgot.status_code == 202
    generic_detail = forgot.json()["detail"]
    assert "If an account exists" in generic_detail
    assert len(email_outbox) == 1
    message = email_outbox[0]
    assert message.event == "password_reset"
    assert message.to == "reset.flow@example.com"
    assert message.sensitive is True
    assert "/reset-password?token=" in message.body
    token = _password_reset_token(message)

    with SessionLocal() as db:
        stored = db.scalars(select(models.PasswordResetToken)).all()
        assert len(stored) == 1
        assert stored[0].token_hash == hashlib.sha256(token.encode()).hexdigest()
        assert token not in stored[0].token_hash
        assert stored[0].used_at is None
        assert stored[0].expires_at > utcnow()

    unknown = client.post(
        "/api/auth/forgot-password", json={"email": "nobody@example.com"}
    )
    assert unknown.status_code == 202
    assert unknown.json()["detail"] == generic_detail
    assert len(email_outbox) == 1
    assert client.post(
        "/api/auth/forgot-password", json={"email": "not-an-email"}
    ).status_code == 422

    weak = client.post(
        "/api/auth/reset-password",
        json={"token": token, "new_password": "weakpassword"},
    )
    assert weak.status_code == 422

    wrong = client.post(
        "/api/auth/reset-password",
        json={"token": "a" * 40, "new_password": "BrandNew!Pass2027"},
    )
    assert wrong.status_code == 400
    assert wrong.json()["code"] == "invalid_reset_token"

    reset = client.post(
        "/api/auth/reset-password",
        json={"token": token, "new_password": "BrandNew!Pass2027"},
    )
    assert reset.status_code == 200, reset.text
    assert "reset" in reset.json()["detail"].lower()

    assert refresh_with_cookie(client, cookie).status_code == 401
    assert client.post(
        "/api/auth/login",
        data={"username": "reset.flow@example.com", "password": "StrongPass!2026"},
    ).status_code == 401
    new_login = client.post(
        "/api/auth/login",
        data={"username": "reset.flow@example.com", "password": "BrandNew!Pass2027"},
    )
    assert new_login.status_code == 200

    reused = client.post(
        "/api/auth/reset-password",
        json={"token": token, "new_password": "Another!Pass2028"},
    )
    assert reused.status_code == 400
    assert reused.json()["code"] == "invalid_reset_token"


def test_expired_password_reset_token_is_rejected(
    client: TestClient, email_outbox
):
    register_customer(client, "expired.reset@example.com")
    forgot = client.post(
        "/api/auth/forgot-password", json={"email": "expired.reset@example.com"}
    )
    assert forgot.status_code == 202
    token = _password_reset_token(email_outbox[0])
    with SessionLocal() as db:
        stored = db.scalar(select(models.PasswordResetToken))
        assert stored is not None
        stored.expires_at = utcnow() - timedelta(minutes=1)
        db.commit()
    expired = client.post(
        "/api/auth/reset-password",
        json={"token": token, "new_password": "BrandNew!Pass2027"},
    )
    assert expired.status_code == 400
    assert expired.json()["code"] == "invalid_reset_token"


def test_profile_update_and_phone(client: TestClient):
    registered = register_customer(client, "profile@example.com")
    headers = registered["headers"]
    updated = client.patch(
        "/api/auth/me",
        headers=headers,
        json={"full_name": "  Updated   Shopper ", "phone": "(905) 555-0199"},
    )
    assert updated.status_code == 200, updated.text
    assert updated.json()["full_name"] == "Updated Shopper"
    assert updated.json()["phone"] == "(905) 555-0199"

    fetched = client.get("/api/auth/me", headers=headers)
    assert fetched.status_code == 200
    assert fetched.json()["phone"] == "(905) 555-0199"

    cleared = client.patch("/api/auth/me", headers=headers, json={"phone": ""})
    assert cleared.status_code == 200
    assert cleared.json()["phone"] is None
    assert cleared.json()["full_name"] == "Updated Shopper"

    invalid_phone = client.patch(
        "/api/auth/me", headers=headers, json={"phone": "call me maybe"}
    )
    assert invalid_phone.status_code == 422
    blank_name = client.patch("/api/auth/me", headers=headers, json={"full_name": " "})
    assert blank_name.status_code == 422
    null_name = client.patch("/api/auth/me", headers=headers, json={"full_name": None})
    assert null_name.status_code == 422
    assert client.patch("/api/auth/me", json={"full_name": "No Auth"}).status_code == 401


def test_forgot_password_requests_are_rate_limited(client: TestClient):
    for index in range(10):
        response = client.post(
            "/api/auth/forgot-password",
            json={"email": f"rate-limit-{index}@example.com"},
        )
        assert response.status_code == 202, response.text
    blocked = client.post(
        "/api/auth/forgot-password",
        json={"email": "rate-limit-blocked@example.com"},
    )
    assert blocked.status_code == 429
    assert blocked.headers.get("retry-after")
