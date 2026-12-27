from __future__ import annotations

import re

from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from . import models, schemas
from .auth_service import (
    admin_user_out,
    revoke_user_refresh_tokens,
)
from .security import hash_password
from .services import (
    ServiceError,
    _require_location,
    _store_out,
    _write_transaction,
    utcnow,
)

def _slugify(value: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", value.strip().lower()).strip("-")
    return slug or "store"


def _generate_store_slug(db: Session, payload: schemas.StoreCreate) -> str:
    if payload.slug:
        if db.scalar(
            select(models.StoreLocation.id).where(models.StoreLocation.slug == payload.slug).limit(1)
        ) is not None:
            raise ServiceError(409, "slug_taken", "A store with that slug already exists.")
        return payload.slug
    base = _slugify(f"{payload.store_name}-{payload.city}")[:70].strip("-")
    candidate = base
    suffix = 2
    while db.scalar(
        select(models.StoreLocation.id).where(models.StoreLocation.slug == candidate).limit(1)
    ) is not None:
        candidate = f"{base}-{suffix}"[:80]
        suffix += 1
    return candidate


def _lot_counts(db: Session) -> dict[int, int]:
    return {
        location_id: int(count)
        for location_id, count in db.execute(
            select(models.FlooringLot.location_id, func.count())
            .where(models.FlooringLot.is_active.is_(True))
            .group_by(models.FlooringLot.location_id)
        ).all()
    }


def list_stores(db: Session) -> list[schemas.StoreOut]:
    locations = db.scalars(select(models.StoreLocation).order_by(models.StoreLocation.id)).all()
    counts = _lot_counts(db)
    return [_store_out(location, counts.get(location.id, 0)) for location in locations]


def create_store(db: Session, payload: schemas.StoreCreate) -> schemas.StoreOut:
    now = utcnow()
    store_id = 0
    with _write_transaction(db):
        slug = _generate_store_slug(db, payload)
        location = models.StoreLocation(
            slug=slug,
            store_name=payload.store_name,
            city=payload.city,
            address=payload.address,
            phone=payload.phone,
            description=payload.description,
            hours=payload.hours,
            is_active=payload.is_active,
            updated_at=now,
        )
        db.add(location)
        db.flush()
        store_id = location.id
    location = db.get(models.StoreLocation, store_id)
    assert location is not None
    return _store_out(location, 0)


def update_store(
    db: Session, store_id: int, payload: schemas.StoreUpdate
) -> schemas.StoreOut:
    fields = payload.model_fields_set
    now = utcnow()
    with _write_transaction(db):
        location = db.get(models.StoreLocation, store_id)
        if location is None:
            raise ServiceError(404, "store_not_found", "That store could not be found.")
        if "store_name" in fields and payload.store_name is not None:
            location.store_name = payload.store_name
        if "city" in fields and payload.city is not None:
            location.city = payload.city
        if "address" in fields and payload.address is not None:
            location.address = payload.address
        if "phone" in fields and payload.phone is not None:
            location.phone = payload.phone
        if "description" in fields:
            location.description = payload.description
        if "hours" in fields:
            location.hours = payload.hours
        if "is_active" in fields and payload.is_active is not None:
            location.is_active = payload.is_active
        location.updated_at = now
    location = db.get(models.StoreLocation, store_id)
    assert location is not None
    counts = _lot_counts(db)
    return _store_out(location, counts.get(location.id, 0))


def list_users(db: Session) -> list[schemas.AdminUserOut]:
    users = (
        db.scalars(
            select(models.User)
            .options(selectinload(models.User.location))
            .order_by(models.User.id)
        )
        .unique()
        .all()
    )
    return [admin_user_out(user) for user in users]


def create_user(
    db: Session, actor: models.User, payload: schemas.AdminUserCreate
) -> schemas.AdminUserOut:
    email = str(payload.email).strip().lower()
    now = utcnow()
    location_id: int | None = None
    if payload.is_platform_admin and not actor.is_platform_admin:
        raise ServiceError(
            403,
            "platform_admin_required",
            "Only a platform administrator can grant platform administrator access.",
        )
    if payload.is_platform_admin and payload.role != "admin":
        raise ServiceError(
            422,
            "platform_admin_requires_admin",
            "Platform administrator access requires the admin role.",
        )
    with _write_transaction(db):
        existing = db.scalar(select(models.User).where(func.lower(models.User.email) == email))
        if existing is not None:
            raise ServiceError(
                409, "email_taken", "An account with that email already exists."
            )
        if payload.role == "retailer":
            if payload.location_id is None:
                raise ServiceError(
                    422,
                    "location_required",
                    "Retailer accounts require a store location.",
                )
            location = _require_location(db, payload.location_id)
            location_id = location.id
        user = models.User(
            email=email,
            full_name=payload.full_name,
            phone=payload.phone,
            hashed_password=hash_password(payload.password),
            role=payload.role,
            location_id=location_id,
            is_active=True,
            is_platform_admin=payload.is_platform_admin and payload.role == "admin",
            created_at=now,
            updated_at=now,
        )
        db.add(user)
        db.flush()
        user_id = user.id
    created = db.scalar(
        select(models.User)
        .where(models.User.id == user_id)
        .options(selectinload(models.User.location))
    )
    assert created is not None
    return admin_user_out(created)


def update_user(
    db: Session, actor: models.User, user_id: int, payload: schemas.AdminUserUpdate
) -> schemas.AdminUserOut:
    fields = payload.model_fields_set
    now = utcnow()
    with _write_transaction(db):
        target = db.get(models.User, user_id)
        if target is None:
            raise ServiceError(404, "user_not_found", "That user account could not be found.")
        if (
            target.role == "admin"
            and target.is_platform_admin
            and not actor.is_platform_admin
        ):
            raise ServiceError(
                403,
                "platform_admin_protected",
                "Only platform administrators can modify a platform administrator account.",
            )
        new_role = (
            payload.role
            if "role" in fields and payload.role is not None
            else target.role
        )
        new_active = (
            payload.is_active
            if "is_active" in fields and payload.is_active is not None
            else target.is_active
        )
        explicit_platform = (
            "is_platform_admin" in fields and payload.is_platform_admin is not None
        )
        if explicit_platform and not actor.is_platform_admin:
            raise ServiceError(
                403,
                "platform_admin_required",
                "Only a platform administrator can change platform administrator access.",
            )
        if target.id == actor.id:
            if "is_active" in fields and payload.is_active is False:
                raise ServiceError(
                    409, "self_deactivate", "You cannot deactivate your own account."
                )
            if "role" in fields and new_role != "admin":
                raise ServiceError(
                    409, "self_demote", "You cannot change your own admin role."
                )
            if explicit_platform and payload.is_platform_admin is False:
                raise ServiceError(
                    409,
                    "self_platform_admin",
                    "You cannot remove your own platform administrator access.",
                )
        if explicit_platform and payload.is_platform_admin and new_role != "admin":
            raise ServiceError(
                422,
                "platform_admin_requires_admin",
                "Platform administrator access requires the admin role.",
            )
        new_platform_admin = (
            bool(payload.is_platform_admin)
            if explicit_platform
            else (target.is_platform_admin if new_role == "admin" else False)
        )
        was_admin = target.role == "admin" and target.is_active
        will_be_admin = new_role == "admin" and new_active
        if was_admin and not will_be_admin:
            other_admins = int(
                db.scalar(
                    select(func.count())
                    .select_from(models.User)
                    .where(
                        models.User.role == "admin",
                        models.User.is_active.is_(True),
                        models.User.id != target.id,
                    )
                )
                or 0
            )
            if other_admins == 0:
                raise ServiceError(
                    409,
                    "last_admin",
                    "At least one active admin account must remain.",
                )
        was_platform_admin = (
            target.role == "admin" and target.is_active and target.is_platform_admin
        )
        will_be_platform_admin = (
            new_role == "admin" and new_active and new_platform_admin
        )
        if was_platform_admin and not will_be_platform_admin:
            other_platform_admins = int(
                db.scalar(
                    select(func.count())
                    .select_from(models.User)
                    .where(
                        models.User.role == "admin",
                        models.User.is_active.is_(True),
                        models.User.is_platform_admin.is_(True),
                        models.User.id != target.id,
                    )
                )
                or 0
            )
            if other_platform_admins == 0:
                raise ServiceError(
                    409,
                    "last_platform_admin",
                    "At least one active platform administrator must remain.",
                )
        new_location_id = target.location_id
        if "location_id" in fields:
            new_location_id = payload.location_id
        if new_role == "retailer":
            if new_location_id is None:
                raise ServiceError(
                    422,
                    "location_required",
                    "Retailer accounts require a store location.",
                )
            location = _require_location(db, new_location_id)
            new_location_id = location.id
        else:
            new_location_id = None

        if "full_name" in fields and payload.full_name is not None:
            target.full_name = payload.full_name
        if "phone" in fields:
            target.phone = payload.phone
        password_changed = False
        if "password" in fields and payload.password is not None:
            target.hashed_password = hash_password(payload.password)
            password_changed = True
        role_changed = new_role != target.role
        active_changed = new_active != target.is_active
        target.role = new_role
        target.location_id = new_location_id
        target.is_active = new_active
        target.is_platform_admin = new_platform_admin if new_role == "admin" else False
        target.updated_at = now
        if password_changed or role_changed or active_changed:
            revoke_user_refresh_tokens(db, target.id, now)
        target_id = target.id
    updated = db.scalar(
        select(models.User)
        .where(models.User.id == target_id)
        .options(selectinload(models.User.location))
    )
    assert updated is not None
    return admin_user_out(updated)
