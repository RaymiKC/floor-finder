from datetime import timedelta

from fastapi.testclient import TestClient
from sqlalchemy import select

from app import models
from app.config import get_settings
from app.database import SessionLocal
from app.security import create_access_token
from tests.helpers import find_offer, register_customer, reserve


def test_openapi_and_swagger_expose_oauth2_security(client: TestClient):
    openapi = client.get("/openapi.json")
    assert openapi.status_code == 200
    spec = openapi.json()
    scheme = spec["components"]["securitySchemes"]["OAuth2PasswordBearer"]
    assert scheme["type"] == "oauth2"
    assert scheme["flows"]["password"]["tokenUrl"] == "/api/auth/login"
    assert scheme["flows"]["password"]["scopes"] == {}

    protected = [
        ("post", "/api/reservations"),
        ("get", "/api/reservations/{reference}"),
        ("post", "/api/reservations/{reference}/cancel"),
        ("get", "/api/retailer/locations"),
        ("get", "/api/retailer/locations/{location_id}/inventory"),
        ("put", "/api/retailer/lots/{lot_id}/stock"),
        ("post", "/api/retailer/lots/{lot_id}/sold-out"),
        ("post", "/api/retailer/reservations/{reference}/confirm"),
        ("get", "/api/admin/overview"),
        ("post", "/api/demo/reset"),
    ]
    for method, path in protected:
        operation = spec["paths"][path][method]
        assert "security" in operation, f"{method.upper()} {path} should require security"

    for method, path in [
        ("get", "/api/offers/search"),
        ("get", "/api/offers/{offer_id}"),
        ("get", "/api/meta"),
    ]:
        assert "security" not in spec["paths"][path][method]

    docs = client.get("/docs")
    assert docs.status_code == 200
    assert "swagger-ui" in docs.text.lower()


def test_demo_accounts_login_and_me(client: TestClient):
    password = get_settings().demo_user_password
    expectations = {
        "shopper@floorfinder.demo": ("customer", None),
        "retailer@floorfinder.demo": ("retailer", "Westside Floors"),
        "admin@floorfinder.demo": ("admin", None),
    }
    for email, (role, store_name) in expectations.items():
        login = client.post(
            "/api/auth/login", data={"username": email, "password": password}
        )
        assert login.status_code == 200, login.text
        body = login.json()
        assert body["token_type"] == "bearer"
        assert body["expires_in"] > 0
        assert body["user"]["email"] == email
        assert body["user"]["role"] == role
        if store_name:
            assert body["user"]["location"]["store_name"] == store_name
        else:
            assert body["user"]["location"] is None

        me = client.get(
            "/api/auth/me",
            headers={"Authorization": f"Bearer {body['access_token']}"},
        )
        assert me.status_code == 200
        assert me.json()["email"] == email


def test_register_creates_customer_with_hashed_password(client: TestClient):
    registered = register_customer(
        client,
        "New.Shopper@Example.com",
        password="Str0ng!Passw0rd",
        full_name="  New   Shopper  ",
    )
    user = registered["user"]
    assert user["email"] == "new.shopper@example.com"
    assert user["full_name"] == "New Shopper"
    assert user["role"] == "customer"
    assert user["location"] is None

    me = client.get("/api/auth/me", headers=registered["headers"])
    assert me.status_code == 200
    assert me.json()["email"] == "new.shopper@example.com"

    with SessionLocal() as db:
        stored = db.scalar(
            select(models.User).where(models.User.email == "new.shopper@example.com")
        )
        assert stored is not None
        assert stored.hashed_password != "Str0ng!Passw0rd"
        assert stored.hashed_password.startswith("$argon2")

    duplicate = client.post(
        "/api/auth/register",
        json={
            "email": "NEW.SHOPPER@example.com",
            "full_name": "Another Name",
            "password": "An0ther!Passw0rd",
        },
    )
    assert duplicate.status_code == 409

    weak = client.post(
        "/api/auth/register",
        json={
            "email": "weak@example.com",
            "full_name": "Weak Password",
            "password": "password",
        },
    )
    assert weak.status_code == 422


def test_protected_endpoints_require_valid_tokens(client: TestClient):
    protected_requests = [
        ("get", "/api/auth/me", None),
        ("post", "/api/reservations", {"offer_id": 1, "area_sqft": 500, "waste_percent": 10}),
        ("get", "/api/reservations/FF-10245", None),
        ("get", "/api/retailer/locations", None),
        ("get", "/api/admin/overview", None),
        ("post", "/api/demo/reset", None),
    ]
    for method, path, body in protected_requests:
        kwargs = {"json": body} if body is not None else {}
        response = client.request(method, path, **kwargs)
        assert response.status_code == 401, f"{method.upper()} {path} should return 401"
        assert response.headers.get("www-authenticate") == "Bearer"

    invalid = {"Authorization": "Bearer definitely-not-a-jwt"}
    assert client.get("/api/auth/me", headers=invalid).status_code == 401

    user_id = client.post(
        "/api/auth/login",
        data={
            "username": "shopper@floorfinder.demo",
            "password": get_settings().demo_user_password,
        },
    ).json()["user"]["id"]
    expired_token, _ = create_access_token(
        user_id, "customer", expires_delta=timedelta(seconds=-5)
    )
    expired = client.get(
        "/api/auth/me", headers={"Authorization": f"Bearer {expired_token}"}
    )
    assert expired.status_code == 401


def test_role_boundaries_are_enforced(
    client: TestClient,
    customer_headers,
    retailer_headers,
    admin_headers,
):
    assert client.get("/api/admin/overview", headers=customer_headers).status_code == 403
    assert client.get("/api/admin/overview", headers=retailer_headers).status_code == 403
    assert client.get("/api/retailer/locations", headers=customer_headers).status_code == 403
    assert client.get("/api/retailer/locations", headers=admin_headers).status_code == 403

    offer = find_offer(client)
    customer_reserving = reserve(client, offer["id"], headers=retailer_headers)
    assert customer_reserving.status_code == 403
    admin_reserving = reserve(client, offer["id"], headers=admin_headers)
    assert admin_reserving.status_code == 403

    assert client.post("/api/demo/reset", headers=customer_headers).status_code == 403
    assert client.post("/api/demo/reset", headers=retailer_headers).status_code == 403


def test_reservation_access_is_scoped_to_owner_and_store(
    client: TestClient, customer_headers, retailer_headers, admin_headers
):
    offer = find_offer(client)
    created = reserve(client, offer["id"], headers=customer_headers)
    assert created.status_code == 201

    other_customer = register_customer(client, "other.shopper@example.com")
    assert (
        client.get(
            "/api/reservations/FF-10245", headers=other_customer["headers"]
        ).status_code
        == 404
    )
    assert (
        client.post(
            "/api/reservations/FF-10245/cancel", headers=other_customer["headers"]
        ).status_code
        == 404
    )

    # The assigned retailer and an admin can view the pickup pass.
    assert (
        client.get(
            "/api/reservations/FF-10245", headers=retailer_headers
        ).status_code
        == 200
    )
    assert (
        client.get("/api/reservations/FF-10245", headers=admin_headers).status_code
        == 200
    )
    # Admin cannot cancel on behalf of the customer through the customer endpoint.
    assert (
        client.post(
            "/api/reservations/FF-10245/cancel", headers=admin_headers
        ).status_code
        == 403
    )


def test_login_rate_limit_returns_429(client: TestClient):
    email = "shopper@floorfinder.demo"
    for _ in range(5):
        response = client.post(
            "/api/auth/login", data={"username": email, "password": "Wrong!Password1"}
        )
        assert response.status_code == 401
        assert response.json()["detail"] == "Incorrect email or password."

    blocked = client.post(
        "/api/auth/login",
        data={"username": email, "password": get_settings().demo_user_password},
    )
    assert blocked.status_code == 429
    assert int(blocked.headers["retry-after"]) > 0


def test_inactive_user_cannot_login(client: TestClient):
    register_customer(client, "inactive@example.com")
    with SessionLocal() as db:
        user = db.scalar(
            select(models.User).where(models.User.email == "inactive@example.com")
        )
        assert user is not None
        user.is_active = False
        db.commit()

    response = client.post(
        "/api/auth/login",
        data={"username": "inactive@example.com", "password": "StrongPass!2026"},
    )
    assert response.status_code == 401
    assert response.json()["detail"] == "Incorrect email or password."


def test_register_rate_limit_returns_429(client: TestClient):
    for index in range(10):
        response = client.post(
            "/api/auth/register",
            json={
                "email": f"burst{index}@example.com",
                "full_name": "Burst User",
                "password": "StrongPass!2026",
            },
        )
        assert response.status_code == 201, response.text

    blocked = client.post(
        "/api/auth/register",
        json={
            "email": "burst-overflow@example.com",
            "full_name": "Burst User",
            "password": "StrongPass!2026",
        },
    )
    assert blocked.status_code == 429
    assert int(blocked.headers["retry-after"]) > 0


def test_security_headers_are_present(client: TestClient):
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["x-frame-options"] == "DENY"
    assert response.headers["referrer-policy"] == "no-referrer"
    assert "camera=()" in response.headers["permissions-policy"]
    assert response.headers["cross-origin-opener-policy"] == "same-origin"
    assert response.headers["cache-control"] == "no-store"
