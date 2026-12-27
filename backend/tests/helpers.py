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
    return {
        "headers": headers,
        "user": body["user"],
        "token": body["access_token"],
        "refresh_cookie": refresh_cookie_value(response),
    }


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
from datetime import datetime
from typing import Any

from app import payments
from app.payments import CheckoutSession, PaymentProvider, PaymentProviderError, RefundResult

TEST_WEBHOOK_SECRET = "whsec_test_floorfinder_webhook_secret"


class FakePaymentProvider(PaymentProvider):
    name = "stripe"

    def __init__(self) -> None:
        self.create_calls: list[dict[str, Any]] = []
        self.refund_calls: list[dict[str, Any]] = []
        self.expired_sessions: list[str] = []
        self.fail_create = False
        self.fail_refund = False
        self._counter = 0

    def create_checkout_session(
        self,
        *,
        reference: str,
        description: str,
        amount,
        expires_at: datetime,
    ) -> CheckoutSession:
        if self.fail_create:
            raise PaymentProviderError(
                "The payment provider could not be reached during checkout. Please try again."
            )
        self._counter += 1
        session = CheckoutSession(
            session_id=f"cs_test_floorfinder_{self._counter}",
            checkout_url=f"https://checkout.stripe.test/c/pay/{self._counter}",
            expires_at=expires_at,
        )
        self.create_calls.append(
            {
                "reference": reference,
                "description": description,
                "amount": amount,
                "expires_at": expires_at,
                "session_id": session.session_id,
            }
        )
        return session

    def refund(self, *, payment_reference: str, amount) -> RefundResult:
        if self.fail_refund:
            raise PaymentProviderError(
                "The payment provider rejected the refund request (status 500)."
            )
        self.refund_calls.append(
            {"payment_reference": payment_reference, "amount": amount}
        )
        return RefundResult(
            refund_id=f"re_test_floorfinder_{len(self.refund_calls)}",
            status="succeeded",
        )

    def expire_checkout_session(self, *, session_id: str) -> None:
        self.expired_sessions.append(session_id)


def build_stripe_event(event_type: str, obj: dict) -> dict:
    if event_type == "checkout.session.completed":
        obj = {
            "payment_status": "paid",
            "amount_total": 11000,
            "currency": "cad",
            **obj,
        }
    return {"id": "evt_test_floorfinder", "type": event_type, "data": {"object": obj}}


def post_stripe_webhook(
    client,
    event: dict,
    *,
    secret: str = TEST_WEBHOOK_SECRET,
    timestamp: int | None = None,
    signature: str | None = None,
    headers: dict[str, str] | None = None,
):
    import json

    payload = json.dumps(event).encode("utf-8")
    sig = signature
    if sig is None:
        sig = payments.build_stripe_signature(payload, secret, timestamp=timestamp)
    request_headers = {"Content-Type": "application/json", "stripe-signature": sig}
    if headers:
        request_headers.update(headers)
    return client.post("/api/payments/stripe/webhook", content=payload, headers=request_headers)


def set_cookie_header(response) -> str:
    headers = response.headers.get_list("set-cookie")
    for header in headers:
        if header.startswith("ff_refresh="):
            return header
    return ""


def refresh_cookie_value(response) -> str:
    cookie = response.cookies.get("ff_refresh")
    return cookie or ""


def refresh_with_cookie(client, cookie_value: str):
    return client.post("/api/auth/refresh", cookies={"ff_refresh": cookie_value})


def create_admin_user(
    client,
    admin_headers: dict[str, str],
    *,
    email: str,
    role: str = "retailer",
    location_id: int | None = None,
    password: str = "StrongPass!2026",
    full_name: str = "Store Manager",
):
    body: dict[str, Any] = {
        "email": email,
        "full_name": full_name,
        "password": password,
        "role": role,
    }
    if location_id is not None:
        body["location_id"] = location_id
    return client.post("/api/admin/users", headers=admin_headers, json=body)


def login_cookie_headers(client, email: str, password: str) -> tuple[dict[str, str], str]:
    response = client.post(
        "/api/auth/login", data={"username": email, "password": password}
    )
    assert response.status_code == 200, response.text
    body = response.json()
    return {"Authorization": f"Bearer {body['access_token']}"}, refresh_cookie_value(response)
