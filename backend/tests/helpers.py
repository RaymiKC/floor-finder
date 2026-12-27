from typing import Any

from fastapi.testclient import TestClient

SEARCH_PARAMS: dict[str, Any] = {
    "city": "Mississauga",
    "flooring_type": "Engineered hardwood",
    "area_sqft": 500,
    "waste_percent": 10,
}


def login_headers(client: TestClient, email: str, password: str) -> dict[str, str]:
    response = client.post(
        "/api/auth/login", data={"username": email, "password": password}
    )
    assert response.status_code == 200, response.text
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def register_customer(
    client: TestClient,
    email: str,
    password: str = "StrongPass!2026",
    full_name: str = "Test Shopper",
) -> dict[str, Any]:
    response = client.post(
        "/api/auth/register",
        json={"email": email, "full_name": full_name, "password": password},
    )
    assert response.status_code == 201, response.text
    body = response.json()
    headers = {"Authorization": f"Bearer {body['access_token']}"}
    return {"headers": headers, "user": body["user"], "token": body["access_token"]}


def search_offers(client: TestClient, **overrides: Any):
    params = {**SEARCH_PARAMS, **overrides}
    return client.get("/api/offers/search", params=params)


def find_offer(
    client: TestClient,
    name: str = "Natural Oak",
    *,
    city: str = "Mississauga",
    flooring_type: str = "Engineered hardwood",
) -> dict:
    response = search_offers(
        client,
        city=city,
        flooring_type=flooring_type,
        area_sqft=1,
        waste_percent=0,
    )
    assert response.status_code == 200, response.text
    return next(offer for offer in response.json()["offers"] if offer["name"] == name)


def reserve(
    client: TestClient,
    offer_id: int | None = None,
    *,
    headers: dict[str, str],
    area_sqft: float = 500,
    waste_percent: float = 10,
):
    if offer_id is None:
        offer_id = find_offer(client)["id"]
    return client.post(
        "/api/reservations",
        headers=headers,
        json={
            "offer_id": offer_id,
            "area_sqft": area_sqft,
            "waste_percent": waste_percent,
        },
    )


def retailer_location_id(client: TestClient, headers: dict[str, str]) -> int:
    response = client.get("/api/retailer/locations", headers=headers)
    assert response.status_code == 200, response.text
    locations = response.json()
    assert len(locations) == 1
    return locations[0]["id"]
