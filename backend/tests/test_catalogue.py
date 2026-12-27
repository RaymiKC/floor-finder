from fastapi.testclient import TestClient

from tests.helpers import find_offer, reserve, retailer_location_id, search_offers


def _lot_by_name(inventory: dict, name: str) -> dict:
    return next(lot for lot in inventory["lots"] if lot["name"] == name)


def _import(client: TestClient, headers, location_id: int, content: bytes | str):
    data = content.encode("utf-8") if isinstance(content, str) else content
    return client.post(
        f"/api/retailer/locations/{location_id}/lots/import",
        headers=headers,
        files={"file": ("lots.csv", data, "text/csv")},
    )


def test_create_update_and_publicly_visible_lot(
    client: TestClient, retailer_headers
):
    location_id = retailer_location_id(client, retailer_headers)
    created = client.post(
        f"/api/retailer/locations/{location_id}/lots",
        headers=retailer_headers,
        json={
            "name": "Bamboo Bright",
            "flooring_type": "Bamboo",
            "price_per_sqft": 3.5,
            "sqft_per_box": 20,
            "on_hand_boxes": 40,
            "image_url": "https://cdn.example.com/bamboo.jpg",
            "deal_tag": "New arrival",
            "description": "Warm bamboo planks",
            "sku": "BAM-001",
        },
    )
    assert created.status_code == 201, created.text
    lot = created.json()
    assert lot["name"] == "Bamboo Bright"
    assert lot["description"] == "Warm bamboo planks"
    assert lot["sku"] == "BAM-001"
    assert lot["is_active"] is True
    assert lot["location_id"] == location_id
    lot_id = lot["id"]

    search = search_offers(
        client, flooring_type="Bamboo", area_sqft=100, waste_percent=0
    )
    assert search.status_code == 200
    assert "Bamboo Bright" in [offer["name"] for offer in search.json()["offers"]]
    meta = client.get("/api/meta").json()
    assert "Bamboo" in meta["flooring_types"]
    assert any(store["id"] == location_id and store["lot_count"] >= 3 for store in meta["stores"])
    store = client.get("/api/stores/westside-mississauga").json()
    listed = next(item for item in store["lots"] if item["id"] == lot_id)
    assert listed["description"] == "Warm bamboo planks"
    assert listed["sku"] == "BAM-001"

    updated = client.put(
        f"/api/retailer/lots/{lot_id}",
        headers=retailer_headers,
        json={
            "price_per_sqft": 4.25,
            "on_hand_boxes": 45,
            "description": "Updated description",
            "image_url": "/images/flooring/bamboo.webp",
        },
    )
    assert updated.status_code == 200, updated.text
    body = updated.json()
    assert body["price_per_sqft"] == 4.25
    assert body["on_hand_boxes"] == 45
    assert body["description"] == "Updated description"
    assert body["image_url"] == "/images/flooring/bamboo.webp"


def test_lot_validation_and_store_scoping(client: TestClient, retailer_headers):
    location_id = retailer_location_id(client, retailer_headers)
    base = {
        "name": "Valid Floor",
        "flooring_type": "Laminate",
        "price_per_sqft": 2.5,
        "sqft_per_box": 25,
        "on_hand_boxes": 10,
        "image_url": "/images/flooring/valid.webp",
        "deal_tag": "Sale",
    }
    invalid_payloads = [
        {**base, "price_per_sqft": 0},
        {**base, "price_per_sqft": -5},
        {**base, "on_hand_boxes": -1},
        {**base, "sqft_per_box": 0},
        {**base, "image_url": "javascript:alert(1)"},
        {**base, "image_url": "data:image/png;base64,abc"},
        {**base, "image_url": "https://example.com/a b.jpg"},
        {**base, "flooring_type": " "},
        {**base, "deal_tag": ""},
        {**base, "name": "x"},
    ]
    for payload in invalid_payloads:
        response = client.post(
            f"/api/retailer/locations/{location_id}/lots",
            headers=retailer_headers,
            json=payload,
        )
        assert response.status_code == 422, payload

    other_location = client.get("/api/stores/oak-grain-mississauga").json()["id"]
    forbidden = client.post(
        f"/api/retailer/locations/{other_location}/lots",
        headers=retailer_headers,
        json=base,
    )
    assert forbidden.status_code == 403

    other_lot = find_offer(client, "Smoked Walnut")
    assert (
        client.put(
            f"/api/retailer/lots/{other_lot['id']}",
            headers=retailer_headers,
            json={"name": "Hijacked"},
        ).status_code
        == 404
    )
    assert (
        client.delete(
            f"/api/retailer/lots/{other_lot['id']}", headers=retailer_headers
        ).status_code
        == 404
    )


def test_held_stock_and_active_holds_protect_deactivation(
    client: TestClient, customer_headers, retailer_headers
):
    offer = find_offer(client)
    created = reserve(client, offer["id"], headers=customer_headers).json()
    location_id = retailer_location_id(client, retailer_headers)

    blocked_stock = client.put(
        f"/api/retailer/lots/{offer['id']}",
        headers=retailer_headers,
        json={"on_hand_boxes": 21},
    )
    assert blocked_stock.status_code == 409
    assert blocked_stock.json()["code"] == "held_stock_protected"

    ok_stock = client.put(
        f"/api/retailer/lots/{offer['id']}",
        headers=retailer_headers,
        json={"on_hand_boxes": 24},
    )
    assert ok_stock.status_code == 200
    assert ok_stock.json()["on_hand_boxes"] == 24

    blocked_deactivate = client.put(
        f"/api/retailer/lots/{offer['id']}",
        headers=retailer_headers,
        json={"is_active": False},
    )
    assert blocked_deactivate.status_code == 409
    assert blocked_deactivate.json()["code"] == "active_holds"

    blocked_delete = client.delete(
        f"/api/retailer/lots/{offer['id']}", headers=retailer_headers
    )
    assert blocked_delete.status_code == 409
    assert blocked_delete.json()["code"] == "active_holds"

    client.post(
        f"/api/reservations/{created['reference']}/cancel", headers=customer_headers
    )
    deactivated = client.delete(
        f"/api/retailer/lots/{offer['id']}", headers=retailer_headers
    )
    assert deactivated.status_code == 200, deactivated.text
    assert deactivated.json()["is_active"] is False

    search = search_offers(client).json()
    assert "Natural Oak" not in [item["name"] for item in search["offers"]]
    assert client.get(f"/api/offers/{offer['id']}").status_code == 404
    store = client.get("/api/stores/westside-mississauga").json()
    assert offer["id"] not in [item["id"] for item in store["lots"]]

    inventory = client.get(
        f"/api/retailer/locations/{location_id}/inventory", headers=retailer_headers
    ).json()
    inactive = _lot_by_name(inventory, "Natural Oak")
    assert inactive["is_active"] is False

    reactivated = client.put(
        f"/api/retailer/lots/{offer['id']}",
        headers=retailer_headers,
        json={"is_active": True},
    )
    assert reactivated.status_code == 200
    assert reactivated.json()["is_active"] is True
    assert search_offers(client).json()["result_count"] == 3


def test_csv_import_upserts_with_row_errors_and_held_protection(
    client: TestClient, customer_headers, retailer_headers
):
    location_id = retailer_location_id(client, retailer_headers)
    base = client.post(
        f"/api/retailer/locations/{location_id}/lots",
        headers=retailer_headers,
        json={
            "name": "Import Base",
            "flooring_type": "Engineered hardwood",
            "price_per_sqft": 3.0,
            "sqft_per_box": 25,
            "on_hand_boxes": 20,
            "image_url": "/images/flooring/base.webp",
            "deal_tag": "Base",
            "sku": "SKU-BASE",
        },
    )
    assert base.status_code == 201, base.text
    base_lot = base.json()
    # Hold 4 boxes (100 sqft, 0 waste, 25 sqft per box) so on_hand_boxes cannot drop below 4.
    held = reserve(client, base_lot["id"], headers=customer_headers, area_sqft=100, waste_percent=0)
    assert held.status_code == 201, held.text

    csv_content = (
        "name,flooring_type,price_per_sqft,sqft_per_box,on_hand_boxes,deal_tag,image_url,description,sku,slug\n"
        "Imported One,Engineered hardwood,3.99,25,15,New,https://cdn.example.com/one.jpg,Nice one,IMP-1,imported-one\n"
        "Import Base,Engineered hardwood,3.50,25,30,Updated,https://cdn.example.com/base.jpg,Updated base,SKU-BASE,\n"
        "Imported Two,Engineered hardwood,2.50,25,10,New,/images/two.webp,,IMP-2,\n"
        "Bad Price,Engineered hardwood,-1,25,10,New,/images/bad.webp,,IMP-3,\n"
        "Bad Image,Engineered hardwood,2.50,25,10,New,javascript:alert(1),,IMP-4,\n"
        "Too Low,Engineered hardwood,2.50,25,3,New,/images/low.webp,,SKU-BASE,\n"
    )
    result = _import(client, retailer_headers, location_id, csv_content)
    assert result.status_code == 200, result.text
    summary = result.json()
    assert summary["created"] == 2
    assert summary["updated"] == 1
    assert summary["skipped"] == 3
    assert [error["row"] for error in summary["errors"]] == [5, 6, 7]
    assert "held" in summary["errors"][2]["message"].lower()
    assert "image" in summary["errors"][1]["message"].lower()

    inventory = client.get(
        f"/api/retailer/locations/{location_id}/inventory", headers=retailer_headers
    ).json()
    imported_one = next(lot for lot in inventory["lots"] if lot["name"] == "Imported One")
    assert imported_one["price_per_sqft"] == 3.99
    assert imported_one["description"] == "Nice one"
    assert imported_one["sku"] == "IMP-1"
    updated_base = next(lot for lot in inventory["lots"] if lot["sku"] == "SKU-BASE")
    assert updated_base["price_per_sqft"] == 3.5
    assert updated_base["on_hand_boxes"] == 30
    assert updated_base["description"] == "Updated base"
    assert any(lot["name"] == "Imported Two" for lot in inventory["lots"])
    assert not any(lot["name"] == "Bad Price" for lot in inventory["lots"])

    # Upsert by slug updates the existing imported lot and keeps its SKU when blank.
    update_csv = (
        "name,flooring_type,price_per_sqft,sqft_per_box,on_hand_boxes,deal_tag,image_url,description,sku,slug\n"
        "Imported One Renamed,Laminate,4.10,20,25,Clearance,https://cdn.example.com/one2.jpg,,,imported-one\n"
    )
    updated = _import(client, retailer_headers, location_id, update_csv)
    assert updated.status_code == 200, updated.text
    assert updated.json()["updated"] == 1
    assert updated.json()["created"] == 0
    inventory = client.get(
        f"/api/retailer/locations/{location_id}/inventory", headers=retailer_headers
    ).json()
    renamed = next(lot for lot in inventory["lots"] if lot["name"] == "Imported One Renamed")
    assert renamed["id"] == imported_one["id"]
    assert renamed["sku"] == "IMP-1"
    assert renamed["flooring_type"] == "Laminate"
    assert renamed["sqft_per_box"] == 20


def test_csv_import_validates_file_and_scope(client: TestClient, retailer_headers):
    location_id = retailer_location_id(client, retailer_headers)
    missing_header = _import(
        client,
        retailer_headers,
        location_id,
        "name,flooring_type,price_per_sqft\nA,B,1\n",
    )
    assert missing_header.status_code == 400
    assert missing_header.json()["code"] == "invalid_csv"
    assert "on_hand_boxes" in missing_header.json()["detail"]

    empty = _import(client, retailer_headers, location_id, b"")
    assert empty.status_code == 400

    bad_encoding = _import(client, retailer_headers, location_id, b"\xff\xfe\x00bad")
    assert bad_encoding.status_code == 400

    oversized = _import(
        client, retailer_headers, location_id, b"x" * (1024 * 1024 + 10)
    )
    assert oversized.status_code == 413

    other_location = client.get("/api/stores/oak-grain-mississauga").json()["id"]
    forbidden = _import(
        client,
        retailer_headers,
        other_location,
        "name,flooring_type,price_per_sqft,sqft_per_box,on_hand_boxes,deal_tag,image_url\n",
    )
    assert forbidden.status_code == 403
