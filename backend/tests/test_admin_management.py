import csv
import io

from fastapi.testclient import TestClient
from sqlalchemy import select

from app import models
from app.database import SessionLocal
from tests.helpers import (
    create_admin_user,
    find_offer,
    login_cookie_headers,
    refresh_with_cookie,
    reserve,
    retailer_location_id,
    search_offers,
)


def _users_by_email(client: TestClient, admin_headers) -> dict:
    response = client.get("/api/admin/users", headers=admin_headers)
    assert response.status_code == 200, response.text
    return {user["email"]: user for user in response.json()}


def test_admin_stores_crud_and_public_visibility(
    client: TestClient, admin_headers, customer_headers, retailer_headers
):
    listed = client.get("/api/admin/stores", headers=admin_headers)
    assert listed.status_code == 200
    stores = listed.json()
    assert len(stores) == 6
    assert all(store["is_active"] is True for store in stores)
    assert next(s for s in stores if s["slug"] == "westside-mississauga")["lot_count"] == 2

    created = client.post(
        "/api/admin/stores",
        headers=admin_headers,
        json={
            "store_name": "Capital Floors",
            "city": "Ottawa",
            "address": "100 Bank St, Ottawa, ON",
            "phone": "(613) 555-0100",
            "slug": "capital-floors-ottawa",
            "description": "Family owned flooring",
            "hours": "Mon-Sat 9-6",
        },
    )
    assert created.status_code == 201, created.text
    store = created.json()
    assert store["slug"] == "capital-floors-ottawa"
    assert store["description"] == "Family owned flooring"
    assert store["hours"] == "Mon-Sat 9-6"
    assert store["is_active"] is True
    assert store["lot_count"] == 0

    duplicate = client.post(
        "/api/admin/stores",
        headers=admin_headers,
        json={
            "store_name": "Another Store",
            "city": "Ottawa",
            "address": "200 Bank St, Ottawa, ON",
            "phone": "(613) 555-0101",
            "slug": "capital-floors-ottawa",
        },
    )
    assert duplicate.status_code == 409
    assert duplicate.json()["code"] == "slug_taken"

    auto_slug = client.post(
        "/api/admin/stores",
        headers=admin_headers,
        json={
            "store_name": "Auto Slugs",
            "city": "Kingston",
            "address": "1 King St, Kingston, ON",
            "phone": "(613) 555-0102",
        },
    )
    assert auto_slug.status_code == 201
    assert auto_slug.json()["slug"] == "auto-slugs-kingston"

    public_stores = client.get("/api/stores").json()
    assert "capital-floors-ottawa" in [s["slug"] for s in public_stores]
    meta = client.get("/api/meta").json()
    assert "Ottawa" in meta["cities"]
    public_detail = client.get("/api/stores/capital-floors-ottawa")
    assert public_detail.status_code == 200
    assert public_detail.json()["hours"] == "Mon-Sat 9-6"
    assert public_detail.json()["lots"] == []

    patched = client.patch(
        f"/api/admin/stores/{store['id']}",
        headers=admin_headers,
        json={"hours": "Mon-Fri 8-8", "description": "Now closed temporarily", "is_active": False},
    )
    assert patched.status_code == 200, patched.text
    assert patched.json()["is_active"] is False
    assert patched.json()["hours"] == "Mon-Fri 8-8"

    assert client.get("/api/stores/capital-floors-ottawa").status_code == 404
    meta_after = client.get("/api/meta").json()
    assert "Ottawa" not in meta_after["cities"]
    assert "Kingston" in meta_after["cities"]

    assert client.get("/api/admin/stores", headers=customer_headers).status_code == 403
    assert client.get("/api/admin/stores", headers=retailer_headers).status_code == 403
    assert (
        client.post(
            "/api/admin/stores",
            headers=retailer_headers,
            json={
                "store_name": "Nope",
                "city": "Ottawa",
                "address": "123 Nope St",
                "phone": "555-0103",
            },
        ).status_code
        == 403
    )
    assert (
        client.patch(
            "/api/admin/stores/99999", headers=admin_headers, json={"city": "Nowhere"}
        ).status_code
        == 404
    )


def test_admin_user_management_and_protections(client: TestClient, admin_headers):
    location_id = 1
    missing_location = create_admin_user(
        client, admin_headers, email="no.location@example.com", role="retailer"
    )
    assert missing_location.status_code == 422
    assert missing_location.json()["code"] == "location_required"

    bad_location = create_admin_user(
        client,
        admin_headers,
        email="bad.location@example.com",
        role="retailer",
        location_id=9999,
    )
    assert bad_location.status_code == 404

    created = create_admin_user(
        client,
        admin_headers,
        email="Retailer.One@Example.com",
        role="retailer",
        location_id=location_id,
        full_name="Retail One",
    )
    assert created.status_code == 201, created.text
    user = created.json()
    assert user["email"] == "retailer.one@example.com"
    assert user["role"] == "retailer"
    assert user["location"]["id"] == location_id
    assert user["is_active"] is True

    duplicate = create_admin_user(
        client, admin_headers, email="retailer.one@example.com", role="admin"
    )
    assert duplicate.status_code == 409

    weak = client.post(
        "/api/admin/users",
        headers=admin_headers,
        json={
            "email": "weak.admin@example.com",
            "full_name": "Weak Admin",
            "password": "password",
            "role": "admin",
        },
    )
    assert weak.status_code == 422

    invalid_role = client.post(
        "/api/admin/users",
        headers=admin_headers,
        json={
            "email": "customer.role@example.com",
            "full_name": "Customer Role",
            "password": "StrongPass!2026",
            "role": "customer",
        },
    )
    assert invalid_role.status_code == 422

    second_admin = create_admin_user(
        client, admin_headers, email="second.admin@example.com", role="admin"
    )
    assert second_admin.status_code == 201
    assert second_admin.json()["location"] is None

    headers, refresh = login_cookie_headers(
        client, "retailer.one@example.com", "StrongPass!2026"
    )
    assert headers and refresh
    me = client.get("/api/auth/me", headers=headers).json()
    assert me["full_name"] == "Retail One"
    assert me["location"]["id"] == location_id

    promoted = client.patch(
        f"/api/admin/users/{user['id']}",
        headers=admin_headers,
        json={"role": "admin", "full_name": "Retail Promoted", "phone": "(905) 555-0100"},
    )
    assert promoted.status_code == 200, promoted.text
    assert promoted.json()["role"] == "admin"
    assert promoted.json()["location"] is None
    assert promoted.json()["phone"] == "(905) 555-0100"
    stale_refresh = refresh_with_cookie(client, refresh)
    assert stale_refresh.status_code == 401

    back_to_retailer = client.patch(
        f"/api/admin/users/{user['id']}",
        headers=admin_headers,
        json={"role": "retailer", "location_id": location_id},
    )
    assert back_to_retailer.status_code == 200
    assert back_to_retailer.json()["location"]["id"] == location_id

    without_location = client.patch(
        f"/api/admin/users/{user['id']}",
        headers=admin_headers,
        json={"location_id": None},
    )
    assert without_location.status_code == 422
    assert without_location.json()["code"] == "location_required"

    users = _users_by_email(client, admin_headers)
    admin_user = users["admin@floorfinder.demo"]
    self_deactivate = client.patch(
        f"/api/admin/users/{admin_user['id']}",
        headers=admin_headers,
        json={"is_active": False},
    )
    assert self_deactivate.status_code == 409
    assert self_deactivate.json()["code"] == "self_deactivate"
    self_demote = client.patch(
        f"/api/admin/users/{admin_user['id']}",
        headers=admin_headers,
        json={"role": "customer"},
    )
    assert self_demote.status_code == 409
    assert self_demote.json()["code"] == "self_demote"

    refreshed_me = client.get("/api/auth/me", headers=headers)
    assert refreshed_me.status_code == 200
    assert refreshed_me.json()["role"] == "retailer"


def test_admin_user_updates_revoke_refresh_tokens(client: TestClient, admin_headers):
    created = create_admin_user(
        client,
        admin_headers,
        email="revoke.me@example.com",
        role="retailer",
        location_id=1,
    ).json()
    headers, refresh = login_cookie_headers(
        client, "revoke.me@example.com", "StrongPass!2026"
    )
    assert headers and refresh

    deactivated = client.patch(
        f"/api/admin/users/{created['id']}",
        headers=admin_headers,
        json={"is_active": False},
    )
    assert deactivated.status_code == 200
    assert deactivated.json()["is_active"] is False
    assert refresh_with_cookie(client, refresh).status_code == 401
    blocked_login = client.post(
        "/api/auth/login",
        data={"username": "revoke.me@example.com", "password": "StrongPass!2026"},
    )
    assert blocked_login.status_code == 401

    reactivated = client.patch(
        f"/api/admin/users/{created['id']}",
        headers=admin_headers,
        json={"is_active": True},
    )
    assert reactivated.status_code == 200
    assert refresh_with_cookie(client, refresh).status_code == 401

    headers2, refresh2 = login_cookie_headers(
        client, "revoke.me@example.com", "StrongPass!2026"
    )
    assert headers2 and refresh2
    password_changed = client.patch(
        f"/api/admin/users/{created['id']}",
        headers=admin_headers,
        json={"password": "BrandNewPass!2027"},
    )
    assert password_changed.status_code == 200
    assert refresh_with_cookie(client, refresh2).status_code == 401
    old_login = client.post(
        "/api/auth/login",
        data={"username": "revoke.me@example.com", "password": "StrongPass!2026"},
    )
    assert old_login.status_code == 401
    new_login = client.post(
        "/api/auth/login",
        data={"username": "revoke.me@example.com", "password": "BrandNewPass!2027"},
    )
    assert new_login.status_code == 200


def test_admin_reservation_ledger_filters_and_csv_export(
    client: TestClient, customer_headers, admin_headers
):
    natural = find_offer(client)
    first = reserve(client, natural["id"], headers=customer_headers).json()
    smoked = find_offer(client, "Smoked Walnut")
    second = reserve(client, smoked["id"], headers=customer_headers).json()
    client.post(
        f"/api/reservations/{second['reference']}/cancel", headers=customer_headers
    )

    ledger = client.get("/api/admin/reservations", headers=admin_headers)
    assert ledger.status_code == 200, ledger.text
    items = ledger.json()
    assert [item["reference"] for item in items] == [second["reference"], first["reference"]]
    first_item = next(item for item in items if item["reference"] == first["reference"])
    assert first_item["customer_email"] == "shopper@floorfinder.demo"
    assert first_item["payment_status"] == "not_required"
    assert first_item["status"] == "reserved"

    reserved_only = client.get(
        "/api/admin/reservations",
        headers=admin_headers,
        params={"status": "reserved"},
    ).json()
    assert [item["reference"] for item in reserved_only] == [first["reference"]]
    cancelled_only = client.get(
        "/api/admin/reservations",
        headers=admin_headers,
        params={"status": "cancelled"},
    ).json()
    assert [item["reference"] for item in cancelled_only] == [second["reference"]]
    not_required = client.get(
        "/api/admin/reservations",
        headers=admin_headers,
        params={"payment_status": "not_required"},
    ).json()
    assert len(not_required) == 2
    paid_only = client.get(
        "/api/admin/reservations",
        headers=admin_headers,
        params={"payment_status": "paid"},
    ).json()
    assert paid_only == []
    westside_only = client.get(
        "/api/admin/reservations",
        headers=admin_headers,
        params={"location_id": first["offer"]["location_id"]},
    ).json()
    assert [item["reference"] for item in westside_only] == [first["reference"]]
    assert (
        client.get(
            "/api/admin/reservations", headers=admin_headers, params={"status": "bogus"}
        ).status_code
        == 422
    )

    export = client.get("/api/admin/reservations/export", headers=admin_headers)
    assert export.status_code == 200, export.text
    assert export.headers["content-type"].startswith("text/csv")
    assert "attachment" in export.headers["content-disposition"]
    rows = list(csv.DictReader(io.StringIO(export.text)))
    assert [row["reference"] for row in rows] == [second["reference"], first["reference"]]
    assert rows[1]["customer_email"] == "shopper@floorfinder.demo"
    assert rows[1]["payment_status"] == "not_required"
    assert rows[1]["status"] == "reserved"

    filtered_export = client.get(
        "/api/admin/reservations/export",
        headers=admin_headers,
        params={"status": "reserved"},
    )
    filtered_rows = list(csv.DictReader(io.StringIO(filtered_export.text)))
    assert [row["reference"] for row in filtered_rows] == [first["reference"]]

    overview = client.get("/api/admin/overview", headers=admin_headers).json()
    assert overview["referrals"][0]["customer_email"] == "shopper@floorfinder.demo"
    assert overview["referrals"][0]["payment_status"] == "not_required"

    assert client.get("/api/admin/reservations", headers=customer_headers).status_code == 403
    assert (
        client.get("/api/admin/reservations/export", headers=customer_headers).status_code
        == 403
    )


def test_admin_csv_export_neutralizes_spreadsheet_formulas(
    client: TestClient, customer_headers, admin_headers
):
    offer = find_offer(client)
    created = reserve(client, offer["id"], headers=customer_headers)
    assert created.status_code == 201, created.text
    reference = created.json()["reference"]
    with SessionLocal() as db:
        reservation = db.scalar(
            select(models.Reservation).where(models.Reservation.reference == reference)
        )
        assert reservation is not None
        reservation.customer_name = "=HYPERLINK(\"https://evil.example\",\"x\")"
        db.commit()
    export = client.get("/api/admin/reservations/export", headers=admin_headers)
    assert export.status_code == 200
    rows = list(csv.DictReader(io.StringIO(export.text)))
    row = next(item for item in rows if item["reference"] == reference)
    assert row["customer_name"].startswith("'=HYPERLINK")


def test_inactive_store_hides_lots_everywhere(
    client: TestClient, customer_headers, admin_headers, retailer_headers
):
    stores = client.get("/api/stores").json()
    westside = next(s for s in stores if s["slug"] == "westside-mississauga")
    assert westside["lot_count"] == 2
    detail = client.get("/api/stores/westside-mississauga").json()
    assert len(detail["lots"]) == 2

    patched = client.patch(
        f"/api/admin/stores/{westside['id']}",
        headers=admin_headers,
        json={"is_active": False},
    )
    assert patched.status_code == 200
    assert client.get("/api/stores/westside-mississauga").status_code == 404
    search = search_offers(client).json()
    assert all(offer["store_name"] != "Westside Floors" or offer["city"] == "Brampton" for offer in search["offers"])
    assert "Coastal Oak" not in [
        offer["name"]
        for offer in search_offers(client, flooring_type="Vinyl plank").json()["offers"]
    ]
    meta = client.get("/api/meta").json()
    assert meta["location_count"] == 5
    assert meta["store_count"] == 3
    assert "westside-mississauga" not in [s["slug"] for s in meta["stores"]]

    offer = client.get("/api/stores/oak-grain-mississauga").json()["lots"][0]
    # The lot remains active in its own store; only inactive stores are hidden.
    assert offer["is_active"] is True
    inventory = client.get(
        f"/api/retailer/locations/{retailer_location_id(client, retailer_headers)}/inventory",
        headers=retailer_headers,
    )
    assert inventory.status_code == 200
