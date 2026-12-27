from fastapi.testclient import TestClient

from tests.helpers import find_offer, reserve, retailer_location_id, search_offers


def _natural_oak_lot(inventory: dict) -> dict:
    return next(lot for lot in inventory["lots"] if lot["name"] == "Natural Oak")


def test_retailer_locations_are_scoped_to_assigned_store(
    client: TestClient, retailer_headers
):
    locations = client.get("/api/retailer/locations", headers=retailer_headers)
    assert locations.status_code == 200
    body = locations.json()
    assert len(body) == 1
    assert body[0]["store_name"] == "Westside Floors"
    assert body[0]["city"] == "Mississauga"


def test_inventory_reflects_active_hold(
    client: TestClient, customer_headers, retailer_headers
):
    westside_id = retailer_location_id(client, retailer_headers)

    before = client.get(
        f"/api/retailer/locations/{westside_id}/inventory", headers=retailer_headers
    ).json()
    assert before["location"]["store_name"] == "Westside Floors"
    assert before["location"]["city"] == "Mississauga"
    assert [lot["name"] for lot in before["lots"]] == ["Natural Oak", "Coastal Oak"]
    assert before["reservations"] == []
    natural = _natural_oak_lot(before)
    assert (natural["on_hand_boxes"], natural["held_boxes"], natural["available_boxes"]) == (
        30,
        0,
        30,
    )

    created = reserve(
        client, find_offer(client)["id"], headers=customer_headers
    ).json()
    after = client.get(
        f"/api/retailer/locations/{westside_id}/inventory", headers=retailer_headers
    ).json()
    natural = _natural_oak_lot(after)
    assert (natural["on_hand_boxes"], natural["held_boxes"], natural["available_boxes"]) == (
        30,
        22,
        8,
    )
    assert after["reservations"][0]["reference"] == created["reference"]
    assert after["reservations"][0]["status"] == "reserved"


def test_edit_quantity_protects_held_boxes(
    client: TestClient, customer_headers, retailer_headers
):
    natural = find_offer(client)
    reserve(client, natural["id"], headers=customer_headers)

    blocked = client.put(
        f"/api/retailer/lots/{natural['id']}/stock",
        headers=retailer_headers,
        json={"on_hand_boxes": 21},
    )
    assert blocked.status_code == 409
    assert blocked.json()["code"] == "held_stock_protected"
    assert "22" in blocked.json()["detail"]

    unchanged = client.get(
        f"/api/offers/{natural['id']}",
        params={"area_sqft": 500, "waste_percent": 10},
    ).json()
    assert unchanged["on_hand_boxes"] == 30

    updated = client.put(
        f"/api/retailer/lots/{natural['id']}/stock",
        headers=retailer_headers,
        json={"on_hand_boxes": 24},
    )
    assert updated.status_code == 200
    lot = updated.json()
    assert (lot["on_hand_boxes"], lot["held_boxes"], lot["available_boxes"]) == (24, 22, 2)

    assert (
        client.put(
            f"/api/retailer/lots/{natural['id']}/stock",
            headers=retailer_headers,
            json={"on_hand_boxes": -1},
        ).status_code
        == 422
    )


def test_mark_sold_out_keeps_holds_protected(
    client: TestClient, customer_headers, retailer_headers
):
    natural = find_offer(client)
    reserve(client, natural["id"], headers=customer_headers)

    response = client.post(
        f"/api/retailer/lots/{natural['id']}/sold-out", headers=retailer_headers
    )
    assert response.status_code == 200
    lot = response.json()
    assert (lot["on_hand_boxes"], lot["held_boxes"], lot["available_boxes"]) == (22, 22, 0)

    tiny = search_offers(client, area_sqft=1, waste_percent=0).json()
    assert "Natural Oak" not in [offer["name"] for offer in tiny["offers"]]

    coastal = find_offer(client, "Coastal Oak", flooring_type="Vinyl plank")
    no_hold_sold_out = client.post(
        f"/api/retailer/lots/{coastal['id']}/sold-out", headers=retailer_headers
    )
    assert no_hold_sold_out.status_code == 200
    assert no_hold_sold_out.json()["on_hand_boxes"] == 0
    assert no_hold_sold_out.json()["available_boxes"] == 0


def test_confirm_sale_releases_hold_and_is_idempotent(
    client: TestClient, customer_headers, retailer_headers
):
    natural = find_offer(client)
    created = reserve(client, natural["id"], headers=customer_headers).json()
    pickup_code = created["pickup_code"]
    assert pickup_code

    first = client.post(
        "/api/retailer/reservations/FF-10245/confirm",
        headers=retailer_headers,
        json={"pickup_code": pickup_code},
    )
    assert first.status_code == 200, first.text
    body = first.json()
    assert body["reservation"]["status"] == "completed"
    assert body["reservation"]["completed_at"] is not None
    assert body["reservation"]["pickup_code"] is None
    assert body["reservation"]["qr_code_svg"] is None
    assert (body["lot"]["on_hand_boxes"], body["lot"]["held_boxes"], body["lot"]["available_boxes"]) == (
        8,
        0,
        8,
    )

    second = client.post(
        "/api/retailer/reservations/FF-10245/confirm",
        headers=retailer_headers,
        json={"pickup_code": pickup_code},
    )
    assert second.status_code == 200, second.text
    again = second.json()
    assert again["reservation"]["status"] == "completed"
    assert again["reservation"]["completed_at"] == body["reservation"]["completed_at"]
    assert (again["lot"]["on_hand_boxes"], again["lot"]["held_boxes"], again["lot"]["available_boxes"]) == (
        8,
        0,
        8,
    )

    westside_id = retailer_location_id(client, retailer_headers)
    inventory = client.get(
        f"/api/retailer/locations/{westside_id}/inventory", headers=retailer_headers
    ).json()
    lot = _natural_oak_lot(inventory)
    assert (lot["on_hand_boxes"], lot["held_boxes"], lot["available_boxes"]) == (8, 0, 8)
    assert inventory["reservations"][0]["status"] == "completed"


def test_cancelled_reservation_cannot_be_confirmed(
    client: TestClient, customer_headers, retailer_headers
):
    natural = find_offer(client)
    created = reserve(client, natural["id"], headers=customer_headers).json()
    assert (
        client.post(
            "/api/reservations/FF-10245/cancel", headers=customer_headers
        ).status_code
        == 200
    )

    response = client.post(
        "/api/retailer/reservations/FF-10245/confirm",
        headers=retailer_headers,
        json={"pickup_code": created["pickup_code"]},
    )
    assert response.status_code == 409
    assert response.json()["code"] == "reservation_cancelled"

    quote = client.get(
        f"/api/offers/{natural['id']}",
        params={"area_sqft": 500, "waste_percent": 10},
    ).json()
    assert (quote["on_hand_boxes"], quote["held_boxes"], quote["available_boxes"]) == (30, 0, 30)


def test_retailer_cannot_touch_another_store(client: TestClient, retailer_headers):
    # Lot 2 belongs to Oak & Grain, a different store.
    other_lot = find_offer(client, "Smoked Walnut")
    assert (
        client.put(
            f"/api/retailer/lots/{other_lot['id']}/stock",
            headers=retailer_headers,
            json={"on_hand_boxes": 99},
        ).status_code
        == 404
    )
    assert (
        client.post(
            f"/api/retailer/lots/{other_lot['id']}/sold-out", headers=retailer_headers
        ).status_code
        == 404
    )
    assert (
        client.get(
            "/api/retailer/locations/2/inventory", headers=retailer_headers
        ).status_code
        == 403
    )


def test_retailer_cannot_confirm_another_store_reservation(
    client: TestClient, customer_headers, retailer_headers
):
    other_offer = find_offer(client, "Smoked Walnut")
    created = reserve(client, other_offer["id"], headers=customer_headers)
    assert created.status_code == 201
    reference = created.json()["reference"]

    response = client.post(
        f"/api/retailer/reservations/{reference}/confirm",
        headers=retailer_headers,
        json={"pickup_code": created.json()["pickup_code"]},
    )
    assert response.status_code == 404


def test_unknown_retailer_resources_return_404(client: TestClient, retailer_headers):
    assert (
        client.get(
            "/api/retailer/locations/99999/inventory", headers=retailer_headers
        ).status_code
        == 403
    )
    assert (
        client.put(
            "/api/retailer/lots/99999/stock",
            headers=retailer_headers,
            json={"on_hand_boxes": 5},
        ).status_code
        == 404
    )
    assert (
        client.post("/api/retailer/lots/99999/sold-out", headers=retailer_headers).status_code
        == 404
    )
    assert (
        client.post(
            "/api/retailer/reservations/FF-00000/confirm",
            headers=retailer_headers,
            json={"pickup_code": "ABCDEFGH"},
        ).status_code
        == 404
    )
