from fastapi.testclient import TestClient

from tests.helpers import find_offer, reserve, search_offers


def test_meta_exposes_demo_options(client: TestClient):
    response = client.get("/api/meta")
    assert response.status_code == 200
    meta = response.json()
    assert meta["cities"] == ["Mississauga", "Brampton"]
    assert meta["flooring_types"] == ["Engineered hardwood", "Vinyl plank", "Laminate"]
    assert meta["waste_options"] == [0, 5, 10, 15, 20]
    assert meta["box_coverage_sqft"] == 25
    assert meta["deposit_rate"] == 0.05
    assert meta["currency"] == "CAD"
    assert meta["location_count"] == 6
    assert meta["store_count"] == 3


def test_search_matches_brief_sample(client: TestClient):
    response = search_offers(client)
    assert response.status_code == 200
    data = response.json()

    assert data["criteria"] == {
        "city": "Mississauga",
        "flooring_type": "Engineered hardwood",
        "area_sqft": 500.0,
        "waste_percent": 10.0,
        "required_boxes": 22,
        "sqft_with_waste": 550.0,
        "sqft_per_box": 25,
    }
    assert data["result_count"] == 3
    assert [offer["name"] for offer in data["offers"]] == [
        "Natural Oak",
        "Smoked Walnut",
        "Nordic Ash",
    ]

    natural_oak = data["offers"][0]
    assert natural_oak["store_name"] == "Westside Floors"
    assert natural_oak["city"] == "Mississauga"
    assert natural_oak["price_per_sqft"] == 4.0
    assert natural_oak["project_total"] == 2200.0
    assert natural_oak["deposit_amount"] == 110.0
    assert natural_oak["balance_amount"] == 2090.0
    assert natural_oak["on_hand_boxes"] == 30
    assert natural_oak["held_boxes"] == 0
    assert natural_oak["available_boxes"] == 30
    assert natural_oak["lowest_total"] is True
    assert natural_oak["can_reserve"] is True

    assert data["offers"][1]["project_total"] == 2557.5
    assert data["offers"][1]["lowest_total"] is False
    assert data["offers"][2]["project_total"] == 2750.0


def test_search_sorts_and_filters(client: TestClient):
    most_stock = search_offers(client, sort="availability").json()
    assert [offer["name"] for offer in most_stock["offers"]] == [
        "Smoked Walnut",
        "Nordic Ash",
        "Natural Oak",
    ]

    vinyl = search_offers(client, flooring_type="Vinyl plank").json()
    assert [offer["name"] for offer in vinyl["offers"]] == ["Coastal Oak", "Honey Oak"]

    brampton = search_offers(client, city="Brampton").json()
    assert brampton["result_count"] == 3
    assert brampton["offers"][0]["price_per_sqft"] == 4.2
    assert brampton["offers"][0]["project_total"] == 2310.0
    assert brampton["offers"][0]["available_boxes"] == 36

    too_big = search_offers(client, area_sqft=10000).json()
    assert too_big["result_count"] == 0
    assert too_big["offers"] == []
    assert too_big["criteria"]["required_boxes"] == 440
    assert too_big["criteria"]["sqft_with_waste"] == 11000.0


def test_search_validates_inputs(client: TestClient):
    assert search_offers(client, area_sqft=0).status_code == 422
    assert search_offers(client, waste_percent=51).status_code == 422
    assert search_offers(client, city="").status_code == 422


def test_offer_detail_matches_quote(client: TestClient):
    offer = find_offer(client)
    response = client.get(
        f"/api/offers/{offer['id']}",
        params={"area_sqft": 500, "waste_percent": 10},
    )
    assert response.status_code == 200
    quote = response.json()
    assert quote["name"] == "Natural Oak"
    assert quote["required_boxes"] == 22
    assert quote["sqft_with_waste"] == 550.0
    assert quote["project_total"] == 2200.0
    assert quote["deposit_amount"] == 110.0
    assert quote["balance_amount"] == 2090.0
    assert quote["can_reserve"] is True
    assert quote["lowest_total"] is False


def test_reservation_holds_boxes_and_returns_pickup_code(
    client: TestClient, customer_headers
):
    offer = find_offer(client)
    response = reserve(client, offer["id"], headers=customer_headers)
    assert response.status_code == 201, response.text
    reservation = response.json()

    assert reservation["reference"] == "FF-10245"
    assert reservation["status"] == "reserved"
    assert reservation["customer_name"] == "Daniela T."
    assert reservation["quantity_boxes"] == 22
    assert reservation["project_total"] == 2200.0
    assert reservation["deposit_amount"] == 110.0
    assert reservation["balance_amount"] == 2090.0
    assert reservation["offer"]["name"] == "Natural Oak"
    assert reservation["offer"]["store_name"] == "Westside Floors"
    assert reservation["offer"]["city"] == "Mississauga"
    assert "FF-10245" in reservation["qr_payload"]
    assert reservation["qr_code_svg"].startswith("data:image/svg+xml")
    assert reservation["completed_at"] is None

    fetched = client.get("/api/reservations/FF-10245", headers=customer_headers)
    assert fetched.status_code == 200
    assert fetched.json()["reference"] == "FF-10245"

    quote = client.get(
        f"/api/offers/{offer['id']}",
        params={"area_sqft": 500, "waste_percent": 10},
    ).json()
    assert quote["on_hand_boxes"] == 30
    assert quote["held_boxes"] == 22
    assert quote["available_boxes"] == 8
    assert quote["can_reserve"] is False

    full_search = search_offers(client).json()
    assert full_search["result_count"] == 2
    assert "Natural Oak" not in [o["name"] for o in full_search["offers"]]

    smaller_search = search_offers(client, area_sqft=100, waste_percent=0).json()
    smaller_natural_oak = next(o for o in smaller_search["offers"] if o["name"] == "Natural Oak")
    assert smaller_natural_oak["required_boxes"] == 4
    assert smaller_natural_oak["available_boxes"] == 8


def test_insufficient_stock_rolls_back_and_does_not_consume_reference(
    client: TestClient, customer_headers
):
    natural_oak = find_offer(client)
    assert reserve(client, natural_oak["id"], headers=customer_headers).status_code == 201

    too_many = reserve(client, natural_oak["id"], headers=customer_headers)
    assert too_many.status_code == 409
    assert too_many.json()["code"] == "insufficient_stock"
    assert "8" in too_many.json()["detail"]

    smoked_walnut = find_offer(client, "Smoked Walnut")
    next_reservation = reserve(client, smoked_walnut["id"], headers=customer_headers)
    assert next_reservation.status_code == 201
    assert next_reservation.json()["reference"] == "FF-10246"


def test_cancel_releases_hold_and_is_idempotent(
    client: TestClient, customer_headers
):
    offer = find_offer(client)
    created = reserve(client, offer["id"], headers=customer_headers).json()

    cancelled = client.post(
        f"/api/reservations/{created['reference']}/cancel", headers=customer_headers
    )
    assert cancelled.status_code == 200
    assert cancelled.json()["status"] == "cancelled"
    assert cancelled.json()["cancelled_at"] is not None

    again = client.post(
        f"/api/reservations/{created['reference']}/cancel", headers=customer_headers
    )
    assert again.status_code == 200
    assert again.json()["status"] == "cancelled"

    quote = client.get(
        f"/api/offers/{offer['id']}",
        params={"area_sqft": 500, "waste_percent": 10},
    ).json()
    assert quote["held_boxes"] == 0
    assert quote["available_boxes"] == 30
    assert quote["can_reserve"] is True


def test_unknown_resources_return_404(client: TestClient, customer_headers):
    assert client.get("/api/offers/99999").status_code == 404
    assert (
        client.get("/api/reservations/FF-00000", headers=customer_headers).status_code
        == 404
    )
    missing = client.post(
        "/api/reservations",
        headers=customer_headers,
        json={"offer_id": 99999, "area_sqft": 500, "waste_percent": 10},
    )
    assert missing.status_code == 404
