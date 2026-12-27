from __future__ import annotations

import csv
import io
import re
from decimal import Decimal

from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from . import models, schemas
from .services import (
    ServiceError,
    _current_offer_summary,
    _held_boxes_map,
    _load_lot,
    _require_location,
    _write_transaction,
    utcnow,
)

MAX_CSV_BYTES = 1024 * 1024
REQUIRED_CSV_HEADERS = (
    "name",
    "flooring_type",
    "price_per_sqft",
    "sqft_per_box",
    "on_hand_boxes",
    "deal_tag",
    "image_url",
)
OPTIONAL_CSV_HEADERS = ("description", "sku", "slug")
_SLUG_PATTERN = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")


def _slugify(value: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", value.strip().lower()).strip("-")
    return slug or "lot"


def _unique_slug(db: Session, location: models.StoreLocation, name: str) -> str:
    base = f"{location.slug}-{_slugify(name)}"[:110].strip("-")
    candidate = base
    suffix = 2
    while db.scalar(
        select(models.FlooringLot.id).where(models.FlooringLot.slug == candidate).limit(1)
    ) is not None:
        candidate = f"{base}-{suffix}"[:120]
        suffix += 1
    return candidate


def _held_for_lot(db: Session, lot_id: int) -> int:
    return _held_boxes_map(db, [lot_id]).get(lot_id, 0)


def _sku_conflict(
    db: Session, location_id: int, sku: str | None, *, exclude_lot_id: int | None = None
) -> bool:
    if not sku:
        return False
    stmt = select(models.FlooringLot.id).where(
        models.FlooringLot.location_id == location_id,
        models.FlooringLot.sku == sku,
    )
    if exclude_lot_id is not None:
        stmt = stmt.where(models.FlooringLot.id != exclude_lot_id)
    return db.scalar(stmt.limit(1)) is not None


def create_lot(
    db: Session, location_id: int, payload: schemas.LotCreate
) -> schemas.OfferSummary:
    now = utcnow()
    lot_id = 0
    with _write_transaction(db):
        location = _require_location(db, location_id)
        if _sku_conflict(db, location.id, payload.sku):
            raise ServiceError(
                409,
                "sku_taken",
                "Another lot in this store already uses that SKU.",
            )
        lot = models.FlooringLot(
            slug=_unique_slug(db, location, payload.name),
            location_id=location.id,
            name=payload.name,
            flooring_type=payload.flooring_type,
            price_per_sqft=Decimal(str(payload.price_per_sqft)),
            sqft_per_box=payload.sqft_per_box,
            on_hand_boxes=payload.on_hand_boxes,
            image_url=payload.image_url,
            deal_tag=payload.deal_tag,
            description=payload.description,
            sku=payload.sku,
            is_active=payload.is_active,
            last_stock_checked_at=now,
            updated_at=now,
        )
        db.add(lot)
        db.flush()
        lot_id = lot.id
    return _current_offer_summary(db, lot_id)


def _apply_lot_update(
    db: Session,
    lot: models.FlooringLot,
    payload: schemas.LotUpdate,
    now,
) -> None:
    fields = payload.model_fields_set
    if "on_hand_boxes" in fields and payload.on_hand_boxes is not None:
        held = _held_for_lot(db, lot.id)
        if payload.on_hand_boxes < held:
            raise ServiceError(
                409,
                "held_stock_protected",
                f"{held} boxes are held for active reservations and stay protected. "
                f"Choose {held} or more.",
            )
    if "is_active" in fields and payload.is_active is False:
        held = _held_for_lot(db, lot.id)
        if held > 0:
            raise ServiceError(
                409,
                "active_holds",
                f"{held} boxes are held for active reservations. Cancel or complete "
                "those holds before deactivating this lot.",
            )
    if "sku" in fields and payload.sku is not None and payload.sku != lot.sku:
        if _sku_conflict(db, lot.location_id, payload.sku, exclude_lot_id=lot.id):
            raise ServiceError(
                409,
                "sku_taken",
                "Another lot in this store already uses that SKU.",
            )

    if "name" in fields and payload.name is not None:
        lot.name = payload.name
    if "flooring_type" in fields and payload.flooring_type is not None:
        lot.flooring_type = payload.flooring_type
    if "price_per_sqft" in fields and payload.price_per_sqft is not None:
        lot.price_per_sqft = Decimal(str(payload.price_per_sqft))
    if "sqft_per_box" in fields and payload.sqft_per_box is not None:
        lot.sqft_per_box = payload.sqft_per_box
    if "on_hand_boxes" in fields and payload.on_hand_boxes is not None:
        lot.on_hand_boxes = payload.on_hand_boxes
        lot.last_stock_checked_at = now
    if "image_url" in fields and payload.image_url is not None:
        lot.image_url = payload.image_url
    if "deal_tag" in fields and payload.deal_tag is not None:
        lot.deal_tag = payload.deal_tag
    if "description" in fields:
        lot.description = payload.description
    if "sku" in fields:
        lot.sku = payload.sku
    if "is_active" in fields and payload.is_active is not None:
        lot.is_active = payload.is_active
    lot.updated_at = now


def update_lot(
    db: Session,
    lot_id: int,
    payload: schemas.LotUpdate,
    *,
    location_id: int | None = None,
) -> schemas.OfferSummary:
    now = utcnow()
    with _write_transaction(db):
        lot = _load_lot(db, lot_id, lock=True)
        if lot is None or (location_id is not None and lot.location_id != location_id):
            raise ServiceError(404, "offer_not_found", "That flooring lot could not be found.")
        _apply_lot_update(db, lot, payload, now)
    return _current_offer_summary(db, lot_id)


def deactivate_lot(
    db: Session, lot_id: int, *, location_id: int | None = None
) -> schemas.OfferSummary:
    return update_lot(
        db, lot_id, schemas.LotUpdate(is_active=False), location_id=location_id
    )


def _summarize_validation_error(exc: ValidationError) -> str:
    first = exc.errors()[0] if exc.errors() else {"loc": (), "msg": "Invalid value."}
    location = ".".join(str(part) for part in first.get("loc", ()))
    message = str(first.get("msg", "Invalid value."))
    return f"{location}: {message}" if location else message


def _clean_cell(value: object) -> str:
    if value is None:
        return ""
    if isinstance(value, list):
        value = value[0] if value else ""
    return str(value).strip()


def _row_is_blank(row: dict) -> bool:
    for key, value in row.items():
        if key is None:
            continue
        if _clean_cell(value):
            return False
    return True


def _parse_row(
    row: dict[str, str | None], fieldnames: set[str]
) -> tuple[schemas.LotCreate | None, str | None]:
    values = {
        key: _clean_cell(value)
        for key, value in row.items()
        if isinstance(key, str)
    }
    payload_data: dict[str, object] = {
        "name": values.get("name", ""),
        "flooring_type": values.get("flooring_type", ""),
        "price_per_sqft": values.get("price_per_sqft", ""),
        "sqft_per_box": values.get("sqft_per_box") or 25,
        "on_hand_boxes": values.get("on_hand_boxes", ""),
        "image_url": values.get("image_url", ""),
        "deal_tag": values.get("deal_tag", ""),
    }
    if "description" in fieldnames:
        payload_data["description"] = values.get("description", "")
    if "sku" in fieldnames:
        payload_data["sku"] = values.get("sku", "")
    try:
        return schemas.LotCreate(**payload_data), None
    except ValidationError as exc:
        return None, _summarize_validation_error(exc)


def import_lots_csv(
    db: Session, location_id: int, content: bytes
) -> schemas.LotImportResult:
    if len(content) > MAX_CSV_BYTES:
        raise ServiceError(
            413, "file_too_large", "CSV file must be 1 MB or smaller."
        )
    try:
        text = content.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise ServiceError(
            400, "invalid_csv", "CSV file must be UTF-8 encoded text."
        ) from None
    reader = csv.DictReader(io.StringIO(text))
    if reader.fieldnames is None:
        raise ServiceError(400, "invalid_csv", "CSV file is empty or missing headers.")
    clean_fieldnames = [name.strip() for name in reader.fieldnames]
    reader.fieldnames = clean_fieldnames
    fieldnames = set(clean_fieldnames)
    missing = [header for header in REQUIRED_CSV_HEADERS if header not in fieldnames]
    if missing:
        raise ServiceError(
            400,
            "invalid_csv",
            "CSV is missing required headers: " + ", ".join(missing) + ".",
        )

    created = 0
    updated = 0
    skipped = 0
    errors: list[schemas.LotImportError] = []
    now = utcnow()
    with _write_transaction(db):
        location = _require_location(db, location_id)
        for row_number, row in enumerate(reader, start=2):
            if row is None or _row_is_blank(row):
                skipped += 1
                continue
            payload, error_message = _parse_row(row, fieldnames)
            if payload is None:
                skipped += 1
                errors.append(
                    schemas.LotImportError(row=row_number, message=error_message or "Invalid row.")
                )
                continue
            raw_slug = _clean_cell(row.get("slug")).lower() if "slug" in fieldnames else ""
            if raw_slug and (len(raw_slug) > 120 or not _SLUG_PATTERN.fullmatch(raw_slug)):
                skipped += 1
                errors.append(
                    schemas.LotImportError(
                        row=row_number,
                        message="slug: Slug must use lowercase letters, digits, and single dashes.",
                    )
                )
                continue
            try:
                with db.begin_nested():
                    existing: models.FlooringLot | None = None
                    if payload.sku:
                        existing = db.scalar(
                            select(models.FlooringLot)
                            .where(
                                models.FlooringLot.location_id == location.id,
                                models.FlooringLot.sku == payload.sku,
                            )
                            .with_for_update()
                        )
                    if existing is None and raw_slug:
                        existing = db.scalar(
                            select(models.FlooringLot)
                            .where(models.FlooringLot.slug == raw_slug)
                            .with_for_update()
                        )
                        if existing is not None and existing.location_id != location.id:
                            raise ServiceError(
                                409,
                                "slug_taken",
                                "That slug is already used by another store.",
                            )
                    if existing is not None:
                        if payload.sku and payload.sku != existing.sku:
                            if _sku_conflict(
                                db,
                                location.id,
                                payload.sku,
                                exclude_lot_id=existing.id,
                            ):
                                raise ServiceError(
                                    409,
                                    "sku_taken",
                                    "Another lot in this store already uses that SKU.",
                                )
                        held = _held_for_lot(db, existing.id)
                        if payload.on_hand_boxes < held:
                            raise ServiceError(
                                409,
                                "held_stock_protected",
                                f"{held} boxes are held for active reservations; "
                                f"on_hand_boxes must be at least {held}.",
                            )
                        existing.name = payload.name
                        existing.flooring_type = payload.flooring_type
                        existing.price_per_sqft = Decimal(str(payload.price_per_sqft))
                        existing.sqft_per_box = payload.sqft_per_box
                        existing.on_hand_boxes = payload.on_hand_boxes
                        existing.image_url = payload.image_url
                        existing.deal_tag = payload.deal_tag
                        if "description" in fieldnames:
                            existing.description = payload.description
                        if payload.sku:
                            existing.sku = payload.sku
                        existing.last_stock_checked_at = now
                        existing.updated_at = now
                        updated += 1
                    else:
                        if payload.sku and _sku_conflict(db, location.id, payload.sku):
                            raise ServiceError(
                                409,
                                "sku_taken",
                                "Another lot in this store already uses that SKU.",
                            )
                        slug = raw_slug or _unique_slug(db, location, payload.name)
                        lot = models.FlooringLot(
                            slug=slug,
                            location_id=location.id,
                            name=payload.name,
                            flooring_type=payload.flooring_type,
                            price_per_sqft=Decimal(str(payload.price_per_sqft)),
                            sqft_per_box=payload.sqft_per_box,
                            on_hand_boxes=payload.on_hand_boxes,
                            image_url=payload.image_url,
                            deal_tag=payload.deal_tag,
                            description=payload.description,
                            sku=payload.sku,
                            is_active=True,
                            last_stock_checked_at=now,
                            updated_at=now,
                        )
                        db.add(lot)
                        db.flush()
                        created += 1
            except ServiceError as exc:
                skipped += 1
                errors.append(schemas.LotImportError(row=row_number, message=exc.detail))
            except IntegrityError:
                skipped += 1
                errors.append(
                    schemas.LotImportError(
                        row=row_number,
                        message="Row conflicts with existing catalogue data.",
                    )
                )
    return schemas.LotImportResult(
        created=created, updated=updated, skipped=skipped, errors=errors
    )
