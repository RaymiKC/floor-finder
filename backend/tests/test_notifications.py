import logging
import os

from fastapi.testclient import TestClient

from app import notifications
from app.config import get_settings
from tests.helpers import (
    build_stripe_event,
    find_offer,
    post_stripe_webhook,
    reserve,
)


class _ListHandler(logging.Handler):
    def __init__(self) -> None:
        super().__init__()
        self.records: list[logging.LogRecord] = []

    def emit(self, record: logging.LogRecord) -> None:
        self.records.append(record)


def test_manual_reservation_cancel_and_pickup_notifications(
    client: TestClient, customer_headers, retailer_headers, email_outbox
):
    offer = find_offer(client)
    created = reserve(client, offer["id"], headers=customer_headers).json()
    reference = created["reference"]
    code = created["pickup_code"]

    assert len(email_outbox) == 1
    created_note = email_outbox[0]
    assert created_note.event == "reservation_created"
    assert created_note.to == "shopper@floorfinder.demo"
    assert reference in created_note.subject
    assert reference in created_note.body
    assert "Westside Floors" in created_note.body
    assert "Quantity: 22 boxes" in created_note.body
    assert "Deposit: $110.00 CAD" in created_note.body
    assert f"Pickup code: {code}" in created_note.body

    confirmed = client.post(
        "/api/retailer/reservations/{}/confirm".format(reference),
        headers=retailer_headers,
        json={"pickup_code": code},
    )
    assert confirmed.status_code == 200, confirmed.text
    pickup_note = email_outbox[-1]
    assert pickup_note.event == "pickup_confirmed"
    assert pickup_note.to == "shopper@floorfinder.demo"
    assert reference in pickup_note.body
    assert "Westside Floors" in pickup_note.body
    assert f"Pickup code: {code}" in pickup_note.body

    second = reserve(
        client, offer["id"], headers=customer_headers, area_sqft=100, waste_percent=0
    ).json()
    client.post(
        f"/api/reservations/{second['reference']}/cancel", headers=customer_headers
    )
    cancel_note = email_outbox[-1]
    assert cancel_note.event == "reservation_cancelled"
    assert cancel_note.to == "shopper@floorfinder.demo"
    assert second["reference"] in cancel_note.body
    assert "Westside Floors" in cancel_note.body
    assert "Quantity: 4 boxes" in cancel_note.body
    assert "Deposit: $20.00 CAD" in cancel_note.body
    assert "Pickup code" not in cancel_note.body


def test_stripe_deposit_paid_notification_only_once(
    client: TestClient, fake_provider, customer_headers, email_outbox
):
    offer = find_offer(client)
    created = reserve(client, offer["id"], headers=customer_headers).json()
    assert email_outbox == []
    session_id = fake_provider.create_calls[0]["session_id"]
    event = build_stripe_event(
        "checkout.session.completed",
        {
            "id": session_id,
            "client_reference_id": created["reference"],
            "payment_intent": "pi_notify",
        },
    )
    post_stripe_webhook(client, event)
    post_stripe_webhook(client, event)
    paid_notes = [m for m in email_outbox if m.event == "deposit_paid"]
    assert len(paid_notes) == 1
    assert paid_notes[0].to == "shopper@floorfinder.demo"
    assert created["pickup_code"] in paid_notes[0].body
    assert "Deposit: $110.00 CAD" in paid_notes[0].body


def test_logged_fallback_never_logs_tokens_or_full_recipient():
    logger = logging.getLogger("floorfinder.notifications")
    handler = _ListHandler()
    logger.addHandler(handler)
    logger.setLevel(logging.INFO)
    try:
        notifications.notify_password_reset(
            "secret.recipient@example.com", "reset_token_value_that_is_secret"
        )
    finally:
        logger.removeHandler(handler)
    assert handler.records
    text = " ".join(
        record.getMessage() + " " + repr(record.__dict__) for record in handler.records
    )
    assert "reset_token_value_that_is_secret" not in text
    assert "secret.recipient@example.com" not in text
    logged = [record for record in handler.records if record.getMessage() == "email_logged"]
    assert logged
    assert getattr(logged[0], "event", "") == "password_reset"
    assert getattr(logged[0], "sensitive", False) is True


def test_smtp_delivery_when_configured(monkeypatch):
    sent = []
    lifecycle: dict[str, object] = {}

    class FakeSMTP:
        def __init__(self, host, port, timeout=None):
            lifecycle["host"] = host
            lifecycle["port"] = port

        def __enter__(self):
            return self

        def __exit__(self, *exc):
            return False

        def starttls(self, context=None):
            lifecycle["starttls"] = True
            lifecycle["tls_context"] = context

        def login(self, username, password):
            lifecycle["login"] = (username, password)

        def send_message(self, message):
            sent.append(message)

    monkeypatch.setattr(notifications.smtplib, "SMTP", FakeSMTP)
    overrides = {
        "SMTP_HOST": "smtp.example.test",
        "SMTP_PORT": "2525",
        "SMTP_USERNAME": "mailer@example.test",
        "SMTP_PASSWORD": "placeholder-smtp-password",
        "SMTP_FROM": "FloorFinder <no-reply@example.test>",
        "SMTP_STARTTLS": "true",
    }
    previous = {key: os.environ.get(key) for key in overrides}
    os.environ.update(overrides)
    get_settings.cache_clear()
    try:
        notifications.notify_password_reset("person@example.com", "tok_smtp_test_value")
    finally:
        for key, value in previous.items():
            if value is None:
                os.environ.pop(key, None)
            else:
                os.environ[key] = value
        get_settings.cache_clear()

    assert len(sent) == 1
    message = sent[0]
    assert message["To"] == "person@example.com"
    assert "tok_smtp_test_value" in message.get_content()
    assert lifecycle["host"] == "smtp.example.test"
    assert lifecycle["port"] == 2525
    assert lifecycle["starttls"] is True
    assert lifecycle["tls_context"] is not None
    assert lifecycle["login"] == ("mailer@example.test", "placeholder-smtp-password")


def test_smtp_failure_is_swallowed(monkeypatch):
    class FailingSMTP:
        def __init__(self, *args, **kwargs):
            raise OSError("smtp down")

    monkeypatch.setattr(notifications.smtplib, "SMTP", FailingSMTP)
    overrides = {"SMTP_HOST": "smtp.example.test", "SMTP_STARTTLS": "false"}
    previous = {key: os.environ.get(key) for key in overrides}
    os.environ.update(overrides)
    get_settings.cache_clear()
    try:
        notifications.notify_password_reset("person@example.com", "tok_failure_test")
    finally:
        for key, value in previous.items():
            if value is None:
                os.environ.pop(key, None)
            else:
                os.environ[key] = value
        get_settings.cache_clear()
