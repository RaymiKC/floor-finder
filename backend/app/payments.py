from __future__ import annotations

import hashlib
import hmac
import json
from abc import ABC, abstractmethod
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import datetime, timezone
from decimal import ROUND_HALF_UP, Decimal
from typing import Iterator

import httpx

from .config import Settings, get_settings

CENT = Decimal("0.01")
DEFAULT_SIGNATURE_TOLERANCE_SECONDS = 300


class PaymentProviderError(Exception):
    """Safe payment provider failure. Messages never include keys or raw responses."""


class WebhookVerificationError(Exception):
    """Raised when a webhook signature or payload is invalid."""


@dataclass(frozen=True)
class CheckoutSession:
    session_id: str
    checkout_url: str
    expires_at: datetime


@dataclass(frozen=True)
class RefundResult:
    refund_id: str
    status: str


class PaymentProvider(ABC):
    name: str

    @abstractmethod
    def create_checkout_session(
        self,
        *,
        reference: str,
        description: str,
        amount: Decimal,
        expires_at: datetime,
    ) -> CheckoutSession: ...

    @abstractmethod
    def refund(self, *, payment_reference: str, amount: Decimal) -> RefundResult: ...

    def expire_checkout_session(self, *, session_id: str) -> None:
        return None


class ManualPaymentProvider(PaymentProvider):
    name = "manual"

    def create_checkout_session(
        self,
        *,
        reference: str,
        description: str,
        amount: Decimal,
        expires_at: datetime,
    ) -> CheckoutSession:
        raise PaymentProviderError("Manual payment mode does not use online checkout.")

    def refund(self, *, payment_reference: str, amount: Decimal) -> RefundResult:
        raise PaymentProviderError("Manual payment mode does not issue online refunds.")


def _to_cents(amount: Decimal) -> int:
    return int((Decimal(amount) * 100).quantize(Decimal("1"), rounding=ROUND_HALF_UP))


class StripePaymentProvider(PaymentProvider):
    name = "stripe"

    def __init__(
        self,
        *,
        secret_key: str,
        api_base: str = "https://api.stripe.com",
        frontend_url: str = "http://localhost:5173",
        client: httpx.Client | None = None,
        timeout: float = 10.0,
    ) -> None:
        if not secret_key.strip():
            raise PaymentProviderError("Stripe is not configured.")
        self._api_base = api_base.rstrip("/")
        self._secret_key = secret_key
        self._frontend_url = frontend_url.rstrip("/")
        self._client = client
        self._timeout = timeout

    @contextmanager
    def _http(self) -> Iterator[httpx.Client]:
        if self._client is not None:
            yield self._client
            return
        with httpx.Client(
            base_url=self._api_base,
            timeout=self._timeout,
        ) as client:
            yield client

    @property
    def _auth_headers(self) -> dict[str, str]:
        return {"Authorization": f"Bearer {self._secret_key}"}

    @staticmethod
    def _safe_error(action: str, status_code: int | None = None) -> PaymentProviderError:
        if status_code is None:
            return PaymentProviderError(
                f"The payment provider could not be reached during {action}. Please try again."
            )
        return PaymentProviderError(
            f"The payment provider rejected the {action} request (status {status_code})."
        )

    def create_checkout_session(
        self,
        *,
        reference: str,
        description: str,
        amount: Decimal,
        expires_at: datetime,
    ) -> CheckoutSession:
        form = {
            "mode": "payment",
            "payment_method_types[0]": "card",
            "success_url": f"{self._frontend_url}/reservation/{reference}?payment=success",
            "cancel_url": f"{self._frontend_url}/reservation/{reference}?payment=cancelled",
            "client_reference_id": reference,
            "metadata[reference]": reference,
            "payment_intent_data[metadata][reference]": reference,
            "line_items[0][quantity]": "1",
            "line_items[0][price_data][currency]": "cad",
            "line_items[0][price_data][unit_amount]": str(_to_cents(amount)),
            "line_items[0][price_data][product_data][name]": description,
            "expires_at": str(int(expires_at.timestamp())),
        }
        try:
            with self._http() as client:
                response = client.post(
                    "/v1/checkout/sessions", data=form, headers=self._auth_headers
                )
        except httpx.HTTPError:
            raise self._safe_error("checkout") from None
        if response.status_code >= 400:
            raise self._safe_error("checkout", response.status_code)
        try:
            payload = response.json()
            session_id = str(payload["id"])
            checkout_url = str(payload["url"])
        except (ValueError, KeyError, TypeError):
            raise self._safe_error("checkout", response.status_code) from None
        raw_expiry = payload.get("expires_at")
        session_expiry = expires_at
        if isinstance(raw_expiry, (int, float)):
            session_expiry = datetime.fromtimestamp(int(raw_expiry), tz=timezone.utc)
        return CheckoutSession(
            session_id=session_id,
            checkout_url=checkout_url,
            expires_at=session_expiry,
        )

    def expire_checkout_session(self, *, session_id: str) -> None:
        if not session_id:
            return
        try:
            with self._http() as client:
                response = client.post(
                    f"/v1/checkout/sessions/{session_id}/expire",
                    headers=self._auth_headers,
                )
        except httpx.HTTPError:
            raise self._safe_error("checkout expiry") from None
        if response.status_code >= 400:
            raise self._safe_error("checkout expiry", response.status_code)

    def refund(self, *, payment_reference: str, amount: Decimal) -> RefundResult:
        if not payment_reference:
            raise PaymentProviderError("This reservation has no payment to refund.")
        form = {
            "payment_intent": payment_reference,
            "amount": str(_to_cents(amount)),
        }
        try:
            with self._http() as client:
                response = client.post(
                    "/v1/refunds", data=form, headers=self._auth_headers
                )
        except httpx.HTTPError:
            raise self._safe_error("refund") from None
        if response.status_code >= 400:
            raise self._safe_error("refund", response.status_code)
        try:
            payload = response.json()
            status = str(payload.get("status", "succeeded"))
            refund_id = str(payload.get("id", ""))
        except (ValueError, TypeError):
            raise self._safe_error("refund", response.status_code) from None
        if status in {"failed", "canceled"}:
            raise PaymentProviderError("The payment provider could not complete the refund.")
        return RefundResult(refund_id=refund_id, status=status)


def verify_stripe_signature(
    payload: bytes,
    signature_header: str | None,
    secret: str,
    *,
    tolerance_seconds: int = DEFAULT_SIGNATURE_TOLERANCE_SECONDS,
    now: float | None = None,
) -> dict:
    """Verify a Stripe-Signature header and return the decoded JSON event."""
    if not secret.strip():
        raise WebhookVerificationError("Webhook signing secret is not configured.")
    if not signature_header or not signature_header.strip():
        raise WebhookVerificationError("Missing webhook signature.")
    timestamp: int | None = None
    signatures: list[str] = []
    for part in signature_header.split(","):
        key, _, value = part.strip().partition("=")
        if key == "t":
            try:
                timestamp = int(value)
            except ValueError:
                raise WebhookVerificationError("Invalid webhook signature.") from None
        elif key == "v1":
            if value:
                signatures.append(value)
    if timestamp is None or not signatures:
        raise WebhookVerificationError("Invalid webhook signature.")
    current = now if now is not None else datetime.now(timezone.utc).timestamp()
    if abs(current - timestamp) > tolerance_seconds:
        raise WebhookVerificationError("Webhook signature timestamp is outside tolerance.")
    signed = f"{timestamp}.".encode("utf-8") + payload
    expected = hmac.new(
        secret.encode("utf-8"), signed, hashlib.sha256
    ).hexdigest()
    if not any(hmac.compare_digest(expected, candidate) for candidate in signatures):
        raise WebhookVerificationError("Invalid webhook signature.")
    try:
        event = json.loads(payload.decode("utf-8"))
    except (UnicodeDecodeError, ValueError):
        raise WebhookVerificationError("Invalid webhook payload.") from None
    if not isinstance(event, dict):
        raise WebhookVerificationError("Invalid webhook payload.")
    return event


def build_stripe_signature(
    payload: bytes, secret: str, *, timestamp: int | None = None
) -> str:
    stamp = int(timestamp if timestamp is not None else datetime.now(timezone.utc).timestamp())
    signed = f"{stamp}.".encode("utf-8") + payload
    digest = hmac.new(secret.encode("utf-8"), signed, hashlib.sha256).hexdigest()
    return f"t={stamp},v1={digest}"


_provider_override: PaymentProvider | None = None


def set_payment_provider_override(provider: PaymentProvider | None) -> None:
    """Test hook to inject a fake provider. Pass None to restore settings-based selection."""
    global _provider_override
    _provider_override = provider


def get_payment_provider(settings: Settings | None = None) -> PaymentProvider:
    if _provider_override is not None:
        return _provider_override
    current = settings or get_settings()
    if current.normalized_payments_provider == "stripe":
        return StripePaymentProvider(
            secret_key=current.stripe_secret_key,
            api_base=current.stripe_api_base_url,
            frontend_url=current.frontend_base_url,
        )
    return ManualPaymentProvider()
