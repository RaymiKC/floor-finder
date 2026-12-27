from __future__ import annotations

import logging
import smtplib
import ssl
from collections.abc import Callable
from dataclasses import dataclass
from email.message import EmailMessage as StdlibEmailMessage
from decimal import Decimal

from sqlalchemy.orm import Session

from . import models
from .config import get_settings

logger = logging.getLogger("floorfinder.notifications")


@dataclass(frozen=True)
class EmailMessage:
    event: str
    to: str
    subject: str
    body: str
    sensitive: bool = False


_email_sink: Callable[[EmailMessage], None] | None = None


def set_email_sink(sink: Callable[[EmailMessage], None] | None) -> None:
    """Test hook to capture outgoing messages. Pass None to restore normal delivery."""
    global _email_sink
    _email_sink = sink


def _mask_email(email: str) -> str:
    local, _, domain = email.partition("@")
    if not domain:
        return "***"
    return f"{local[:1]}***@{domain}"


def _send_smtp(message: EmailMessage) -> bool:
    settings = get_settings()
    try:
        with smtplib.SMTP(
            settings.smtp_host.strip(), settings.smtp_port, timeout=10
        ) as smtp:
            if settings.smtp_starttls:
                smtp.starttls(context=ssl.create_default_context())
            if settings.smtp_username:
                if not settings.smtp_starttls:
                    raise RuntimeError(
                        "Refusing to send SMTP credentials without STARTTLS."
                    )
                smtp.login(settings.smtp_username, settings.smtp_password)
            std_message = StdlibEmailMessage()
            std_message["From"] = settings.smtp_from
            std_message["To"] = message.to
            std_message["Subject"] = message.subject
            std_message.set_content(message.body)
            smtp.send_message(std_message)
    except Exception:
        logger.error(
            "email_delivery_failed",
            extra={
                "event": message.event,
                "recipient": _mask_email(message.to),
            },
        )
        return False
    logger.info(
        "email_sent",
        extra={"event": message.event, "recipient": _mask_email(message.to)},
    )
    return True


def deliver_email(message: EmailMessage) -> bool:
    if _email_sink is not None:
        _email_sink(message)
        return True
    settings = get_settings()
    if settings.smtp_enabled:
        return _send_smtp(message)
    logger.info(
        "email_logged",
        extra={
            "event": message.event,
            "recipient": _mask_email(message.to),
            "subject": message.subject,
            "sensitive": message.sensitive,
        },
    )
    return True


def _money(value: Decimal) -> str:
    return f"${Decimal(value):.2f} CAD"


def _customer_recipient(db: Session, reservation: models.Reservation) -> str | None:
    if reservation.customer_user_id is None:
        return None
    user = db.get(models.User, reservation.customer_user_id)
    return user.email if user is not None else None


def _reservation_body(
    reservation: models.Reservation, *, include_pickup_code: bool
) -> str:
    lot = reservation.lot
    location = lot.location
    lines = [
        f"Reservation: {reservation.reference}",
        f"Store: {location.store_name}, {location.city} ({location.address})",
        f"Product: {lot.name} ({lot.flooring_type})",
        f"Quantity: {reservation.quantity_boxes} boxes",
        f"Deposit: {_money(reservation.deposit_amount)}",
        f"Balance due in store: {_money(reservation.balance_amount)}",
    ]
    if include_pickup_code and reservation.pickup_code:
        lines.append(f"Pickup code: {reservation.pickup_code}")
    return "\n".join(lines)


def _reservation_message(
    db: Session,
    reservation: models.Reservation,
    *,
    event: str,
    subject: str,
    include_pickup_code: bool,
) -> EmailMessage | None:
    recipient = _customer_recipient(db, reservation)
    if recipient is None:
        return None
    body = _reservation_body(reservation, include_pickup_code=include_pickup_code)
    return EmailMessage(
        event=event,
        to=recipient,
        subject=f"{subject} - {reservation.reference}",
        body=body,
    )


def notify_reservation_created(db: Session, reservation: models.Reservation) -> None:
    message = _reservation_message(
        db,
        reservation,
        event="reservation_created",
        subject="Your FloorFinder hold is confirmed",
        include_pickup_code=True,
    )
    if message is not None:
        deliver_email(message)


def notify_deposit_paid(db: Session, reservation: models.Reservation) -> None:
    message = _reservation_message(
        db,
        reservation,
        event="deposit_paid",
        subject="Your FloorFinder deposit is paid",
        include_pickup_code=True,
    )
    if message is not None:
        deliver_email(message)


def notify_reservation_cancelled(db: Session, reservation: models.Reservation) -> None:
    message = _reservation_message(
        db,
        reservation,
        event="reservation_cancelled",
        subject="Your FloorFinder reservation was cancelled",
        include_pickup_code=False,
    )
    if message is not None:
        deliver_email(message)


def notify_pickup_confirmed(db: Session, reservation: models.Reservation) -> None:
    message = _reservation_message(
        db,
        reservation,
        event="pickup_confirmed",
        subject="Thanks for picking up your flooring",
        include_pickup_code=True,
    )
    if message is not None:
        deliver_email(message)


def notify_password_reset(email: str, reset_token: str) -> None:
    settings = get_settings()
    base = settings.frontend_base_url
    reset_url = f"{base}/reset-password?token={reset_token}"
    body = (
        "We received a request to reset your FloorFinder password.\n\n"
        f"Use this link within {settings.password_reset_expire_minutes} minutes:\n"
        f"{reset_url}\n\n"
        "If you did not request this, you can safely ignore this email."
    )
    deliver_email(
        EmailMessage(
            event="password_reset",
            to=email,
            subject="Reset your FloorFinder password",
            body=body,
            sensitive=True,
        )
    )
