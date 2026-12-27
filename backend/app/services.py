from __future__ import annotations

from contextlib import contextmanager
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from decimal import ROUND_CEILING, ROUND_HALF_UP, Decimal
from typing import Literal

import segno
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session, joinedload, selectinload

from . import models, schemas
from .config import get_settings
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


def _held_boxes_map(db: Session, lot_ids: list[int]) -> dict[int, int]:
    if not lot_ids:
        return {}
    rows = db.execute(
        select(models.Reservation.lot_id, func.sum(models.Reservation.quantity_boxes))
        .where(
            models.Reservation.lot_id.in_(lot_ids),
            models.Reservation.status == "reserved",
        )
        .group_by(models.Reservation.lot_id)
    ).all()
    return {lot_id: int(total or 0) for lot_id, total in rows}


def _offer_summary(
    lot: models.FlooringLot, held_boxes: int
) -> schemas.OfferSummary:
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


def _reservation_out(reservation: models.Reservation) -> schemas.ReservationOut:
    lot = reservation.lot
    location = lot.location
    qr_payload = f"https://floorfinder.ca/scan/{reservation.reference}"
    return schemas.ReservationOut(
        reference=reservation.reference,
        status=reservation.status,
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
        qr_payload=qr_payload,
        qr_code_svg=_qr_data_uri(qr_payload),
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


def get_meta(db: Session) -> schemas.MetaOut:
    locations = db.scalars(select(models.StoreLocation).order_by(models.StoreLocation.id)).all()
    lots = db.scalars(select(models.FlooringLot).order_by(models.FlooringLot.id)).all()
    raw_cities = {location.city for location in locations}
    raw_types = {lot.flooring_type for lot in lots}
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
    lots = (
        db.scalars(
            select(models.FlooringLot)
            .join(models.StoreLocation)
            .where(
                models.StoreLocation.city == city,
                models.FlooringLot.flooring_type == flooring_type,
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
    lot = _load_lot(db, offer_id, with_location=True)
    if lot is None:
        raise ServiceError(404, "offer_not_found", "That flooring lot could not be found.")
    held = _held_boxes_map(db, [lot.id]).get(lot.id, 0)
    return _offer_quote(lot, held, area_sqft, waste_percent)


def create_reservation(
    db: Session, payload: schemas.ReservationCreate, user: models.User
) -> schemas.ReservationOut:
    with _write_transaction(db):
        lot = _load_lot(db, payload.offer_id, lock=True)
        if lot is None:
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

        db.add(
            models.Reservation(
                reference=reference,
                lot_id=lot.id,
                customer_user_id=user.id,
                status="reserved",
                customer_name=user.full_name,
                area_sqft=Decimal(str(payload.area_sqft)),
                waste_percent=Decimal(str(payload.waste_percent)),
                sqft_with_waste=numbers.sqft_with_waste,
                quantity_boxes=numbers.required_boxes,
                project_total=numbers.project_total,
                deposit_amount=numbers.deposit_amount,
                balance_amount=numbers.balance_amount,
                commission_amount=None,
                created_at=utcnow(),
            )
        )

    return get_reservation(db, reference)


def get_reservation(db: Session, reference: str) -> schemas.ReservationOut:
    return _reservation_out(_require_reservation(db, reference))


def get_reservation_for_user(
    db: Session, reference: str, user: models.User
) -> schemas.ReservationOut:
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
    return _reservation_out(reservation)


def cancel_reservation(
    db: Session, reference: str, user: models.User
) -> schemas.ReservationOut:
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
        if reservation.status == "reserved":
            reservation.status = "cancelled"
            reservation.cancelled_at = utcnow()
    return get_reservation(db, reference)


def get_locations(db: Session) -> list[schemas.LocationOut]:
    locations = db.scalars(select(models.StoreLocation).order_by(models.StoreLocation.id)).all()
    return [_location_out(location) for location in locations]


def get_retailer_inventory(
    db: Session, location_id: int
) -> schemas.RetailerInventoryResponse:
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
        reservations=[_reservation_out(reservation) for reservation in reservations],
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


def complete_sale(
    db: Session, reference: str, *, location_id: int | None = None
) -> schemas.CompleteSaleResponse:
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
        if reservation.status == "cancelled":
            raise ServiceError(
                409,
                "reservation_cancelled",
                "This reservation was cancelled and cannot be completed.",
            )
        if reservation.status == "reserved":
            if lot.on_hand_boxes < reservation.quantity_boxes:
                raise ServiceError(
                    409,
                    "stock_mismatch",
                    "There are not enough boxes on hand to complete this sale.",
                )
            lot.on_hand_boxes -= reservation.quantity_boxes
            lot.last_stock_checked_at = utcnow()
            reservation.status = "completed"
            reservation.completed_at = utcnow()
            reservation.commission_amount = reservation.deposit_amount

    return schemas.CompleteSaleResponse(
        reservation=get_reservation(db, reference),
        lot=_current_offer_summary(db, reservation.lot_id),
    )


def get_admin_overview(db: Session) -> schemas.AdminOverview:
    reservations = (
        db.scalars(
            select(models.Reservation)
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

    active = [r for r in reservations if r.status == "reserved"]
    completed = [r for r in reservations if r.status == "completed"]
    cancelled = [r for r in reservations if r.status == "cancelled"]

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

    referrals: list[schemas.AdminReferral] = []
    for reservation in reservations:
        if reservation.status == "completed":
            commission = (
                reservation.commission_amount
                if reservation.commission_amount is not None
                else reservation.deposit_amount
            )
            state: str = "earned"
        elif reservation.status == "reserved":
            commission = reservation.deposit_amount
            state = "pending"
        else:
            commission = Decimal("0")
            state = "void"

        lot = reservation.lot
        location = lot.location
        referrals.append(
            schemas.AdminReferral(
                reference=reservation.reference,
                status=reservation.status,
                commission_state=state,
                customer_name=reservation.customer_name,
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
        )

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
