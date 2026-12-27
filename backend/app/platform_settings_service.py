from __future__ import annotations

import base64
import hashlib
import logging
import threading
from dataclasses import dataclass
from typing import Literal

from cryptography.fernet import Fernet, InvalidToken
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from . import models, schemas
from .config import (
    Settings,
    get_runtime_override_keys,
    get_settings,
    set_runtime_overrides,
    validate_security_settings,
)
from .logging_config import configure_logging
from .services import ServiceError, _write_transaction, utcnow

logger = logging.getLogger("floorfinder.platform_settings")

SettingKind = Literal["str", "int", "bool"]


@dataclass(frozen=True)
class SettingDefinition:
    key: str
    kind: SettingKind
    secret: bool = False


SETTING_DEFINITIONS: tuple[SettingDefinition, ...] = (
    SettingDefinition("payments_provider", "str"),
    SettingDefinition("stripe_secret_key", "str", secret=True),
    SettingDefinition("stripe_webhook_secret", "str", secret=True),
    SettingDefinition("frontend_url", "str"),
    SettingDefinition("reservation_hold_minutes", "int"),
    SettingDefinition("smtp_host", "str"),
    SettingDefinition("smtp_port", "int"),
    SettingDefinition("smtp_username", "str"),
    SettingDefinition("smtp_password", "str", secret=True),
    SettingDefinition("smtp_from", "str"),
    SettingDefinition("smtp_starttls", "bool"),
    SettingDefinition("login_max_attempts", "int"),
    SettingDefinition("login_ip_max_attempts", "int"),
    SettingDefinition("login_window_seconds", "int"),
    SettingDefinition("register_max_attempts", "int"),
    SettingDefinition("register_window_seconds", "int"),
    SettingDefinition("password_reset_max_attempts", "int"),
    SettingDefinition("password_reset_window_seconds", "int"),
    SettingDefinition("log_level", "str"),
)
DEFINITIONS_BY_KEY: dict[str, SettingDefinition] = {
    definition.key: definition for definition in SETTING_DEFINITIONS
}
SECRET_KEYS = tuple(
    definition.key for definition in SETTING_DEFINITIONS if definition.secret
)


def _fernet(settings: Settings | None = None) -> Fernet:
    current = settings or get_settings()
    digest = hashlib.sha256(
        ("floorfinder-platform-settings:" + current.jwt_secret_key).encode("utf-8")
    ).digest()
    return Fernet(base64.urlsafe_b64encode(digest))


def encrypt_secret(value: str, settings: Settings | None = None) -> str:
    return _fernet(settings).encrypt(value.encode("utf-8")).decode("ascii")


def decrypt_secret(value: str, settings: Settings | None = None) -> str:
    try:
        return _fernet(settings).decrypt(value.encode("ascii")).decode("utf-8")
    except (InvalidToken, ValueError, UnicodeError) as exc:
        raise ValueError("Stored secret could not be decrypted.") from exc


def _parse_value(definition: SettingDefinition, raw: str | None) -> object:
    text = "" if raw is None else raw
    if definition.kind == "int":
        return int(text)
    if definition.kind == "bool":
        lowered = text.strip().lower()
        if lowered in {"1", "true", "yes", "on"}:
            return True
        if lowered in {"0", "false", "no", "off"}:
            return False
        raise ValueError("Invalid boolean setting value.")
    return text


def _serialize_value(definition: SettingDefinition, value: object) -> str:
    if definition.kind == "bool":
        return "true" if bool(value) else "false"
    return str(value)


def _normalize_for_compare(definition: SettingDefinition, value: object) -> object:
    if definition.kind == "int":
        return int(value)
    if definition.kind == "bool":
        return bool(value)
    text = str(value).strip()
    if definition.key == "payments_provider":
        return text.lower()
    if definition.key == "frontend_url":
        return text.rstrip("/")
    if definition.key == "log_level":
        return text.upper()
    return text


_ignored_keys: set[str] = set()


def _overrides_from_rows(
    rows: list[models.PlatformSetting], settings: Settings
) -> tuple[dict[str, object], set[str]]:
    overrides: dict[str, object] = {}
    ignored: set[str] = set()
    for row in rows:
        definition = DEFINITIONS_BY_KEY.get(row.key)
        if definition is None:
            continue
        try:
            raw = decrypt_secret(row.value or "", settings) if definition.secret else row.value
            overrides[row.key] = _parse_value(definition, raw)
        except (ValueError, TypeError):
            logger.warning("platform_setting_ignored", extra={"key": row.key})
            ignored.add(row.key)
    if ignored:
        # Fail safe: never start with a partial mix of old and new settings.
        # Clearing or re-entering every affected key restores panel overrides.
        logger.warning("platform_settings_fallback_to_environment")
        return {}, ignored
    return overrides, set()


def _apply_rows(
    rows: list[models.PlatformSetting], settings: Settings
) -> None:
    global _ignored_keys
    overrides, ignored = _overrides_from_rows(rows, settings)
    _ignored_keys = set(ignored)
    set_runtime_overrides(overrides)


def get_ignored_keys() -> set[str]:
    return set(_ignored_keys)


def reset_runtime_state() -> None:
    global _ignored_keys
    _ignored_keys = set()
    set_runtime_overrides({})


def load_runtime_overrides(db: Session, *, settings: Settings | None = None) -> None:
    """Load saved platform overrides into the process-wide effective settings."""
    global _ignored_keys
    try:
        rows = db.scalars(select(models.PlatformSetting)).all()
    except Exception:
        logger.warning("platform_settings_unavailable")
        _ignored_keys = set()
        set_runtime_overrides({})
        return
    current = settings or Settings()
    _apply_rows(rows, current)


def _secret_state(
    key: str, settings: Settings, overridden_keys: set[str]
) -> schemas.SecretSettingState:
    value = getattr(settings, key, "")
    return schemas.SecretSettingState(
        configured=bool(str(value or "").strip()),
        overridden=key in overridden_keys,
    )


def get_platform_settings(db: Session) -> schemas.PlatformSettingsOut:
    effective = get_settings()
    overridden_keys = get_runtime_override_keys()
    ignored_keys = get_ignored_keys()
    raw_values: dict[str, object] = {
        definition.key: getattr(effective, definition.key)
        for definition in SETTING_DEFINITIONS
        if not definition.secret
    }
    raw_values["payments_provider"] = effective.normalized_payments_provider
    raw_values["log_level"] = str(effective.log_level).upper()
    values = schemas.PlatformSettingsValues(**raw_values)
    secrets = schemas.PlatformSecretsOut(
        **{
            key: _secret_state(key, effective, overridden_keys)
            for key in SECRET_KEYS
        }
    )
    history_rows = db.scalars(
        select(models.PlatformSettingAudit)
        .order_by(desc(models.PlatformSettingAudit.changed_at), desc(models.PlatformSettingAudit.id))
        .limit(50)
    ).all()
    history = [
        schemas.PlatformSettingAuditOut(
            id=row.id,
            key=row.key,
            action=row.action,
            changed_by_email=row.changed_by_email,
            changed_at=row.changed_at,
        )
        for row in history_rows
    ]
    return schemas.PlatformSettingsOut(
        values=values,
        secrets=secrets,
        overridden_keys=sorted(overridden_keys),
        ignored_keys=sorted(ignored_keys),
        history=history,
    )


_UPDATE_LOCK = threading.Lock()


def update_platform_settings(
    db: Session, actor: models.User, payload: schemas.PlatformSettingsUpdate
) -> schemas.PlatformSettingsOut:
    with _UPDATE_LOCK:
        return _update_platform_settings_locked(db, actor, payload)


def _update_platform_settings_locked(
    db: Session, actor: models.User, payload: schemas.PlatformSettingsUpdate
) -> schemas.PlatformSettingsOut:
    fields = payload.model_fields_set
    effective = get_settings()
    base = Settings()
    existing_rows = db.scalars(select(models.PlatformSetting)).all()
    existing_keys = {row.key for row in existing_rows}

    ignored = get_ignored_keys()
    if ignored:
        unaddressed = [
            key
            for key in ignored
            if key not in payload.clear_secrets
            and not (key in fields and getattr(payload, key) not in (None, ""))
        ]
        if unaddressed:
            raise ServiceError(
                409,
                "platform_settings_degraded",
                "Stored platform settings could not be loaded; environment values are active. "
                "Clear or re-enter these settings first: "
                + ", ".join(sorted(unaddressed))
                + ".",
            )
    desired, _ = _overrides_from_rows(existing_rows, base)
    changes: dict[str, str] = {}

    for definition in SETTING_DEFINITIONS:
        if definition.secret or definition.key not in fields:
            continue
        value = getattr(payload, definition.key)
        if value is None:
            continue
        normalized_value = _normalize_for_compare(definition, value)
        env_value = _normalize_for_compare(definition, getattr(base, definition.key))
        if normalized_value == env_value:
            if definition.key in existing_keys:
                desired.pop(definition.key, None)
                changes[definition.key] = "cleared"
            continue
        effective_value = _normalize_for_compare(
            definition, getattr(effective, definition.key)
        )
        if normalized_value != effective_value:
            desired[definition.key] = value
            changes[definition.key] = "updated"

    for key in SECRET_KEYS:
        if key not in fields:
            continue
        value = getattr(payload, key)
        if value:
            desired[key] = value
            changes[key] = "updated"

    for key in payload.clear_secrets:
        if key in changes and changes[key] == "updated":
            raise ServiceError(
                422,
                "conflicting_update",
                "A secret cannot be updated and cleared in the same request.",
            )
        if key in existing_keys:
            desired.pop(key, None)
            changes[key] = "cleared"

    if not changes:
        return get_platform_settings(db)

    candidate = base.model_copy(update=desired)
    try:
        validate_security_settings(candidate)
    except RuntimeError as exc:
        raise ServiceError(422, "invalid_configuration", str(exc)) from None
    if base.is_production_like and changes.get("frontend_url") == "updated":
        allowed_origins = {
            origin.strip().rstrip("/") for origin in base.cors_origin_list
        }
        if candidate.frontend_url.rstrip("/") not in allowed_origins:
            raise ServiceError(
                422,
                "invalid_configuration",
                "The public web URL must match an allowed CORS origin in production "
                "or staging. Update CORS_ORIGINS in deployment config first.",
            )

    now = utcnow()
    with _write_transaction(db):
        for key, action in changes.items():
            if action == "cleared":
                row = db.get(models.PlatformSetting, key)
                if row is not None:
                    db.delete(row)
            else:
                definition = DEFINITIONS_BY_KEY[key]
                value = desired[key]
                stored = (
                    encrypt_secret(str(value), candidate)
                    if definition.secret
                    else _serialize_value(definition, value)
                )
                row = db.get(models.PlatformSetting, key)
                if row is None:
                    row = models.PlatformSetting(
                        key=key,
                        value=stored,
                        is_secret=definition.secret,
                        updated_by_id=actor.id,
                        updated_at=now,
                    )
                    db.add(row)
                else:
                    row.value = stored
                    row.is_secret = definition.secret
                    row.updated_by_id = actor.id
                    row.updated_at = now
            db.add(
                models.PlatformSettingAudit(
                    key=key,
                    action=action,
                    changed_by_id=actor.id,
                    changed_by_email=actor.email,
                    changed_at=now,
                )
            )

    db.expire_all()
    rows = db.scalars(select(models.PlatformSetting)).all()
    _apply_rows(rows, base)
    if not get_ignored_keys():
        try:
            validate_security_settings(get_settings())
        except RuntimeError:
            logger.error("platform_settings_invalid_after_commit")
            set_runtime_overrides({})
    configure_logging(get_settings().log_level)
    return get_platform_settings(db)
