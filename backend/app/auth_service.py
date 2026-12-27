from __future__ import annotations

import hashlib
import secrets
import uuid
from datetime import timedelta

from fastapi import Response
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from . import models, notifications, schemas
from .config import get_settings
from .security import hash_password
from .services import ServiceError, _utc, _write_transaction, utcnow

REFRESH_COOKIE_NAME = "ff_refresh"
REFRESH_COOKIE_PATH = "/api/auth"


def _hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def _add_refresh_token(
    db: Session, user: models.User, family_id: str, now
) -> str:
    settings = get_settings()
    raw_token = secrets.token_urlsafe(48)
    db.add(
        models.RefreshToken(
            user_id=user.id,
            token_hash=_hash_token(raw_token),
            family_id=family_id,
            expires_at=now + timedelta(days=settings.refresh_token_expire_days),
            created_at=now,
        )
    )
    return raw_token


def issue_refresh_token(db: Session, user: models.User) -> str:
    now = utcnow()
    family_id = str(uuid.uuid4())
    with _write_transaction(db):
        raw_token = _add_refresh_token(db, user, family_id, now)
    return raw_token


def revoke_user_refresh_tokens(db: Session, user_id: int, now=None) -> None:
    """Revoke every active refresh token for a user inside the caller's transaction."""
    stamp = now or utcnow()
    db.execute(
        update(models.RefreshToken)
        .where(
            models.RefreshToken.user_id == user_id,
            models.RefreshToken.revoked_at.is_(None),
        )
        .values(revoked_at=stamp)
    )


def rotate_refresh_token(db: Session, raw_token: str | None) -> tuple[models.User, str]:
    if not raw_token or not raw_token.strip():
        raise ServiceError(401, "invalid_refresh_token", "Refresh token is missing or invalid.")
    now = utcnow()
    token_hash = _hash_token(raw_token)
    error: ServiceError | None = None
    user: models.User | None = None
    new_raw = ""
    with _write_transaction(db):
        record = db.execute(
            select(models.RefreshToken)
            .where(models.RefreshToken.token_hash == token_hash)
            .with_for_update()
        ).scalar_one_or_none()
        if record is None:
            error = ServiceError(401, "invalid_refresh_token", "Refresh token is invalid or expired.")
        elif record.revoked_at is not None:
            db.execute(
                update(models.RefreshToken)
                .where(
                    models.RefreshToken.family_id == record.family_id,
                    models.RefreshToken.revoked_at.is_(None),
                )
                .values(revoked_at=now)
            )
            error = ServiceError(
                401,
                "refresh_token_reused",
                "This session was already used or revoked. Please sign in again.",
            )
        elif _utc(record.expires_at) <= now:
            record.revoked_at = now
            error = ServiceError(401, "invalid_refresh_token", "Refresh token is invalid or expired.")
        else:
            user = db.get(models.User, record.user_id)
            if user is None or not user.is_active:
                record.revoked_at = now
                error = ServiceError(401, "invalid_refresh_token", "Refresh token is invalid or expired.")
            else:
                record.revoked_at = now
                new_raw = _add_refresh_token(db, user, record.family_id, now)
    if error is not None:
        raise error
    assert user is not None
    return user, new_raw


def revoke_refresh_token(db: Session, raw_token: str | None) -> None:
    if not raw_token:
        return
    token_hash = _hash_token(raw_token)
    now = utcnow()
    with _write_transaction(db):
        record = db.execute(
            select(models.RefreshToken)
            .where(models.RefreshToken.token_hash == token_hash)
            .with_for_update()
        ).scalar_one_or_none()
        if record is not None and record.revoked_at is None:
            record.revoked_at = now


def request_password_reset(db: Session, email: str) -> None:
    settings = get_settings()
    email_norm = email.strip().lower()
    user = db.scalar(select(models.User).where(func.lower(models.User.email) == email_norm))
    if user is None or not user.is_active:
        return
    raw_token = secrets.token_urlsafe(32)
    now = utcnow()
    with _write_transaction(db):
        db.execute(
            update(models.PasswordResetToken)
            .where(
                models.PasswordResetToken.user_id == user.id,
                models.PasswordResetToken.used_at.is_(None),
            )
            .values(used_at=now)
        )
        db.add(
            models.PasswordResetToken(
                user_id=user.id,
                token_hash=_hash_token(raw_token),
                expires_at=now + timedelta(minutes=settings.password_reset_expire_minutes),
                created_at=now,
            )
        )
    notifications.notify_password_reset(user.email, raw_token)


def reset_password(db: Session, raw_token: str, new_password: str) -> None:
    now = utcnow()
    token_hash = _hash_token(raw_token)
    error: ServiceError | None = None
    with _write_transaction(db):
        token = db.execute(
            select(models.PasswordResetToken)
            .where(models.PasswordResetToken.token_hash == token_hash)
            .with_for_update()
        ).scalar_one_or_none()
        if token is None or token.used_at is not None or _utc(token.expires_at) <= now:
            error = ServiceError(
                400,
                "invalid_reset_token",
                "This password reset link is invalid or has expired.",
            )
        else:
            user = db.get(models.User, token.user_id)
            if user is None or not user.is_active:
                token.used_at = now
                error = ServiceError(
                    400,
                    "invalid_reset_token",
                    "This password reset link is invalid or has expired.",
                )
            else:
                token.used_at = now
                user.hashed_password = hash_password(new_password)
                user.updated_at = now
                revoke_user_refresh_tokens(db, user.id, now)
                db.execute(
                    update(models.PasswordResetToken)
                    .where(
                        models.PasswordResetToken.user_id == user.id,
                        models.PasswordResetToken.id != token.id,
                        models.PasswordResetToken.used_at.is_(None),
                    )
                    .values(used_at=now)
                )
    if error is not None:
        raise error


def update_profile(
    db: Session, user: models.User, payload: schemas.ProfileUpdate
) -> models.User:
    with _write_transaction(db):
        changed = False
        if "full_name" in payload.model_fields_set:
            if payload.full_name is None:
                raise ServiceError(
                    422, "invalid_full_name", "Full name must be at least 2 characters."
                )
            user.full_name = payload.full_name
            changed = True
        if "phone" in payload.model_fields_set:
            user.phone = payload.phone
            changed = True
        if changed:
            user.updated_at = utcnow()
    return user


def create_refresh_cookie_value(response: Response, raw_token: str) -> None:
    settings = get_settings()
    response.set_cookie(
        key=REFRESH_COOKIE_NAME,
        value=raw_token,
        max_age=settings.refresh_token_expire_days * 86400,
        httponly=True,
        secure=settings.secure_cookies,
        samesite="lax",
        path=REFRESH_COOKIE_PATH,
    )


def clear_refresh_cookie(response: Response) -> None:
    settings = get_settings()
    response.delete_cookie(
        key=REFRESH_COOKIE_NAME,
        path=REFRESH_COOKIE_PATH,
        httponly=True,
        secure=settings.secure_cookies,
        samesite="lax",
    )


def _location_schema(user: models.User) -> schemas.LocationOut | None:
    if user.location is None:
        return None
    return schemas.LocationOut(
        id=user.location.id,
        store_name=user.location.store_name,
        city=user.location.city,
        address=user.location.address,
        phone=user.location.phone,
    )


def user_out(user: models.User) -> schemas.UserOut:
    return schemas.UserOut(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        role=user.role,
        location=_location_schema(user),
        phone=user.phone,
        is_platform_admin=bool(user.is_platform_admin),
    )


def admin_user_out(user: models.User) -> schemas.AdminUserOut:
    return schemas.AdminUserOut(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        role=user.role,
        location=_location_schema(user),
        phone=user.phone,
        is_platform_admin=bool(user.is_platform_admin),
        is_active=user.is_active,
        created_at=_utc(user.created_at),
    )


def bootstrap_admin(
    db: Session, *, email: str, full_name: str, password: str
) -> tuple[models.User, bool]:
    email_norm = email.strip().lower()
    if not email_norm:
        raise ValueError("BOOTSTRAP_ADMIN_EMAIL is required.")
    cleaned_name = " ".join((full_name or "").split()) or "FloorFinder Admin"
    schemas.validate_strong_password(password or "")
    now = utcnow()
    created = False
    with _write_transaction(db):
        user = db.scalar(
            select(models.User).where(func.lower(models.User.email) == email_norm)
        )
        if user is None:
            user = models.User(
                email=email_norm,
                full_name=cleaned_name,
                hashed_password=hash_password(password),
                role="admin",
                location_id=None,
                is_active=True,
                is_platform_admin=True,
                created_at=now,
                updated_at=now,
            )
            db.add(user)
            created = True
        else:
            changed = False
            if user.role != "admin":
                user.role = "admin"
                changed = True
            if not user.is_active:
                user.is_active = True
                changed = True
            if not user.is_platform_admin:
                user.is_platform_admin = True
                changed = True
            if changed:
                revoke_user_refresh_tokens(db, user.id, now)
                user.updated_at = now
    db.refresh(user)
    return user, created
