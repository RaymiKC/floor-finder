from datetime import timedelta
from decimal import Decimal
from urllib.parse import parse_qs

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from app import models, payments
from app.database import SessionLocal
from app.services import PICKUP_CODE_ALPHABET, utcnow
from tests.helpers import (
    TEST_WEBHOOK_SECRET,
    build_stripe_event,
    find_offer,
    post_stripe_webhook,
    register_customer,
    reserve,
)


def _reserve_offer(client: TestClient, headers, *, name: str | None = None):
    offer = find_offer(client) if name is None else find_offer(client, name)
    response = reserve(client, offer["id"], headers=headers)
    return response, offer


def test_manual_reservation_lifecycle_and_pay_rejected(
    client: TestClient, customer_headers
):
    response, _offer = _reserve_offer(client, customer_headers)
    assert response.status_code == 201, response.text
    body = response.json()
    assert body["status"] == "reserved"
    assert body["payment_status"] == "not_required"
    assert body["payment_provider"] == "manual"
    assert body["expires_at"] is None
    assert body["checkout_url"] is None
    code = body["pickup_code"]
    assert len(code) == 8
    assert all(char in PICKUP_CODE_ALPHABET for char in code)
    assert body["qr_payload"] == f"floorfinder-pickup:{body['reference']}:{code}"
    assert body["qr_code_svg"].startswith("data:image/svg+xml")

    pay = client.post(
        f"/api/reservations/{body['reference']}/pay", headers=customer_headers
    )
    assert pay.status_code == 409
    assert pay.json()["code"] == "manual_payment"

    listing = client.get("/api/reservations", headers=customer_headers)
    assert listing.status_code == 200
    items = listing.json()
    assert [item["reference"] for item in items] == [body["reference"]]
    assert items[0]["payment_status"] == "not_required"
    assert items[0]["pickup_code"] == code

    cancel = client.post(
        f"/api/reservations/{body['reference']}/cancel", headers=customer_headers
    )
    assert cancel.status_code == 200
    assert cancel.json()["status"] == "cancelled"
    assert cancel.json()["payment_status"] == "not_required"


def test_stripe_create_checkout_and_webhook_paid(
    client: TestClient,
    fake_provider,
    customer_headers,
    retailer_headers,
    email_outbox,
):
    response, _offer = _reserve_offer(client, customer_headers)
    assert response.status_code == 201, response.text
    body = response.json()
    assert body["status"] == "pending_payment"
    assert body["payment_status"] == "unpaid"
    assert body["payment_provider"] == "stripe"
    assert body["expires_at"] is not None
    assert body["checkout_url"] == "https://checkout.stripe.test/c/pay/1"
    assert fake_provider.create_calls[0]["reference"] == body["reference"]
    assert fake_provider.create_calls[0]["amount"] == Decimal("110.00")
    assert body["pickup_code"]
    assert email_outbox == []

    quote = client.get(
        f"/api/offers/{_offer['id']}", params={"area_sqft": 500, "waste_percent": 10}
    ).json()
    assert quote["held_boxes"] == 22
    assert quote["available_boxes"] == 8

    session_id = fake_provider.create_calls[0]["session_id"]
    event = build_stripe_event(
        "checkout.session.completed",
        {
            "id": session_id,
            "client_reference_id": body["reference"],
            "payment_intent": "pi_test_floorfinder_123",
            "metadata": {"reference": body["reference"]},
        },
    )
    webhook = post_stripe_webhook(client, event)
    assert webhook.status_code == 200, webhook.text
    assert webhook.json() == {"received": True}

    fetched = client.get(
        f"/api/reservations/{body['reference']}", headers=customer_headers
    ).json()
    assert fetched["status"] == "reserved"
    assert fetched["payment_status"] == "paid"
    assert fetched["paid_at"] is not None
    assert fetched["checkout_url"] is None
    assert fetched["pickup_code"] == body["pickup_code"]

    with SessionLocal() as db:
        stored = db.scalar(
            select(models.Reservation).where(
                models.Reservation.reference == body["reference"]
            )
        )
        assert stored is not None
        assert stored.payment_reference == "pi_test_floorfinder_123"

    paid_notes = [m for m in email_outbox if m.event == "deposit_paid"]
    assert len(paid_notes) == 1
    assert body["pickup_code"] in paid_notes[0].body
    assert body["reference"] in paid_notes[0].body

    repeat = post_stripe_webhook(client, event)
    assert repeat.status_code == 200
    repeated = client.get(
        f"/api/reservations/{body['reference']}", headers=customer_headers
    ).json()
    assert repeated["paid_at"] == fetched["paid_at"]
    assert len([m for m in email_outbox if m.event == "deposit_paid"]) == 1

    retailer_confirm = client.post(
        f"/api/retailer/reservations/{body['reference']}/confirm",
        headers=retailer_headers,
        json={"pickup_code": body["pickup_code"]},
    )
    assert retailer_confirm.status_code == 200, retailer_confirm.text


def test_webhook_signature_validation(client: TestClient, fake_provider, customer_headers):
    response, _offer = _reserve_offer(client, customer_headers)
    body = response.json()
    event = build_stripe_event(
        "checkout.session.completed",
        {
            "id": fake_provider.create_calls[0]["session_id"],
            "client_reference_id": body["reference"],
            "payment_intent": "pi_should_not_apply",
        },
    )

    invalid = post_stripe_webhook(client, event, signature="t=123,v1=bad")
    assert invalid.status_code == 400
    assert invalid.json()["code"] == "invalid_signature"

    missing = client.post(
        "/api/payments/stripe/webhook",
        content=b"{}",
        headers={"Content-Type": "application/json"},
    )
    assert missing.status_code == 400

    wrong_secret = post_stripe_webhook(client, event, secret="whsec_wrong_secret_value")
    assert wrong_secret.status_code == 400

    old_timestamp = int((utcnow() - timedelta(minutes=10)).timestamp())
    stale = post_stripe_webhook(client, event, timestamp=old_timestamp)
    assert stale.status_code == 400
    assert stale.json()["code"] == "invalid_signature"

    unknown_event = post_stripe_webhook(
        client, build_stripe_event("payment_intent.created", {"id": "pi_123"})
    )
    assert unknown_event.status_code == 200
    assert unknown_event.json() == {"received": True}

    unchanged = client.get(
        f"/api/reservations/{body['reference']}", headers=customer_headers
    ).json()
    assert unchanged["status"] == "pending_payment"
    assert unchanged["payment_status"] == "unpaid"


def test_expired_hold_releases_stock_and_pay_retries(
    client: TestClient, fake_provider, customer_headers
):
    response, offer = _reserve_offer(client, customer_headers)
    body = response.json()
    reference = body["reference"]
    session_id = fake_provider.create_calls[0]["session_id"]

    expired_event = build_stripe_event(
        "checkout.session.expired", {"id": session_id}
    )
    expired = post_stripe_webhook(client, expired_event)
    assert expired.status_code == 200

    after_expiry = client.get(
        f"/api/reservations/{reference}", headers=customer_headers
    ).json()
    assert after_expiry["status"] == "expired"
    quote = client.get(
        f"/api/offers/{offer['id']}", params={"area_sqft": 500, "waste_percent": 10}
    ).json()
    assert quote["held_boxes"] == 0
    assert quote["available_boxes"] == 30

    pay = client.post(f"/api/reservations/{reference}/pay", headers=customer_headers)
    assert pay.status_code == 200, pay.text
    pay_body = pay.json()
    assert pay_body["checkout_url"] == "https://checkout.stripe.test/c/pay/2"
    assert pay_body["expires_at"] is not None
    assert len(fake_provider.create_calls) == 2

    reopened = client.get(
        f"/api/reservations/{reference}", headers=customer_headers
    ).json()
    assert reopened["status"] == "pending_payment"
    assert reopened["payment_status"] == "unpaid"
    assert reopened["checkout_url"] == pay_body["checkout_url"]

    # Force the hold past its expiry window; the read endpoint sweeps stale holds.
    with SessionLocal() as db:
        stored = db.scalar(
            select(models.Reservation).where(models.Reservation.reference == reference)
        )
        assert stored is not None
        stored.expires_at = utcnow() - timedelta(minutes=1)
        db.commit()

    swept = client.get(
        f"/api/reservations/{reference}", headers=customer_headers
    ).json()
    assert swept["status"] == "expired"
    quote_after = client.get(
        f"/api/offers/{offer['id']}", params={"area_sqft": 500, "waste_percent": 10}
    ).json()
    assert quote_after["held_boxes"] == 0

    cancel = client.post(f"/api/reservations/{reference}/cancel", headers=customer_headers)
    assert cancel.status_code == 200
    assert cancel.json()["status"] == "expired"
    assert fake_provider.refund_calls == []


def test_completed_webhook_recovers_expired_unpaid_hold(
    client: TestClient, fake_provider, customer_headers
):
    response, _offer = _reserve_offer(client, customer_headers)
    reference = response.json()["reference"]
    session_id = fake_provider.create_calls[0]["session_id"]
    post_stripe_webhook(
        client, build_stripe_event("checkout.session.expired", {"id": session_id})
    )
    assert (
        client.get(f"/api/reservations/{reference}", headers=customer_headers).json()[
            "status"
        ]
        == "expired"
    )
    completed = post_stripe_webhook(
        client,
        build_stripe_event(
            "checkout.session.completed",
            {
                "id": session_id,
                "client_reference_id": reference,
                "payment_intent": "pi_late_capture",
            },
        ),
    )
    assert completed.status_code == 200
    recovered = client.get(
        f"/api/reservations/{reference}", headers=customer_headers
    ).json()
    assert recovered["status"] == "reserved"
    assert recovered["payment_status"] == "paid"
    assert recovered["paid_at"] is not None


def test_pay_pending_rotates_checkout_and_scopes_owner(
    client: TestClient, fake_provider, customer_headers
):
    response, _offer = _reserve_offer(client, customer_headers)
    reference = response.json()["reference"]
    other = register_customer(client, "pay-other@example.com")
    denied = client.post(f"/api/reservations/{reference}/pay", headers=other["headers"])
    assert denied.status_code == 404

    first = client.post(f"/api/reservations/{reference}/pay", headers=customer_headers)
    assert first.status_code == 200
    assert first.json()["checkout_url"] == "https://checkout.stripe.test/c/pay/2"
    assert len(fake_provider.create_calls) == 2

    session_id = fake_provider.create_calls[1]["session_id"]
    post_stripe_webhook(
        client,
        build_stripe_event(
            "checkout.session.completed",
            {
                "id": session_id,
                "client_reference_id": reference,
                "payment_intent": "pi_paid_once",
            },
        ),
    )
    again = client.post(f"/api/reservations/{reference}/pay", headers=customer_headers)
    assert again.status_code == 409
    assert again.json()["code"] == "already_paid"


def test_cancel_paid_reservation_refunds_and_handles_failure(
    client: TestClient, fake_provider, customer_headers, email_outbox
):
    first, _offer = _reserve_offer(client, customer_headers)
    reference = first.json()["reference"]
    session_id = fake_provider.create_calls[0]["session_id"]
    post_stripe_webhook(
        client,
        build_stripe_event(
            "checkout.session.completed",
            {
                "id": session_id,
                "client_reference_id": reference,
                "payment_intent": "pi_refund_me",
            },
        ),
    )
    cancelled = client.post(
        f"/api/reservations/{reference}/cancel", headers=customer_headers
    )
    assert cancelled.status_code == 200, cancelled.text
    body = cancelled.json()
    assert body["status"] == "cancelled"
    assert body["payment_status"] == "refunded"
    assert body["refunded_at"] is not None
    assert fake_provider.refund_calls == [
        {"payment_reference": "pi_refund_me", "amount": Decimal("110.00")}
    ]
    assert any(m.event == "reservation_cancelled" for m in email_outbox)

    second, _offer2 = _reserve_offer(client, customer_headers)
    reference2 = second.json()["reference"]
    session2 = fake_provider.create_calls[1]["session_id"]
    post_stripe_webhook(
        client,
        build_stripe_event(
            "checkout.session.completed",
            {
                "id": session2,
                "client_reference_id": reference2,
                "payment_intent": "pi_refund_fails_once",
            },
        ),
    )
    fake_provider.fail_refund = True
    failed = client.post(
        f"/api/reservations/{reference2}/cancel", headers=customer_headers
    )
    assert failed.status_code == 502
    assert failed.json()["code"] == "payment_refund_failed"
    still_held = client.get(
        f"/api/reservations/{reference2}", headers=customer_headers
    ).json()
    assert still_held["status"] == "reserved"
    assert still_held["payment_status"] == "refund_pending"
    assert still_held["refunded_at"] is None

    fake_provider.fail_refund = False
    retried = client.post(
        f"/api/reservations/{reference2}/cancel", headers=customer_headers
    )
    assert retried.status_code == 200, retried.text
    assert retried.json()["status"] == "cancelled"
    assert retried.json()["payment_status"] == "refunded"
    assert len(fake_provider.refund_calls) == 2


def test_cancel_pending_payment_has_no_refund(
    client: TestClient, fake_provider, customer_headers
):
    response, _offer = _reserve_offer(client, customer_headers)
    reference = response.json()["reference"]
    cancelled = client.post(
        f"/api/reservations/{reference}/cancel", headers=customer_headers
    )
    assert cancelled.status_code == 200
    assert cancelled.json()["status"] == "cancelled"
    assert cancelled.json()["payment_status"] == "unpaid"
    assert fake_provider.refund_calls == []


def test_provider_failure_rolls_back_hold_and_reference(
    client: TestClient, fake_provider, customer_headers
):
    fake_provider.fail_create = True
    failed, offer = _reserve_offer(client, customer_headers)
    assert failed.status_code == 502
    assert failed.json()["code"] == "payment_provider_error"
    assert "sk_test" not in failed.text.lower()

    quote = client.get(
        f"/api/offers/{offer['id']}", params={"area_sqft": 500, "waste_percent": 10}
    ).json()
    assert quote["held_boxes"] == 0
    assert quote["available_boxes"] == 30

    fake_provider.fail_create = False
    retried = reserve(client, offer["id"], headers=customer_headers)
    assert retried.status_code == 201
    assert retried.json()["reference"] == "FF-10245"


def test_admin_refund_rules(client: TestClient, fake_provider, customer_headers, admin_headers):
    response, _offer = _reserve_offer(client, customer_headers)
    reference = response.json()["reference"]
    session_id = fake_provider.create_calls[0]["session_id"]
    post_stripe_webhook(
        client,
        build_stripe_event(
            "checkout.session.completed",
            {
                "id": session_id,
                "client_reference_id": reference,
                "payment_intent": "pi_admin_refund",
            },
        ),
    )
    refund = client.post(
        f"/api/admin/reservations/{reference}/refund", headers=admin_headers
    )
    assert refund.status_code == 200, refund.text
    assert refund.json()["status"] == "cancelled"
    assert refund.json()["payment_status"] == "refunded"
    assert fake_provider.refund_calls[-1]["payment_reference"] == "pi_admin_refund"

    again = client.post(
        f"/api/admin/reservations/{reference}/refund", headers=admin_headers
    )
    assert again.status_code == 200
    assert len(fake_provider.refund_calls) == 1

    with SessionLocal() as db:
        stored = db.scalar(
            select(models.Reservation).where(models.Reservation.reference == reference)
        )
        assert stored is not None
        stored.payment_status = "paid"
        stored.status = "reserved"
        stored.refunded_at = None
        stored.payment_reference = "pi_admin_refund_retry"
        db.commit()
    fake_provider.fail_refund = True
    failed = client.post(
        f"/api/admin/reservations/{reference}/refund", headers=admin_headers
    )
    assert failed.status_code == 502
    assert failed.json()["code"] == "payment_refund_failed"
    with SessionLocal() as db:
        stored = db.scalar(
            select(models.Reservation).where(models.Reservation.reference == reference)
        )
        assert stored is not None
        assert stored.payment_status == "refund_pending"


def test_admin_refund_rejects_unpaid_manual_reservation(client: TestClient, customer_headers, admin_headers):
    response, _offer = _reserve_offer(client, customer_headers)
    reference = response.json()["reference"]
    refund = client.post(
        f"/api/admin/reservations/{reference}/refund", headers=admin_headers
    )
    assert refund.status_code == 409
    assert refund.json()["code"] == "not_refundable"


def test_stripe_provider_http_contract_and_safe_errors():
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        if request.url.path == "/v1/checkout/sessions":
            form = parse_qs(request.content.decode("utf-8"))
            assert form["client_reference_id"] == ["FF-10245"]
            assert form["payment_method_types[0]"] == ["card"]
            assert form["line_items[0][price_data][currency]"] == ["cad"]
            assert form["line_items[0][price_data][unit_amount]"] == ["11000"]
            assert form["metadata[reference]"] == ["FF-10245"]
            assert form["success_url"] == [
                "https://app.floorfinder.test/reservation/FF-10245?payment=success"
            ]
            assert form["cancel_url"] == [
                "https://app.floorfinder.test/reservation/FF-10245?payment=cancelled"
            ]
            return httpx.Response(
                200,
                json={
                    "id": "cs_mock_1",
                    "url": "https://checkout.stripe.test/c/pay/mock",
                    "expires_at": 1893456000,
                },
            )
        if request.url.path == "/v1/checkout/sessions/cs_mock_old/expire":
            return httpx.Response(200, json={"id": "cs_mock_old", "status": "expired"})
        if request.url.path == "/v1/refunds":
            form = parse_qs(request.content.decode("utf-8"))
            assert form["payment_intent"] == ["pi_mock"]
            assert form["amount"] == ["11000"]
            return httpx.Response(200, json={"id": "re_mock", "status": "succeeded"})
        return httpx.Response(500, json={"error": {"message": "boom"}})

    def failing_handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/v1/refunds":
            return httpx.Response(500, json={"error": {"message": "secret-ish detail"}})
        raise httpx.ConnectError("network down", request=request)

    mock_client = httpx.Client(
        base_url="https://api.stripe.test",
        transport=httpx.MockTransport(handler),
    )
    provider = payments.StripePaymentProvider(
        secret_key="sk_test_unit_placeholder",
        api_base="https://api.stripe.test",
        frontend_url="https://app.floorfinder.test",
        client=mock_client,
    )
    expiry = utcnow() + timedelta(minutes=30)
    session = provider.create_checkout_session(
        reference="FF-10245",
        description="FloorFinder deposit",
        amount=Decimal("110.00"),
        expires_at=expiry,
    )
    assert session.session_id == "cs_mock_1"
    assert session.checkout_url == "https://checkout.stripe.test/c/pay/mock"
    assert seen[0].headers["authorization"] == "Bearer sk_test_unit_placeholder"

    provider.expire_checkout_session(session_id="cs_mock_old")
    assert seen[-1].url.path == "/v1/checkout/sessions/cs_mock_old/expire"

    refund = provider.refund(payment_reference="pi_mock", amount=Decimal("110.00"))
    assert refund.status == "succeeded"
    assert refund.refund_id == "re_mock"

    failing_client = httpx.Client(
        base_url="https://api.stripe.test",
        transport=httpx.MockTransport(failing_handler),
    )
    failing_provider = payments.StripePaymentProvider(
        secret_key="sk_test_unit_placeholder",
        api_base="https://api.stripe.test",
        client=failing_client,
    )
    with pytest.raises(payments.PaymentProviderError) as refund_error:
        failing_provider.refund(payment_reference="pi_mock", amount=Decimal("110.00"))
    assert "sk_test_unit_placeholder" not in str(refund_error.value)
    assert "secret-ish detail" not in str(refund_error.value)

    with pytest.raises(payments.PaymentProviderError) as checkout_error:
        failing_provider.create_checkout_session(
            reference="FF-10245",
            description="FloorFinder deposit",
            amount=Decimal("110.00"),
            expires_at=expiry,
        )
    assert "sk_test_unit_placeholder" not in str(checkout_error.value)


def test_completed_webhook_after_cancel_stays_visible_and_refundable(
    client: TestClient, fake_provider, customer_headers, admin_headers
):
    response, _offer = _reserve_offer(client, customer_headers)
    reference = response.json()["reference"]
    session_id = fake_provider.create_calls[0]["session_id"]
    cancelled = client.post(
        f"/api/reservations/{reference}/cancel", headers=customer_headers
    )
    assert cancelled.status_code == 200
    assert cancelled.json()["status"] == "cancelled"

    late = post_stripe_webhook(
        client,
        build_stripe_event(
            "checkout.session.completed",
            {
                "id": session_id,
                "client_reference_id": reference,
                "payment_intent": "pi_after_cancel",
            },
        ),
    )
    assert late.status_code == 200
    stored = client.get(
        f"/api/reservations/{reference}", headers=customer_headers
    ).json()
    assert stored["status"] == "cancelled"
    assert stored["payment_status"] == "paid"

    refund = client.post(
        f"/api/admin/reservations/{reference}/refund", headers=admin_headers
    )
    assert refund.status_code == 200, refund.text
    assert refund.json()["payment_status"] == "refunded"
    assert fake_provider.refund_calls[-1]["payment_reference"] == "pi_after_cancel"

    replay = post_stripe_webhook(
        client,
        build_stripe_event(
            "checkout.session.completed",
            {
                "id": session_id,
                "client_reference_id": reference,
                "payment_intent": "pi_after_cancel",
            },
        ),
    )
    assert replay.status_code == 200
    after_replay = client.get(
        f"/api/reservations/{reference}", headers=customer_headers
    ).json()
    assert after_replay["payment_status"] == "refunded"


def test_stale_checkout_expiry_does_not_release_renewed_hold(
    client: TestClient, fake_provider, customer_headers
):
    response, _offer = _reserve_offer(client, customer_headers)
    reference = response.json()["reference"]
    first_session = fake_provider.create_calls[0]["session_id"]
    paid = client.post(f"/api/reservations/{reference}/pay", headers=customer_headers)
    assert paid.status_code == 200, paid.text
    second_session = fake_provider.create_calls[1]["session_id"]
    assert first_session in fake_provider.expired_sessions

    stale_expiry = post_stripe_webhook(
        client,
        build_stripe_event("checkout.session.expired", {"id": first_session}),
    )
    assert stale_expiry.status_code == 200
    still_pending = client.get(
        f"/api/reservations/{reference}", headers=customer_headers
    ).json()
    assert still_pending["status"] == "pending_payment"
    assert still_pending["checkout_url"] == "https://checkout.stripe.test/c/pay/2"

    current = post_stripe_webhook(
        client,
        build_stripe_event(
            "checkout.session.completed",
            {
                "id": second_session,
                "client_reference_id": reference,
                "payment_intent": "pi_current_session",
            },
        ),
    )
    assert current.status_code == 200
    finished = client.get(
        f"/api/reservations/{reference}", headers=customer_headers
    ).json()
    assert finished["status"] == "reserved"
    assert finished["payment_status"] == "paid"


def test_webhook_requires_paid_status_and_matching_amount(
    client: TestClient, fake_provider, customer_headers
):
    response, _offer = _reserve_offer(client, customer_headers)
    reference = response.json()["reference"]
    session_id = fake_provider.create_calls[0]["session_id"]
    base = {
        "id": session_id,
        "client_reference_id": reference,
        "payment_intent": "pi_validation",
    }

    unpaid = build_stripe_event(
        "checkout.session.completed", {**base, "payment_status": "unpaid"}
    )
    assert post_stripe_webhook(client, unpaid).status_code == 200
    wrong_amount = build_stripe_event(
        "checkout.session.completed", {**base, "amount_total": 100}
    )
    assert post_stripe_webhook(client, wrong_amount).status_code == 200
    wrong_currency = build_stripe_event(
        "checkout.session.completed", {**base, "currency": "usd"}
    )
    assert post_stripe_webhook(client, wrong_currency).status_code == 200

    unchanged = client.get(
        f"/api/reservations/{reference}", headers=customer_headers
    ).json()
    assert unchanged["status"] == "pending_payment"
    assert unchanged["payment_status"] == "unpaid"


def test_late_webhook_for_expired_hold_does_not_oversell(
    client: TestClient, fake_provider, customer_headers, admin_headers
):
    first, offer = _reserve_offer(client, customer_headers)
    first_reference = first.json()["reference"]
    first_session = fake_provider.create_calls[0]["session_id"]
    post_stripe_webhook(
        client,
        build_stripe_event("checkout.session.expired", {"id": first_session}),
    )
    second = reserve(client, offer["id"], headers=customer_headers)
    assert second.status_code == 201, second.text

    late = post_stripe_webhook(
        client,
        build_stripe_event(
            "checkout.session.completed",
            {
                "id": first_session,
                "client_reference_id": first_reference,
                "payment_intent": "pi_late_no_stock",
            },
        ),
    )
    assert late.status_code == 200
    stored = client.get(
        f"/api/reservations/{first_reference}", headers=customer_headers
    ).json()
    assert stored["status"] == "expired"
    assert stored["payment_status"] == "paid"

    refund = client.post(
        f"/api/admin/reservations/{first_reference}/refund", headers=admin_headers
    )
    assert refund.status_code == 200, refund.text
    assert refund.json()["payment_status"] == "refunded"


def test_customer_refund_retry_after_late_payment_on_cancelled_or_expired(
    client: TestClient, fake_provider, customer_headers
):
    response, _offer = _reserve_offer(client, customer_headers)
    reference = response.json()["reference"]
    session_id = fake_provider.create_calls[0]["session_id"]
    client.post(f"/api/reservations/{reference}/cancel", headers=customer_headers)
    post_stripe_webhook(
        client,
        build_stripe_event(
            "checkout.session.completed",
            {
                "id": session_id,
                "client_reference_id": reference,
                "payment_intent": "pi_customer_refund_late",
            },
        ),
    )

    fake_provider.fail_refund = True
    failed = client.post(
        f"/api/reservations/{reference}/cancel", headers=customer_headers
    )
    assert failed.status_code == 502
    assert failed.json()["code"] == "payment_refund_failed"
    pending = client.get(
        f"/api/reservations/{reference}", headers=customer_headers
    ).json()
    assert pending["status"] == "cancelled"
    assert pending["payment_status"] == "refund_pending"

    fake_provider.fail_refund = False
    retried = client.post(
        f"/api/reservations/{reference}/cancel", headers=customer_headers
    )
    assert retried.status_code == 200, retried.text
    assert retried.json()["payment_status"] == "refunded"
    assert fake_provider.refund_calls[-1]["payment_reference"] == "pi_customer_refund_late"
    assert len(fake_provider.refund_calls) == 1

    repeated = client.post(
        f"/api/reservations/{reference}/cancel", headers=customer_headers
    )
    assert repeated.status_code == 200
    assert repeated.json()["payment_status"] == "refunded"
    assert len(fake_provider.refund_calls) == 1
