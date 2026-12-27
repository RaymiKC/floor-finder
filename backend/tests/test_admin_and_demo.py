from fastapi.testclient import TestClient

from tests.helpers import find_offer, reserve, search_offers


def _overview(client: TestClient, admin_headers) -> dict:
    response = client.get("/api/admin/overview", headers=admin_headers)
    assert response.status_code == 200, response.text
    return response.json()


def test_admin_overview_starts_empty(client: TestClient, admin_headers):
    overview = _overview(client, admin_headers)
    assert overview["metrics"] == {
        "total_reservations": 0,
        "active_reservations": 0,
        "completed_count": 0,
        "cancelled_count": 0,
        "completed_sales_total": 0.0,
        "commission_earned": 0.0,
        "pending_commission": 0.0,
    }
    assert overview["referrals"] == []
    assert overview["commission_rate"] == 0.05
    assert overview["currency"] == "CAD"


def test_admin_tracks_reserved_then_completed_once(
    client: TestClient, customer_headers, retailer_headers, admin_headers
):
    natural = find_offer(client)
    created = reserve(client, natural["id"], headers=customer_headers).json()
    pickup_code = created["pickup_code"]

    reserved = _overview(client, admin_headers)
    assert reserved["metrics"]["total_reservations"] == 1
    assert reserved["metrics"]["active_reservations"] == 1
    assert reserved["metrics"]["completed_sales_total"] == 0.0
    assert reserved["metrics"]["commission_earned"] == 0.0
    assert reserved["metrics"]["pending_commission"] == 110.0

    referral = reserved["referrals"][0]
    assert referral["reference"] == "FF-10245"
    assert referral["status"] == "reserved"
    assert referral["commission_state"] == "pending"
    assert referral["customer_name"] == "Daniela T."
    assert referral["offer_name"] == "Natural Oak"
    assert referral["store_name"] == "Westside Floors"
    assert referral["city"] == "Mississauga"
    assert referral["quantity_boxes"] == 22
    assert referral["project_total"] == 2200.0
    assert referral["deposit_amount"] == 110.0
    assert referral["commission_amount"] == 110.0
    assert referral["completed_at"] is None

    confirm = client.post(
        "/api/retailer/reservations/FF-10245/confirm",
        headers=retailer_headers,
        json={"pickup_code": pickup_code},
    )
    assert confirm.status_code == 200, confirm.text

    completed = _overview(client, admin_headers)
    assert completed["metrics"]["active_reservations"] == 0
    assert completed["metrics"]["completed_count"] == 1
    assert completed["metrics"]["completed_sales_total"] == 2200.0
    assert completed["metrics"]["commission_earned"] == 110.0
    assert completed["metrics"]["pending_commission"] == 0.0
    referral = completed["referrals"][0]
    assert referral["status"] == "completed"
    assert referral["commission_state"] == "earned"
    assert referral["commission_amount"] == 110.0
    assert referral["completed_at"] is not None

    # Re-confirming the same pickup must never count the commission twice.
    again = client.post(
        "/api/retailer/reservations/FF-10245/confirm",
        headers=retailer_headers,
        json={"pickup_code": pickup_code},
    )
    assert again.status_code == 200
    reconfirmed = _overview(client, admin_headers)
    assert reconfirmed["metrics"]["commission_earned"] == 110.0
    assert reconfirmed["metrics"]["completed_sales_total"] == 2200.0
    assert len(reconfirmed["referrals"]) == 1


def test_admin_voids_commission_for_cancelled_reservation(
    client: TestClient, customer_headers, admin_headers
):
    natural = find_offer(client)
    reserve(client, natural["id"], headers=customer_headers)
    assert (
        client.post(
            "/api/reservations/FF-10245/cancel", headers=customer_headers
        ).status_code
        == 200
    )

    overview = _overview(client, admin_headers)
    assert overview["metrics"]["total_reservations"] == 1
    assert overview["metrics"]["active_reservations"] == 0
    assert overview["metrics"]["cancelled_count"] == 1
    assert overview["metrics"]["commission_earned"] == 0.0
    assert overview["metrics"]["pending_commission"] == 0.0
    referral = overview["referrals"][0]
    assert referral["status"] == "cancelled"
    assert referral["commission_state"] == "void"
    assert referral["commission_amount"] == 0.0


def test_admin_combines_multiple_referrals_with_rounding(
    client: TestClient, customer_headers, retailer_headers, admin_headers
):
    natural = find_offer(client)
    smoked = find_offer(client, "Smoked Walnut")
    first = reserve(client, natural["id"], headers=customer_headers).json()
    assert first["reference"] == "FF-10245"
    second = reserve(client, smoked["id"], headers=customer_headers).json()
    assert second["reference"] == "FF-10246"
    assert second["project_total"] == 2557.5
    assert second["deposit_amount"] == 127.88
    assert second["balance_amount"] == 2429.62

    assert (
        client.post(
            "/api/retailer/reservations/FF-10245/confirm",
            headers=retailer_headers,
            json={"pickup_code": first["pickup_code"]},
        ).status_code
        == 200
    )
    overview = _overview(client, admin_headers)
    assert overview["metrics"]["total_reservations"] == 2
    assert overview["metrics"]["active_reservations"] == 1
    assert overview["metrics"]["completed_count"] == 1
    assert overview["metrics"]["completed_sales_total"] == 2200.0
    assert overview["metrics"]["commission_earned"] == 110.0
    assert overview["metrics"]["pending_commission"] == 127.88
    assert [r["reference"] for r in overview["referrals"]] == ["FF-10246", "FF-10245"]


def test_reset_restores_stock_references_and_admin_state(
    client: TestClient, customer_headers, retailer_headers, admin_headers
):
    natural = find_offer(client)
    created = reserve(client, natural["id"], headers=customer_headers).json()
    assert (
        client.put(
            f"/api/retailer/lots/{natural['id']}/stock",
            headers=retailer_headers,
            json={"on_hand_boxes": 27},
        ).status_code
        == 200
    )
    assert (
        client.post(
            "/api/retailer/reservations/FF-10245/confirm",
            headers=retailer_headers,
            json={"pickup_code": created["pickup_code"]},
        ).status_code
        == 200
    )

    reset = client.post("/api/demo/reset", headers=admin_headers)
    assert reset.status_code == 200
    assert reset.json() == {"ok": True}

    refreshed = search_offers(client).json()
    refreshed_natural = next(o for o in refreshed["offers"] if o["name"] == "Natural Oak")
    assert refreshed_natural["on_hand_boxes"] == 30
    assert refreshed_natural["held_boxes"] == 0
    assert refreshed_natural["available_boxes"] == 30

    overview = _overview(client, admin_headers)
    assert overview["referrals"] == []
    assert overview["metrics"]["total_reservations"] == 0

    again = reserve(client, natural["id"], headers=customer_headers)
    assert again.status_code == 201
    assert again.json()["reference"] == "FF-10245"
