from fastapi.testclient import TestClient

from app import services
from app.services import PICKUP_CODE_ALPHABET, pickup_qr_payload
from tests.helpers import (
    build_stripe_event,
    create_admin_user,
    find_offer,
    login_cookie_headers,
    post_stripe_webhook,
    reserve,
    retailer_location_id,
)


def _reserve_manual(client: TestClient, headers) -> dict:
    offer = find_offer(client)
    response = reserve(client, offer["id"], headers=headers)
    assert response.status_code == 201, response.text
    return response.json()


def test_pickup_code_alphabet_and_qr_payload():
    codes = {services.generate_pickup_code() for _ in range(200)}
    assert len(codes) > 190
    for code in codes:
        assert len(code) == 8
        assert code.isupper() or code.isdigit()
        assert all(char in PICKUP_CODE_ALPHABET for char in code)
        assert not any(char in code for char in "0O1I")
    assert pickup_qr_payload("FF-10245", "ABCDEFGH") == "floorfinder-pickup:FF-10245:ABCDEFGH"


def test_pickup_views_hide_code_from_retailer(
    client: TestClient, customer_headers, retailer_headers, admin_headers
):
    created = _reserve_manual(client, customer_headers)
    reference = created["reference"]
    code = created["pickup_code"]

    customer_view = client.get(f"/api/reservations/{reference}", headers=customer_headers)
    assert customer_view.status_code == 200
    assert customer_view.json()["pickup_code"] == code
    assert customer_view.json()["qr_payload"] == f"floorfinder-pickup:{reference}:{code}"
    assert customer_view.json()["qr_code_svg"].startswith("data:image/svg+xml")

    admin_view = client.get(f"/api/reservations/{reference}", headers=admin_headers)
    assert admin_view.status_code == 200
    assert admin_view.json()["pickup_code"] == code
    assert admin_view.json()["qr_code_svg"].startswith("data:image/svg+xml")

    retailer_view = client.get(f"/api/reservations/{reference}", headers=retailer_headers)
    assert retailer_view.status_code == 200
    assert retailer_view.json()["pickup_code"] is None
    assert retailer_view.json()["qr_payload"] is None
    assert retailer_view.json()["qr_code_svg"] is None

    location_id = retailer_location_id(client, retailer_headers)
    inventory = client.get(
        f"/api/retailer/locations/{location_id}/inventory", headers=retailer_headers
    ).json()
    reservation = inventory["reservations"][0]
    assert reservation["pickup_code"] is None
    assert reservation["qr_payload"] is None
    assert reservation["qr_code_svg"] is None


def test_pickup_by_code_is_store_scoped_and_idempotent(
    client: TestClient, customer_headers, retailer_headers
):
    created = _reserve_manual(client, customer_headers)
    reference = created["reference"]
    code = created["pickup_code"]

    wrong = client.post(
        "/api/retailer/pickups/confirm",
        headers=retailer_headers,
        json={"pickup_code": "ZZZZZZZZ"},
    )
    assert wrong.status_code == 404

    confirmed = client.post(
        "/api/retailer/pickups/confirm",
        headers=retailer_headers,
        json={"pickup_code": code.lower()},
    )
    assert confirmed.status_code == 200, confirmed.text
    body = confirmed.json()
    assert body["reservation"]["reference"] == reference
    assert body["reservation"]["status"] == "completed"
    assert body["reservation"]["pickup_verified_at"] is not None
    assert body["reservation"]["pickup_code"] is None
    assert body["reservation"]["qr_code_svg"] is None
    assert body["lot"]["on_hand_boxes"] == 8
    assert body["lot"]["held_boxes"] == 0

    retry = client.post(
        "/api/retailer/pickups/confirm",
        headers=retailer_headers,
        json={"pickup_code": code},
    )
    assert retry.status_code == 200
    assert retry.json()["reservation"]["completed_at"] == body["reservation"]["completed_at"]
    assert retry.json()["lot"]["on_hand_boxes"] == 8

    overview = client.get(
        "/api/admin/overview",
        headers=login_cookie_headers(
            client, "admin@floorfinder.demo", "FloorFinder!Demo2026"
        )[0],
    ).json()
    assert overview["metrics"]["commission_earned"] == 110.0


def test_reference_confirm_rejects_wrong_pickup_code(
    client: TestClient, customer_headers, retailer_headers
):
    created = _reserve_manual(client, customer_headers)
    reference = created["reference"]
    wrong = client.post(
        f"/api/retailer/reservations/{reference}/confirm",
        headers=retailer_headers,
        json={"pickup_code": "WRONG123"},
    )
    assert wrong.status_code == 403
    assert wrong.json()["code"] == "invalid_pickup_code"

    unchanged = client.get(
        f"/api/reservations/{reference}", headers=customer_headers
    ).json()
    assert unchanged["status"] == "reserved"

    missing_body = client.post(
        f"/api/retailer/reservations/{reference}/confirm", headers=retailer_headers
    )
    assert missing_body.status_code == 422

    good = client.post(
        f"/api/retailer/reservations/{reference}/confirm",
        headers=retailer_headers,
        json={"pickup_code": created["pickup_code"]},
    )
    assert good.status_code == 200, good.text
    assert good.json()["reservation"]["status"] == "completed"


def test_pending_payment_blocks_pickup_until_paid(
    client: TestClient, fake_provider, customer_headers, retailer_headers
):
    offer = find_offer(client)
    created = reserve(client, offer["id"], headers=customer_headers).json()
    reference = created["reference"]
    code = created["pickup_code"]

    by_code = client.post(
        "/api/retailer/pickups/confirm",
        headers=retailer_headers,
        json={"pickup_code": code},
    )
    assert by_code.status_code == 409
    assert by_code.json()["code"] == "payment_pending"

    by_reference = client.post(
        f"/api/retailer/reservations/{reference}/confirm",
        headers=retailer_headers,
        json={"pickup_code": code},
    )
    assert by_reference.status_code == 409
    assert by_reference.json()["code"] == "payment_pending"

    session_id = fake_provider.create_calls[0]["session_id"]
    post_stripe_webhook(
        client,
        build_stripe_event(
            "checkout.session.completed",
            {"id": session_id, "client_reference_id": reference, "payment_intent": "pi_pickup"},
        ),
    )
    paid = client.post(
        "/api/retailer/pickups/confirm",
        headers=retailer_headers,
        json={"pickup_code": code},
    )
    assert paid.status_code == 200, paid.text
    assert paid.json()["reservation"]["status"] == "completed"
    assert paid.json()["reservation"]["payment_status"] == "paid"


def test_retailer_cannot_confirm_another_store_pickup(
    client: TestClient, customer_headers, retailer_headers, admin_headers
):
    oak_store = client.get("/api/stores/oak-grain-mississauga").json()
    other_user = create_admin_user(
        client,
        admin_headers,
        email="oak.retailer@example.com",
        role="retailer",
        location_id=oak_store["id"],
    )
    assert other_user.status_code == 201, other_user.text
    other_headers, refresh = login_cookie_headers(
        client, "oak.retailer@example.com", "StrongPass!2026"
    )
    assert other_headers
    assert refresh

    created = _reserve_manual(client, customer_headers)
    reference = created["reference"]
    code = created["pickup_code"]

    by_code = client.post(
        "/api/retailer/pickups/confirm",
        headers=other_headers,
        json={"pickup_code": code},
    )
    assert by_code.status_code == 404

    by_reference = client.post(
        f"/api/retailer/reservations/{reference}/confirm",
        headers=other_headers,
        json={"pickup_code": code},
    )
    assert by_reference.status_code == 404

    own_ok = client.post(
        f"/api/retailer/reservations/{reference}/confirm",
        headers=retailer_headers,
        json={"pickup_code": code},
    )
    assert own_ok.status_code == 200


def test_cancelled_and_expired_reservations_cannot_be_picked_up(
    client: TestClient, fake_provider, customer_headers, retailer_headers
):
    manual = _reserve_manual(client, customer_headers)
    client.post(
        f"/api/reservations/{manual['reference']}/cancel", headers=customer_headers
    )
    cancelled = client.post(
        "/api/retailer/pickups/confirm",
        headers=retailer_headers,
        json={"pickup_code": manual["pickup_code"]},
    )
    assert cancelled.status_code == 409
    assert cancelled.json()["code"] == "reservation_cancelled"

    offer = find_offer(client)
    stripe_created = reserve(client, offer["id"], headers=customer_headers).json()
    session_id = fake_provider.create_calls[-1]["session_id"]
    expired_event = post_stripe_webhook(
        client,
        build_stripe_event("checkout.session.expired", {"id": session_id}),
    )
    assert expired_event.status_code == 200, expired_event.text
    expired = client.post(
        "/api/retailer/pickups/confirm",
        headers=retailer_headers,
        json={"pickup_code": stripe_created["pickup_code"]},
    )
    assert expired.status_code == 409
    assert expired.json()["code"] == "reservation_expired"


def test_pickup_codes_are_unique(client: TestClient, customer_headers):
    first = _reserve_manual(client, customer_headers)
    other_offer = find_offer(client, "Smoked Walnut")
    second = reserve(client, other_offer["id"], headers=customer_headers).json()
    assert first["pickup_code"] != second["pickup_code"]
