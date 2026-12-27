from __future__ import annotations

import csv
import io
import secrets
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from decimal import ROUND_CEILING, ROUND_HALF_UP, Decimal
from typing import Literal

import segno
from sqlalchemy import and_, delete, func, or_, select, update
from sqlalchemy.orm import Session, joinedload, selectinload

from . import models, notifications, payments, schemas
from .config import get_settings
from .payments import PaymentProviderError
from .security import hash_password
from .seed_data import (
    BOX_COVERAGE_SQFT,
    CITY_ORDER,
    CURRENCY,
    DEMO_SEQUENCE_NAME,
    DEMO_USERS,
    DEPOSIT_RATE,
    FLOORING_TYPES,
    LOCATION_SEEDS,
    STARTING_REFERENCE,
    WASTE_OPTIONS,
    build_lot_seeds,
)

CENT = Decimal("0.01")
SortOption = Literal["price", "availability"]
ACTIVE_HOLD_STATUSES = ("pending_payment", "reserved")
PICKUP_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
PICKUP_CODE_LENGTH = 8
# Stripe requires at least 30 minutes from session creation; keep a small clock-skew buffer.
STRIPE_CHECKOUT_BUFFER = timedelta(seconds=60)


class ServiceError(Exception):
    def __init__(self, status_code: int, code: str, detail: str) -> None:
        super().__init__(detail)
        self.status_code = status_code
        self.code = code
        self.detail = detail


@dataclass(frozen=True)
class QuoteNumbers:
    required_boxes: int
    sqft_with_waste: Decimal
    project_total: Decimal
    deposit_amount: Decimal
    balance_amount: Decimal


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


@contextmanager
def _write_transaction(db: Session):
    """Commit the session's current transaction, rolling back on any error."""
    try:
        yield
        db.commit()
    except Exception:
        db.rollback()
        raise


def _utc(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def _money(value: Decimal) -> Decimal:
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def generate_pickup_code() -> str:
    return "".join(secrets.choice(PICKUP_CODE_ALPHABET) for _ in range(PICKUP_CODE_LENGTH))


def normalize_pickup_code(code: str | None) -> str:
    return (code or "").strip().upper()


def pickup_qr_payload(reference: str, pickup_code: str) -> str:
    return f"floorfinder-pickup:{reference}:{pickup_code}"


def calculate_quote(
    area_sqft: float,
    waste_percent: float,
    price_per_sqft: Decimal,
    sqft_per_box: int = BOX_COVERAGE_SQFT,
) -> QuoteNumbers:
    area = Decimal(str(area_sqft))
    waste = Decimal(str(waste_percent))
    price = Decimal(price_per_sqft)
    if area <= 0:
        raise ServiceError(422, "invalid_area", "Project area must be greater than zero.")
    if waste < 0:
        raise ServiceError(422, "invalid_waste", "Waste percentage cannot be negative.")

    box_size = Decimal(sqft_per_box)
    sqft_raw = area * (Decimal("100") + waste) / Decimal("100")
    required_boxes = max(1, int((sqft_raw / box_size).to_integral_value(rounding=ROUND_CEILING)))
    project_total = _money(Decimal(required_boxes) * box_size * price)
    deposit_amount = _money(project_total * DEPOSIT_RATE)
    balance_amount = _money(project_total - deposit_amount)
    return QuoteNumbers(
        required_boxes=required_boxes,
        sqft_with_waste=sqft_raw.quantize(CENT, rounding=ROUND_HALF_UP),
        project_total=project_total,
        deposit_amount=deposit_amount,
        balance_amount=balance_amount,
    )


def _qr_data_uri(payload: str) -> str:
    qr = segno.make(payload, error="m")
    return qr.svg_data_uri(scale=5, border=2, dark="#1c2a24", light="#ffffff")


def _expire_stale_in_session(db: Session, now: datetime) -> int:
    result = db.execute(
        update(models.Reservation)
        .where(
            models.Reservation.status == "pending_payment",
            models.Reservation.payment_status.in_(("unpaid", "failed")),
            models.Reservation.expires_at.is_not(None),
            models.Reservation.expires_at <= now,
        )
        .values(status="expired", checkout_url=None)
    )
    return int(result.rowcount or 0)


def expire_stale_reservations(db: Session) -> int:
    """Move unpaid holds past expires_at to expired. Returns rows updated."""
    now = utcnow()
    with _write_transaction(db):
        return _expire_stale_in_session(db, now)


def _active_hold_clause(now: datetime):
    return or_(
        models.Reservation.status == "reserved",
        and_(
            models.Reservation.status == "pending_payment",
            or_(
                models.Reservation.expires_at.is_(None),
                models.Reservation.expires_at > now,
            ),
        ),
    )


def _held_boxes_map(
    db: Session, lot_ids: list[int], *, exclude_reservation_id: int | None = None
) -> dict[int, int]:
    if not lot_ids:
        return {}
    stmt = (
        select(models.Reservation.lot_id, func.sum(models.Reservation.quantity_boxes))
        .where(
            models.Reservation.lot_id.in_(lot_ids),
            _active_hold_clause(utcnow()),
        )
        .group_by(models.Reservation.lot_id)
    )
    if exclude_reservation_id is not None:
        stmt = stmt.where(models.Reservation.id != exclude_reservation_id)
    rows = db.execute(stmt).all()
    return {lot_id: int(total or 0) for lot_id, total in rows}


def _offer_summary(lot: models.FlooringLot, held_boxes: int) -> schemas.OfferSummary:
    location = lot.location
    available = max(0, lot.on_hand_boxes - held_boxes)
    return schemas.OfferSummary(
        id=lot.id,
        name=lot.name,
        flooring_type=lot.flooring_type,
        image_url=lot.image_url,
        deal_tag=lot.deal_tag,
        price_per_sqft=float(lot.price_per_sqft),
        sqft_per_box=lot.sqft_per_box,
        store_name=location.store_name,
        city=location.city,
        address=location.address,
        location_id=location.id,
        on_hand_boxes=lot.on_hand_boxes,
        held_boxes=held_boxes,
        available_boxes=available,
        last_stock_checked_at=_utc(lot.last_stock_checked_at),
        description=lot.description,
        sku=lot.sku,
        is_active=lot.is_active,
    )


def _store_summary(location: models.StoreLocation, lot_count: int) -> schemas.StoreSummary:
    return schemas.StoreSummary(
        id=location.id,
        slug=location.slug,
        store_name=location.store_name,
        city=location.city,
        address=location.address,
        phone=location.phone,
        description=location.description,
        hours=location.hours,
        lot_count=lot_count,
    )


def _store_out(location: models.StoreLocation, lot_count: int) -> schemas.StoreOut:
    return schemas.StoreOut(
        id=location.id,
        slug=location.slug,
        store_name=location.store_name,
        city=location.city,
        address=location.address,
        phone=location.phone,
        description=location.description,
        hours=location.hours,
        is_active=location.is_active,
        updated_at=_utc(location.updated_at),
        lot_count=lot_count,
    )


def _offer_quote(
    lot: models.FlooringLot,
    held_boxes: int,
    area_sqft: float,
    waste_percent: float,
) -> schemas.OfferQuote:
    numbers = calculate_quote(
        area_sqft, waste_percent, lot.price_per_sqft, lot.sqft_per_box
    )
    summary = _offer_summary(lot, held_boxes)
    return schemas.OfferQuote(
        **summary.model_dump(),
        required_boxes=numbers.required_boxes,
        sqft_with_waste=float(numbers.sqft_with_waste),
        project_total=float(numbers.project_total),
        deposit_amount=float(numbers.deposit_amount),
        balance_amount=float(numbers.balance_amount),
        can_reserve=summary.available_boxes >= numbers.required_boxes,
    )


def _reservation_out(
    reservation: models.Reservation, *, include_pickup: bool = True
) -> schemas.ReservationOut:
    lot = reservation.lot
    location = lot.location
    pickup_code = reservation.pickup_code if include_pickup else None
    qr_payload = None
    qr_code_svg = None
    if include_pickup and reservation.pickup_code:
        qr_payload = pickup_qr_payload(reservation.reference, reservation.pickup_code)
        qr_code_svg = _qr_data_uri(qr_payload)
    return schemas.ReservationOut(
        reference=reservation.reference,
        status=reservation.status,
        payment_status=reservation.payment_status,
        payment_provider=reservation.payment_provider,
        customer_name=reservation.customer_name,
        offer=schemas.ReservationOffer(
            id=lot.id,
            name=lot.name,
            flooring_type=lot.flooring_type,
            image_url=lot.image_url,
            price_per_sqft=float(lot.price_per_sqft),
            sqft_per_box=lot.sqft_per_box,
            store_name=location.store_name,
            city=location.city,
            address=location.address,
            location_id=location.id,
        ),
        area_sqft=float(reservation.area_sqft),
        waste_percent=float(reservation.waste_percent),
        sqft_with_waste=float(reservation.sqft_with_waste),
        quantity_boxes=reservation.quantity_boxes,
        project_total=float(reservation.project_total),
        deposit_amount=float(reservation.deposit_amount),
        balance_amount=float(reservation.balance_amount),
        pickup_code=pickup_code,
        checkout_url=reservation.checkout_url,
        qr_payload=qr_payload,
        qr_code_svg=qr_code_svg,
        expires_at=_utc(reservation.expires_at),
        paid_at=_utc(reservation.paid_at),
        refunded_at=_utc(reservation.refunded_at),
        pickup_verified_at=_utc(reservation.pickup_verified_at),
        created_at=_utc(reservation.created_at),
        completed_at=_utc(reservation.completed_at),
        cancelled_at=_utc(reservation.cancelled_at),
    )


def _location_out(location: models.StoreLocation) -> schemas.LocationOut:
    return schemas.LocationOut(
        id=location.id,
        store_name=location.store_name,
        city=location.city,
        address=location.address,
        phone=location.phone,
    )


def _load_lot(
    db: Session, lot_id: int, *, lock: bool = False, with_location: bool = False
) -> models.FlooringLot | None:
    stmt = select(models.FlooringLot).where(models.FlooringLot.id == lot_id)
    if with_location:
        stmt = stmt.options(joinedload(models.FlooringLot.location))
    if lock:
        stmt = stmt.with_for_update()
    return db.execute(stmt).scalar_one_or_none()


def _load_reservation(
    db: Session,
    reference: str,
    *,
    lock: bool = False,
    with_relations: bool = True,
) -> models.Reservation | None:
    stmt = select(models.Reservation).where(models.Reservation.reference == reference)
    if with_relations:
        stmt = stmt.options(
            selectinload(models.Reservation.lot).selectinload(
                models.FlooringLot.location
            )
        )
    if lock:
        stmt = stmt.with_for_update()
    return db.execute(stmt).scalar_one_or_none()


def _require_reservation(
    db: Session,
    reference: str,
    *,
    lock: bool = False,
    with_relations: bool = True,
) -> models.Reservation:
    reservation = _load_reservation(
        db, reference, lock=lock, with_relations=with_relations
    )
    if reservation is None:
        raise ServiceError(
            404,
            "reservation_not_found",
            f"We couldn't find reservation {reference}.",
        )
    return reservation


def _require_location(db: Session, location_id: int) -> models.StoreLocation:
    location = db.get(models.StoreLocation, location_id)
    if location is None:
        raise ServiceError(404, "location_not_found", "That store location could not be found.")
    return location


def _current_offer_summary(db: Session, lot_id: int) -> schemas.OfferSummary:
    lot = _load_lot(db, lot_id, with_location=True)
    if lot is None:
        raise ServiceError(404, "offer_not_found", "That flooring lot could not be found.")
    held = _held_boxes_map(db, [lot.id]).get(lot.id, 0)
    return _offer_summary(lot, held)


def _unique_pickup_code(db: Session) -> str:
    for _ in range(25):
        code = generate_pickup_code()
        exists = db.scalar(
            select(models.Reservation.id).where(models.Reservation.pickup_code == code).limit(1)
        )
        if exists is None:
            return code
    raise ServiceError(500, "pickup_code_unavailable", "Could not allocate a pickup code.")


def get_meta(db: Session) -> schemas.MetaOut:
    locations = (
        db.scalars(
            select(models.StoreLocation)
            .where(models.StoreLocation.is_active.is_(True))
            .order_by(models.StoreLocation.id)
        )
        .unique()
        .all()
    )
    active_lots = (
        db.scalars(
            select(models.FlooringLot)
            .join(models.StoreLocation)
            .where(
                models.FlooringLot.is_active.is_(True),
                models.StoreLocation.is_active.is_(True),
            )
            .order_by(models.FlooringLot.id)
        )
        .unique()
        .all()
    )
    counts = {
        location_id: int(count)
        for location_id, count in db.execute(
            select(models.FlooringLot.location_id, func.count())
            .join(models.StoreLocation)
            .where(
                models.FlooringLot.is_active.is_(True),
                models.StoreLocation.is_active.is_(True),
            )
            .group_by(models.FlooringLot.location_id)
        ).all()
    }
    raw_cities = {location.city for location in locations}
    raw_types = {lot.flooring_type for lot in active_lots}
    cities = [city for city in CITY_ORDER if city in raw_cities]
    cities.extend(sorted(raw_cities - set(cities)))
    types = [flooring_type for flooring_type in FLOORING_TYPES if flooring_type in raw_types]
    types.extend(sorted(raw_types - set(types)))
    return schemas.MetaOut(
        cities=cities,
        flooring_types=types,
        waste_options=WASTE_OPTIONS,
        box_coverage_sqft=BOX_COVERAGE_SQFT,
        deposit_rate=float(DEPOSIT_RATE),
        currency=CURRENCY,
        location_count=len(locations),
        store_count=len({location.store_name for location in locations}),
        stores=[
            _store_summary(location, counts.get(location.id, 0)) for location in locations
        ],
    )


def search_offers(
    db: Session,
    *,
    city: str,
    flooring_type: str,
    area_sqft: float,
    waste_percent: float,
    sort: SortOption = "price",
) -> schemas.SearchResponse:
    expire_stale_reservations(db)
    lots = (
        db.scalars(
            select(models.FlooringLot)
            .join(models.StoreLocation)
            .where(
                models.StoreLocation.city == city,
                models.StoreLocation.is_active.is_(True),
                models.FlooringLot.flooring_type == flooring_type,
                models.FlooringLot.is_active.is_(True),
            )
            .options(joinedload(models.FlooringLot.location))
            .order_by(models.FlooringLot.price_per_sqft.asc(), models.FlooringLot.id.asc())
        )
        .unique()
        .all()
    )
    held_map = _held_boxes_map(db, [lot.id for lot in lots])
    quotes = [
        _offer_quote(lot, held_map.get(lot.id, 0), area_sqft, waste_percent)
        for lot in lots
    ]
    available_quotes = [quote for quote in quotes if quote.available_boxes >= quote.required_boxes]
    if sort == "availability":
        available_quotes.sort(key=lambda quote: (-quote.available_boxes, quote.project_total, quote.id))
    else:
        available_quotes.sort(key=lambda quote: (quote.project_total, quote.id))

    if available_quotes:
        lowest_total = min(quote.project_total for quote in available_quotes)
        for quote in available_quotes:
            quote.lowest_total = quote.project_total == lowest_total

    criteria = schemas.SearchCriteria(
        city=city,
        flooring_type=flooring_type,
        area_sqft=area_sqft,
        waste_percent=waste_percent,
        required_boxes=quotes[0].required_boxes
        if quotes
        else calculate_quote(area_sqft, waste_percent, Decimal("0"), BOX_COVERAGE_SQFT).required_boxes,
        sqft_with_waste=quotes[0].sqft_with_waste
        if quotes
        else float(
            calculate_quote(
                area_sqft, waste_percent, Decimal("0"), BOX_COVERAGE_SQFT
            ).sqft_with_waste
        ),
        sqft_per_box=BOX_COVERAGE_SQFT,
    )
    return schemas.SearchResponse(
        criteria=criteria,
        offers=available_quotes,
        result_count=len(available_quotes),
    )


def get_offer_quote(
    db: Session, offer_id: int, *, area_sqft: float, waste_percent: float
) -> schemas.OfferQuote:
    expire_stale_reservations(db)
    lot = _load_lot(db, offer_id, with_location=True)
    if lot is None or not lot.is_active or not lot.location.is_active:
        raise ServiceError(404, "offer_not_found", "That flooring lot could not be found.")
    held = _held_boxes_map(db, [lot.id]).get(lot.id, 0)
    return _offer_quote(lot, held, area_sqft, waste_percent)


def create_reservation(
    db: Session, payload: schemas.ReservationCreate, user: models.User
) -> schemas.ReservationOut:
    settings = get_settings()
    provider_name = settings.normalized_payments_provider
    provider = payments.get_payment_provider(settings) if provider_name == "stripe" else None
    now = utcnow()
    reference = ""
    with _write_transaction(db):
        _expire_stale_in_session(db, now)
        lot = _load_lot(db, payload.offer_id, lock=True)
        if lot is None or not lot.is_active:
            raise ServiceError(404, "offer_not_found", "That flooring lot could not be found.")
        location = db.get(models.StoreLocation, lot.location_id)
        if location is None or not location.is_active:
            raise ServiceError(404, "offer_not_found", "That flooring lot could not be found.")
        numbers = calculate_quote(
            payload.area_sqft, payload.waste_percent, lot.price_per_sqft, lot.sqft_per_box
        )
        held = _held_boxes_map(db, [lot.id]).get(lot.id, 0)
        available = max(0, lot.on_hand_boxes - held)
        if numbers.required_boxes > available:
            if available <= 0:
                detail = f"{lot.name} is sold out at this store."
            else:
                detail = (
                    f"Only {available} boxes are available for {lot.name}; "
                    f"this project needs {numbers.required_boxes}."
                )
            raise ServiceError(409, "insufficient_stock", detail)

        sequence = db.execute(
            select(models.DemoSequence)
            .where(models.DemoSequence.name == DEMO_SEQUENCE_NAME)
            .with_for_update()
        ).scalar_one_or_none()
        if sequence is None:
            sequence = models.DemoSequence(
                name=DEMO_SEQUENCE_NAME, next_value=STARTING_REFERENCE
            )
            db.add(sequence)
            db.flush()
        reference = f"FF-{sequence.next_value}"
        sequence.next_value += 1
        pickup_code = _unique_pickup_code(db)

        if provider_name == "stripe":
            expires_at = (
                now
                + timedelta(minutes=settings.effective_reservation_hold_minutes)
                + STRIPE_CHECKOUT_BUFFER
            )
            reservation = models.Reservation(
                reference=reference,
                lot_id=lot.id,
                customer_user_id=user.id,
                status="pending_payment",
                payment_status="unpaid",
                payment_provider="stripe",
                pickup_code=pickup_code,
                expires_at=expires_at,
                customer_name=user.full_name,
                area_sqft=Decimal(str(payload.area_sqft)),
                waste_percent=Decimal(str(payload.waste_percent)),
                sqft_with_waste=numbers.sqft_with_waste,
                quantity_boxes=numbers.required_boxes,
                project_total=numbers.project_total,
                deposit_amount=numbers.deposit_amount,
                balance_amount=numbers.balance_amount,
                commission_amount=None,
                created_at=now,
            )
            db.add(reservation)
            db.flush()
            assert provider is not None
            try:
                checkout = provider.create_checkout_session(
                    reference=reference,
                    description=f"FloorFinder deposit for {lot.name} ({reference})",
                    amount=numbers.deposit_amount,
                    expires_at=expires_at,
                )
            except PaymentProviderError as exc:
                raise ServiceError(502, "payment_provider_error", str(exc)) from None
            reservation.payment_reference = checkout.session_id
            reservation.checkout_url = checkout.checkout_url
        else:
            db.add(
                models.Reservation(
                    reference=reference,
                    lot_id=lot.id,
                    customer_user_id=user.id,
                    status="reserved",
                    payment_status="not_required",
                    payment_provider="manual",
                    pickup_code=pickup_code,
                    expires_at=None,
                    customer_name=user.full_name,
                    area_sqft=Decimal(str(payload.area_sqft)),
                    waste_percent=Decimal(str(payload.waste_percent)),
                    sqft_with_waste=numbers.sqft_with_waste,
                    quantity_boxes=numbers.required_boxes,
                    project_total=numbers.project_total,
                    deposit_amount=numbers.deposit_amount,
                    balance_amount=numbers.balance_amount,
                    commission_amount=None,
                    created_at=now,
                )
            )

    created = _require_reservation(db, reference)
    if provider_name != "stripe":
        notifications.notify_reservation_created(db, created)
    return _reservation_out(created, include_pickup=True)


def list_customer_reservations(
    db: Session, user: models.User
) -> list[schemas.ReservationOut]:
    expire_stale_reservations(db)
    reservations = (
        db.scalars(
            select(models.Reservation)
            .where(models.Reservation.customer_user_id == user.id)
            .options(
                selectinload(models.Reservation.lot).selectinload(
                    models.FlooringLot.location
                )
            )
            .order_by(
                models.Reservation.created_at.desc(), models.Reservation.id.desc()
            )
        )
        .unique()
        .all()
    )
    return [_reservation_out(reservation, include_pickup=True) for reservation in reservations]


def get_reservation(db: Session, reference: str) -> schemas.ReservationOut:
    return _reservation_out(_require_reservation(db, reference), include_pickup=True)


def get_reservation_for_user(
    db: Session, reference: str, user: models.User
) -> schemas.ReservationOut:
    expire_stale_reservations(db)
    reservation = _require_reservation(db, reference)
    allowed = False
    if user.role == "admin":
        allowed = True
    elif user.role == "customer":
        allowed = reservation.customer_user_id == user.id
    elif user.role == "retailer":
        allowed = (
            user.location_id is not None
            and reservation.lot.location_id == user.location_id
        )
    if not allowed:
        raise ServiceError(
            404,
            "reservation_not_found",
            f"We couldn't find reservation {reference}.",
        )
    include_pickup = user.role in {"customer", "admin"}
    return _reservation_out(reservation, include_pickup=include_pickup)


def pay_reservation(
    db: Session, reference: str, user: models.User
) -> schemas.PayResponse:
    settings = get_settings()
    if settings.normalized_payments_provider != "stripe":
        raise ServiceError(
            409,
            "manual_payment",
            "Online deposit payment is not enabled. Pay the deposit in store when you pick up.",
        )
    provider = payments.get_payment_provider(settings)
    expire_stale_reservations(db)
    now = utcnow()
    expires_at = (
        now
        + timedelta(minutes=settings.effective_reservation_hold_minutes)
        + STRIPE_CHECKOUT_BUFFER
    )
    checkout_url = ""
    with _write_transaction(db):
        reservation = _require_reservation(
            db, reference, lock=True, with_relations=False
        )
        if reservation.customer_user_id != user.id:
            raise ServiceError(
                404, "reservation_not_found", f"We couldn't find reservation {reference}."
            )
        if reservation.status in {"reserved", "completed"}:
            raise ServiceError(
                409, "already_paid", "This reservation is already confirmed and paid."
            )
        if reservation.status == "cancelled":
            raise ServiceError(
                409,
                "reservation_cancelled",
                "Cancelled reservations cannot be paid.",
            )
        if reservation.status == "pending_payment":
            if reservation.payment_status not in {"unpaid", "failed"}:
                raise ServiceError(
                    409,
                    "not_payable",
                    "This reservation cannot accept an online payment.",
                )
        elif reservation.status == "expired":
            if reservation.payment_status != "unpaid":
                raise ServiceError(
                    409,
                    "not_payable",
                    "This expired reservation cannot be paid.",
                )
        else:
            raise ServiceError(
                409, "not_payable", "This reservation cannot accept an online payment."
            )

        lot = _load_lot(db, reservation.lot_id, lock=True)
        if lot is None or not lot.is_active:
            raise ServiceError(
                409,
                "offer_unavailable",
                "This flooring lot is no longer available.",
            )
        held = _held_boxes_map(
            db, [lot.id], exclude_reservation_id=reservation.id
        ).get(lot.id, 0)
        available = max(0, lot.on_hand_boxes - held)
        if reservation.quantity_boxes > available:
            raise ServiceError(
                409,
                "insufficient_stock",
                f"Only {available} boxes are still available for {lot.name}.",
            )
        previous_session = reservation.payment_reference
        if reservation.payment_provider == "stripe" and previous_session:
            try:
                provider.expire_checkout_session(session_id=previous_session)
            except PaymentProviderError:
                pass
        try:
            checkout = provider.create_checkout_session(
                reference=reservation.reference,
                description=f"FloorFinder deposit for {lot.name} ({reservation.reference})",
                amount=reservation.deposit_amount,
                expires_at=expires_at,
            )
        except PaymentProviderError as exc:
            raise ServiceError(502, "payment_provider_error", str(exc)) from None
        reservation.status = "pending_payment"
        reservation.payment_status = "unpaid"
        reservation.payment_provider = "stripe"
        reservation.expires_at = expires_at
        reservation.payment_reference = checkout.session_id
        reservation.checkout_url = checkout.checkout_url
        checkout_url = checkout.checkout_url
    return schemas.PayResponse(checkout_url=checkout_url, expires_at=expires_at)


def _deposit_cents(value: Decimal) -> int:
    return int((Decimal(value) * 100).to_integral_value(rounding=ROUND_HALF_UP))


def _stripe_completed_fields_valid(
    obj: dict, reservation: models.Reservation
) -> bool:
    if obj.get("payment_status") != "paid":
        return False
    try:
        amount_total = int(obj.get("amount_total"))
    except (TypeError, ValueError):
        return False
    if amount_total != _deposit_cents(reservation.deposit_amount):
        return False
    currency = obj.get("currency")
    return isinstance(currency, str) and currency.lower() == "cad"


def handle_stripe_webhook(
    db: Session, payload: bytes, signature_header: str | None
) -> dict:
    settings = get_settings()
    try:
        event = payments.verify_stripe_signature(
            payload, signature_header, settings.stripe_webhook_secret
        )
    except payments.WebhookVerificationError as exc:
        raise ServiceError(400, "invalid_signature", str(exc)) from None

    event_type = event.get("type")
    if event_type not in {"checkout.session.completed", "checkout.session.expired"}:
        return {"received": True}
    data = event.get("data")
    obj = data.get("object") if isinstance(data, dict) else None
    if not isinstance(obj, dict):
        return {"received": True}
    metadata = obj.get("metadata") if isinstance(obj.get("metadata"), dict) else {}
    reference = obj.get("client_reference_id") or metadata.get("reference")
    session_id = obj.get("id")
    payment_intent = obj.get("payment_intent")
    if payment_intent is not None and not isinstance(payment_intent, str):
        payment_intent = str(payment_intent)
    if session_id is not None and not isinstance(session_id, str):
        session_id = str(session_id)

    transitioned_reference: str | None = None
    transitioned_completed = False
    with _write_transaction(db):
        reservation: models.Reservation | None = None
        if isinstance(reference, str) and reference:
            reservation = db.scalar(
                select(models.Reservation)
                .where(models.Reservation.reference == reference)
                .with_for_update()
            )
        if reservation is None and session_id:
            reservation = db.scalar(
                select(models.Reservation)
                .where(models.Reservation.payment_reference == session_id)
                .with_for_update()
            )
        if reservation is None:
            return {"received": True}
        if event_type == "checkout.session.completed":
            if not _stripe_completed_fields_valid(obj, reservation):
                return {"received": True}
            payment_reference = (
                payment_intent or session_id or reservation.payment_reference
            )
            if reservation.status == "pending_payment":
                reservation.status = "reserved"
                reservation.payment_status = "paid"
                reservation.paid_at = utcnow()
                reservation.payment_reference = payment_reference
                reservation.checkout_url = None
                transitioned_reference = reservation.reference
                transitioned_completed = True
            elif reservation.status == "expired" and reservation.payment_status in {
                "unpaid",
                "failed",
            }:
                lot = _load_lot(db, reservation.lot_id, lock=True)
                held = _held_boxes_map(
                    db, [reservation.lot_id], exclude_reservation_id=reservation.id
                ).get(reservation.lot_id, 0)
                available = (
                    max(0, lot.on_hand_boxes - held)
                    if lot is not None and lot.is_active
                    else 0
                )
                reservation.payment_reference = payment_reference
                reservation.payment_status = "paid"
                reservation.paid_at = utcnow()
                reservation.checkout_url = None
                if lot is not None and lot.is_active and available >= reservation.quantity_boxes:
                    reservation.status = "reserved"
                    transitioned_reference = reservation.reference
                    transitioned_completed = True
            elif (
                reservation.status == "cancelled"
                and reservation.payment_provider == "stripe"
                and reservation.payment_status in {"unpaid", "failed"}
            ):
                # The customer cancelled while the hosted checkout was still open.
                # Keep the money visible and refundable instead of dropping the event.
                reservation.payment_reference = payment_reference
                reservation.payment_status = "paid"
                reservation.paid_at = utcnow()
                reservation.checkout_url = None
        else:
            if (
                reservation.status == "pending_payment"
                and reservation.payment_status in {"unpaid", "failed"}
                and session_id
                and reservation.payment_reference == session_id
            ):
                reservation.status = "expired"
                reservation.checkout_url = None

    if transitioned_reference and transitioned_completed:
        loaded = _require_reservation(db, transitioned_reference)
        notifications.notify_deposit_paid(db, loaded)
    return {"received": True}


def cancel_reservation(
    db: Session, reference: str, user: models.User
) -> schemas.ReservationOut:
    expire_stale_reservations(db)
    now = utcnow()
    refund_failed = False
    cancelled = False
    with _write_transaction(db):
        reservation = _require_reservation(
            db, reference, lock=True, with_relations=False
        )
        if reservation.customer_user_id != user.id:
            raise ServiceError(
                404,
                "reservation_not_found",
                f"We couldn't find reservation {reference}.",
            )
        if reservation.status == "completed":
            raise ServiceError(
                409,
                "completed_sale",
                "Completed sales cannot be cancelled.",
            )
        if reservation.status in {"cancelled", "expired"}:
            if (
                reservation.payment_provider == "stripe"
                and reservation.payment_status in {"paid", "refund_pending"}
            ):
                try:
                    provider = payments.get_payment_provider()
                    provider.refund(
                        payment_reference=reservation.payment_reference or "",
                        amount=reservation.deposit_amount,
                    )
                except PaymentProviderError:
                    reservation.payment_status = "refund_pending"
                    refund_failed = True
                else:
                    reservation.payment_status = "refunded"
                    reservation.refunded_at = now
                    cancelled = True
        elif reservation.status == "pending_payment":
            reservation.status = "cancelled"
            reservation.cancelled_at = now
            reservation.checkout_url = None
            cancelled = True
        elif reservation.status == "reserved":
            needs_refund = (
                reservation.payment_provider == "stripe"
                and reservation.payment_status in {"paid", "refund_pending"}
            )
            if needs_refund:
                try:
                    provider = payments.get_payment_provider()
                    provider.refund(
                        payment_reference=reservation.payment_reference or "",
                        amount=reservation.deposit_amount,
                    )
                except PaymentProviderError:
                    reservation.payment_status = "refund_pending"
                    refund_failed = True
                else:
                    reservation.status = "cancelled"
                    reservation.cancelled_at = now
                    reservation.payment_status = "refunded"
                    reservation.refunded_at = now
                    cancelled = True
            else:
                reservation.status = "cancelled"
                reservation.cancelled_at = now
                cancelled = True
        else:
            raise ServiceError(
                409, "reservation_not_cancellable", "This reservation cannot be cancelled."
            )
    if refund_failed:
        raise ServiceError(
            502,
            "payment_refund_failed",
            "We could not refund your deposit right now. Please try cancelling again "
            "or contact FloorFinder support.",
        )
    if cancelled:
        loaded = _require_reservation(db, reference)
        notifications.notify_reservation_cancelled(db, loaded)
    return get_reservation(db, reference)


def refund_reservation_admin(db: Session, reference: str) -> schemas.ReservationOut:
    now = utcnow()
    refund_failed = False
    cancelled = False
    with _write_transaction(db):
        reservation = _require_reservation(
            db, reference, lock=True, with_relations=False
        )
        if reservation.payment_status == "refunded":
            pass
        elif reservation.status == "completed":
            raise ServiceError(
                409, "completed_sale", "Completed sales cannot be refunded here."
            )
        elif reservation.payment_status in {"paid", "refund_pending"} and (
            reservation.payment_provider == "stripe"
        ):
            try:
                provider = payments.get_payment_provider()
                provider.refund(
                    payment_reference=reservation.payment_reference or "",
                    amount=reservation.deposit_amount,
                )
            except PaymentProviderError:
                reservation.payment_status = "refund_pending"
                refund_failed = True
            else:
                reservation.status = "cancelled"
                if reservation.cancelled_at is None:
                    reservation.cancelled_at = now
                reservation.payment_status = "refunded"
                reservation.refunded_at = now
                reservation.checkout_url = None
                cancelled = True
        else:
            raise ServiceError(
                409,
                "not_refundable",
                "Only paid reservations can be refunded.",
            )
    if refund_failed:
        raise ServiceError(
            502,
            "payment_refund_failed",
            "The payment provider could not complete the refund. Please try again.",
        )
    if cancelled:
        loaded = _require_reservation(db, reference)
        notifications.notify_reservation_cancelled(db, loaded)
    return get_reservation(db, reference)


def get_locations(db: Session) -> list[schemas.LocationOut]:
    locations = db.scalars(select(models.StoreLocation).order_by(models.StoreLocation.id)).all()
    return [_location_out(location) for location in locations]


def list_public_stores(db: Session) -> list[schemas.StoreSummary]:
    locations = (
        db.scalars(
            select(models.StoreLocation)
            .where(models.StoreLocation.is_active.is_(True))
            .order_by(models.StoreLocation.id)
        )
        .unique()
        .all()
    )
    counts = {
        location_id: int(count)
        for location_id, count in db.execute(
            select(models.FlooringLot.location_id, func.count())
            .where(models.FlooringLot.is_active.is_(True))
            .group_by(models.FlooringLot.location_id)
        ).all()
    }
    return [
        _store_summary(location, counts.get(location.id, 0))
        for location in locations
    ]


def get_public_store(db: Session, slug: str) -> schemas.StoreDetail:
    expire_stale_reservations(db)
    location = db.scalar(
        select(models.StoreLocation).where(
            models.StoreLocation.slug == slug,
            models.StoreLocation.is_active.is_(True),
        )
    )
    if location is None:
        raise ServiceError(404, "store_not_found", "That store could not be found.")
    lots = (
        db.scalars(
            select(models.FlooringLot)
            .where(
                models.FlooringLot.location_id == location.id,
                models.FlooringLot.is_active.is_(True),
            )
            .options(joinedload(models.FlooringLot.location))
            .order_by(models.FlooringLot.id)
        )
        .unique()
        .all()
    )
    held_map = _held_boxes_map(db, [lot.id for lot in lots])
    summaries = [_offer_summary(lot, held_map.get(lot.id, 0)) for lot in lots]
    return schemas.StoreDetail(
        **_store_summary(location, len(summaries)).model_dump(),
        lots=summaries,
    )


def get_retailer_inventory(
    db: Session, location_id: int
) -> schemas.RetailerInventoryResponse:
    expire_stale_reservations(db)
    location = _require_location(db, location_id)
    lots = (
        db.scalars(
            select(models.FlooringLot)
            .where(models.FlooringLot.location_id == location_id)
            .options(joinedload(models.FlooringLot.location))
            .order_by(models.FlooringLot.id.asc())
        )
        .unique()
        .all()
    )
    held_map = _held_boxes_map(db, [lot.id for lot in lots])
    reservations = (
        db.scalars(
            select(models.Reservation)
            .join(models.FlooringLot)
            .where(models.FlooringLot.location_id == location_id)
            .options(
                selectinload(models.Reservation.lot).selectinload(
                    models.FlooringLot.location
                )
            )
            .order_by(models.Reservation.created_at.desc(), models.Reservation.id.desc())
        )
        .unique()
        .all()
    )
    return schemas.RetailerInventoryResponse(
        location=_location_out(location),
        lots=[_offer_summary(lot, held_map.get(lot.id, 0)) for lot in lots],
        reservations=[
            _reservation_out(reservation, include_pickup=False)
            for reservation in reservations
        ],
    )


def update_stock(
    db: Session,
    lot_id: int,
    on_hand_boxes: int,
    *,
    location_id: int | None = None,
) -> schemas.OfferSummary:
    with _write_transaction(db):
        lot = _load_lot(db, lot_id, lock=True)
        if lot is None or (location_id is not None and lot.location_id != location_id):
            raise ServiceError(404, "offer_not_found", "That flooring lot could not be found.")
        held = _held_boxes_map(db, [lot.id]).get(lot.id, 0)
        if on_hand_boxes < held:
            raise ServiceError(
                409,
                "held_stock_protected",
                f"{held} boxes are held for active reservations and stay protected. "
                f"Choose {held} or more.",
            )
        lot.on_hand_boxes = on_hand_boxes
        lot.last_stock_checked_at = utcnow()
    return _current_offer_summary(db, lot_id)


def mark_sold_out(
    db: Session, lot_id: int, *, location_id: int | None = None
) -> schemas.OfferSummary:
    with _write_transaction(db):
        lot = _load_lot(db, lot_id, lock=True)
        if lot is None or (location_id is not None and lot.location_id != location_id):
            raise ServiceError(404, "offer_not_found", "That flooring lot could not be found.")
        held = _held_boxes_map(db, [lot.id]).get(lot.id, 0)
        lot.on_hand_boxes = held
        lot.last_stock_checked_at = utcnow()
    return _current_offer_summary(db, lot_id)


def _apply_pickup_completion(
    reservation: models.Reservation, lot: models.FlooringLot
) -> bool:
    if reservation.status == "completed":
        return False
    if reservation.status == "pending_payment":
        raise ServiceError(
            409,
            "payment_pending",
            "This reservation is waiting for the deposit payment.",
        )
    if reservation.status == "expired":
        raise ServiceError(
            409, "reservation_expired", "This reservation expired and cannot be picked up."
        )
    if reservation.status == "cancelled":
        raise ServiceError(
            409,
            "reservation_cancelled",
            "This reservation was cancelled and cannot be completed.",
        )
    if reservation.status != "reserved":
        raise ServiceError(
            409, "reservation_not_ready", "This reservation cannot be completed."
        )
    if reservation.payment_status not in {"paid", "not_required"}:
        raise ServiceError(
            409,
            "payment_pending",
            "This reservation has not been paid and cannot be picked up.",
        )
    if lot.on_hand_boxes < reservation.quantity_boxes:
        raise ServiceError(
            409,
            "stock_mismatch",
            "There are not enough boxes on hand to complete this sale.",
        )
    now = utcnow()
    lot.on_hand_boxes -= reservation.quantity_boxes
    lot.last_stock_checked_at = now
    reservation.status = "completed"
    reservation.completed_at = now
    reservation.pickup_verified_at = now
    reservation.commission_amount = reservation.deposit_amount
    return True


def _pickup_response(db: Session, reference: str, lot_id: int) -> schemas.CompleteSaleResponse:
    reservation = _require_reservation(db, reference)
    return schemas.CompleteSaleResponse(
        reservation=_reservation_out(reservation, include_pickup=False),
        lot=_current_offer_summary(db, lot_id),
    )


def complete_sale(
    db: Session,
    reference: str,
    *,
    location_id: int | None = None,
    pickup_code: str | None = None,
) -> schemas.CompleteSaleResponse:
    expire_stale_reservations(db)
    supplied_code = normalize_pickup_code(pickup_code)
    changed = False
    lot_id = 0
    with _write_transaction(db):
        reservation = _require_reservation(
            db, reference, lock=True, with_relations=False
        )
        lot = _load_lot(db, reservation.lot_id, lock=True)
        if lot is None or (location_id is not None and lot.location_id != location_id):
            raise ServiceError(
                404,
                "reservation_not_found",
                f"We couldn't find reservation {reference}.",
            )
        if not reservation.pickup_code or supplied_code != reservation.pickup_code.upper():
            raise ServiceError(
                403,
                "invalid_pickup_code",
                "That pickup code does not match this reservation.",
            )
        changed = _apply_pickup_completion(reservation, lot)
        lot_id = lot.id
    if changed:
        loaded = _require_reservation(db, reference)
        notifications.notify_pickup_confirmed(db, loaded)
    return _pickup_response(db, reference, lot_id)


def complete_sale_by_pickup(
    db: Session, pickup_code: str, *, location_id: int
) -> schemas.CompleteSaleResponse:
    expire_stale_reservations(db)
    supplied_code = normalize_pickup_code(pickup_code)
    changed = False
    reference = ""
    lot_id = 0
    with _write_transaction(db):
        if supplied_code:
            reference = (
                db.scalar(
                    select(models.Reservation.reference)
                    .join(models.FlooringLot)
                    .where(
                        models.Reservation.pickup_code == supplied_code,
                        models.FlooringLot.location_id == location_id,
                    )
                    .limit(1)
                )
                or ""
            )
        if not reference:
            raise ServiceError(
                404,
                "reservation_not_found",
                "No reservation matches that pickup code at your store.",
            )
        reservation = _require_reservation(
            db, reference, lock=True, with_relations=False
        )
        lot = _load_lot(db, reservation.lot_id, lock=True)
        if lot is None or lot.location_id != location_id:
            raise ServiceError(
                404,
                "reservation_not_found",
                "No reservation matches that pickup code at your store.",
            )
        changed = _apply_pickup_completion(reservation, lot)
        lot_id = lot.id
    if changed:
        loaded = _require_reservation(db, reference)
        notifications.notify_pickup_confirmed(db, loaded)
    return _pickup_response(db, reference, lot_id)


def _admin_referral(reservation: models.Reservation) -> schemas.AdminReferral:
    if reservation.status == "completed":
        commission = (
            reservation.commission_amount
            if reservation.commission_amount is not None
            else reservation.deposit_amount
        )
        state: str = "earned"
    elif reservation.status in ACTIVE_HOLD_STATUSES:
        commission = reservation.deposit_amount
        state = "pending"
    else:
        commission = Decimal("0")
        state = "void"

    lot = reservation.lot
    location = lot.location
    customer = reservation.customer
    return schemas.AdminReferral(
        reference=reservation.reference,
        status=reservation.status,
        payment_status=reservation.payment_status,
        commission_state=state,
        customer_name=reservation.customer_name,
        customer_email=customer.email if customer is not None else None,
        offer_id=lot.id,
        offer_name=lot.name,
        store_name=location.store_name,
        city=location.city,
        location_id=location.id,
        quantity_boxes=reservation.quantity_boxes,
        project_total=float(reservation.project_total),
        deposit_amount=float(reservation.deposit_amount),
        balance_amount=float(reservation.balance_amount),
        commission_amount=float(commission),
        created_at=_utc(reservation.created_at),
        completed_at=_utc(reservation.completed_at),
        cancelled_at=_utc(reservation.cancelled_at),
    )


def _reservations_with_relations(db: Session):
    return (
        db.scalars(
            select(models.Reservation)
            .options(
                selectinload(models.Reservation.lot).selectinload(
                    models.FlooringLot.location
                ),
                selectinload(models.Reservation.customer),
            )
            .order_by(models.Reservation.created_at.desc(), models.Reservation.id.desc())
        )
        .unique()
        .all()
    )


def get_admin_overview(db: Session) -> schemas.AdminOverview:
    expire_stale_reservations(db)
    reservations = _reservations_with_relations(db)

    active = [r for r in reservations if r.status in ACTIVE_HOLD_STATUSES]
    completed = [r for r in reservations if r.status == "completed"]
    cancelled = [r for r in reservations if r.status in {"cancelled", "expired"}]

    completed_sales = sum((Decimal(r.project_total) for r in completed), Decimal("0"))
    commission_earned = sum(
        (
            Decimal(r.commission_amount)
            if r.commission_amount is not None
            else Decimal(r.deposit_amount)
            for r in completed
        ),
        Decimal("0"),
    )
    pending_commission = sum((Decimal(r.deposit_amount) for r in active), Decimal("0"))

    referrals = [_admin_referral(reservation) for reservation in reservations]

    return schemas.AdminOverview(
        metrics=schemas.AdminMetrics(
            total_reservations=len(reservations),
            active_reservations=len(active),
            completed_count=len(completed),
            cancelled_count=len(cancelled),
            completed_sales_total=float(_money(completed_sales)),
            commission_earned=float(_money(commission_earned)),
            pending_commission=float(_money(pending_commission)),
        ),
        referrals=referrals,
        commission_rate=float(DEPOSIT_RATE),
        currency=CURRENCY,
    )


def list_admin_reservations(
    db: Session,
    *,
    status: str | None = None,
    payment_status: str | None = None,
    location_id: int | None = None,
) -> list[schemas.AdminReferral]:
    expire_stale_reservations(db)
    stmt = select(models.Reservation).options(
        selectinload(models.Reservation.lot).selectinload(
            models.FlooringLot.location
        ),
        selectinload(models.Reservation.customer),
    )
    if status:
        stmt = stmt.where(models.Reservation.status == status)
    if payment_status:
        stmt = stmt.where(models.Reservation.payment_status == payment_status)
    if location_id is not None:
        stmt = stmt.join(models.FlooringLot).where(
            models.FlooringLot.location_id == location_id
        )
    stmt = stmt.order_by(
        models.Reservation.created_at.desc(), models.Reservation.id.desc()
    )
    reservations = db.scalars(stmt).unique().all()
    return [_admin_referral(reservation) for reservation in reservations]


def _csv_safe(value: object) -> str:
    text = "" if value is None else str(value)
    if text and (text[0] in ("=", "+", "-", "@", "\t", "\r") or text.lstrip()[:1] in ("=", "+", "-", "@")):
        return "'" + text
    return text


def admin_reservations_csv(
    db: Session,
    *,
    status: str | None = None,
    payment_status: str | None = None,
    location_id: int | None = None,
) -> str:
    referrals = list_admin_reservations(
        db,
        status=status,
        payment_status=payment_status,
        location_id=location_id,
    )
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(
        [
            "reference",
            "status",
            "payment_status",
            "commission_state",
            "customer_name",
            "customer_email",
            "offer_id",
            "offer_name",
            "store_name",
            "city",
            "location_id",
            "quantity_boxes",
            "project_total",
            "deposit_amount",
            "balance_amount",
            "commission_amount",
            "created_at",
            "completed_at",
            "cancelled_at",
        ]
    )
    for item in referrals:
        writer.writerow(
            [
                item.reference,
                item.status,
                item.payment_status,
                item.commission_state,
                _csv_safe(item.customer_name),
                _csv_safe(item.customer_email or ""),
                item.offer_id,
                _csv_safe(item.offer_name),
                _csv_safe(item.store_name),
                _csv_safe(item.city),
                item.location_id,
                item.quantity_boxes,
                item.project_total,
                item.deposit_amount,
                item.balance_amount,
                item.commission_amount,
                item.created_at.isoformat() if item.created_at else "",
                item.completed_at.isoformat() if item.completed_at else "",
                item.cancelled_at.isoformat() if item.cancelled_at else "",
            ]
        )
    return buffer.getvalue()


def seed_if_needed(db: Session) -> None:
    settings = get_settings()
    with _write_transaction(db):
        locations: dict[str, models.StoreLocation] = {
            location.slug: location
            for location in db.scalars(select(models.StoreLocation)).all()
        }
        if not locations:
            for location_seed in LOCATION_SEEDS:
                location = models.StoreLocation(**location_seed)
                db.add(location)
                locations[location_seed["slug"]] = location
            db.flush()

            for lot_seed in build_lot_seeds(utcnow()):
                location = locations[lot_seed["location_slug"]]
                db.add(
                    models.FlooringLot(
                        slug=lot_seed["slug"],
                        location_id=location.id,
                        name=lot_seed["name"],
                        flooring_type=lot_seed["flooring_type"],
                        price_per_sqft=lot_seed["price_per_sqft"],
                        sqft_per_box=lot_seed["sqft_per_box"],
                        on_hand_boxes=lot_seed["on_hand_boxes"],
                        image_url=lot_seed["image_url"],
                        deal_tag=lot_seed["deal_tag"],
                        last_stock_checked_at=lot_seed["last_stock_checked_at"],
                    )
                )

        user_count = db.scalar(select(func.count()).select_from(models.User))
        if user_count == 0:
            for user_seed in DEMO_USERS:
                location = locations.get(user_seed["location_slug"] or "")
                db.add(
                    models.User(
                        email=user_seed["email"],
                        full_name=user_seed["full_name"],
                        hashed_password=hash_password(settings.demo_user_password),
                        role=user_seed["role"],
                        location_id=location.id if location else None,
                        is_active=True,
                        is_platform_admin=user_seed["role"] == "admin",
                    )
                )

        sequence = db.get(models.DemoSequence, DEMO_SEQUENCE_NAME)
        if sequence is None:
            db.add(
                models.DemoSequence(
                    name=DEMO_SEQUENCE_NAME, next_value=STARTING_REFERENCE
                )
            )


def reset_demo(db: Session) -> None:
    with _write_transaction(db):
        db.execute(delete(models.Reservation))
        now = utcnow()
        for lot_seed in build_lot_seeds(now):
            lot = db.scalar(
                select(models.FlooringLot).where(models.FlooringLot.slug == lot_seed["slug"])
            )
            if lot is not None:
                lot.on_hand_boxes = lot_seed["on_hand_boxes"]
                lot.last_stock_checked_at = lot_seed["last_stock_checked_at"]
        sequence = db.get(models.DemoSequence, DEMO_SEQUENCE_NAME)
        if sequence is None:
            db.add(
                models.DemoSequence(
                    name=DEMO_SEQUENCE_NAME, next_value=STARTING_REFERENCE
                )
            )
        else:
            sequence.next_value = STARTING_REFERENCE
