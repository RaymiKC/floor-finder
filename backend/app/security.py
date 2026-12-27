from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

import jwt
from jwt import InvalidTokenError
from pwdlib import PasswordHash

from .config import get_settings

JWT_ALGORITHM = "HS256"

_password_hash = PasswordHash.recommended()
_DUMMY_HASH = _password_hash.hash("floorfinder-dummy-password-for-timing")


class TokenError(Exception):
    """Raised when an access token is missing, invalid, or expired."""


@dataclass(frozen=True)
class TokenPayload:
    user_id: int
    role: str


def hash_password(password: str) -> str:
    return _password_hash.hash(password)


def verify_password(password: str, hashed_password: str) -> bool:
    try:
        return _password_hash.verify(password, hashed_password)
    except Exception:
        return False


def burn_password_check(password: str) -> None:
    """Spend comparable time when an account does not exist."""
    verify_password(password, _DUMMY_HASH)


def create_access_token(
    user_id: int,
    role: str,
    *,
    expires_delta: timedelta | None = None,
) -> tuple[str, int]:
    settings = get_settings()
    now = datetime.now(timezone.utc)
    lifetime = expires_delta or timedelta(minutes=settings.access_token_expire_minutes)
    expires_at = now + lifetime
    payload = {
        "sub": str(user_id),
        "role": role,
        "iat": int(now.timestamp()),
        "exp": int(expires_at.timestamp()),
        "iss": settings.jwt_issuer,
    }
    token = jwt.encode(payload, settings.jwt_secret_key, algorithm=JWT_ALGORITHM)
    return token, max(0, int(lifetime.total_seconds()))


def decode_access_token(token: str) -> TokenPayload:
    settings = get_settings()
    try:
        payload = jwt.decode(
            token,
            settings.jwt_secret_key,
            algorithms=[JWT_ALGORITHM],
            issuer=settings.jwt_issuer,
            options={"require": ["sub", "iat", "exp", "iss"]},
        )
        user_id = int(payload["sub"])
        role = str(payload.get("role", ""))
    except (InvalidTokenError, ValueError, TypeError) as exc:
        raise TokenError("Invalid or expired access token.") from exc
    if user_id <= 0 or role not in {"customer", "retailer", "admin"}:
        raise TokenError("Invalid or expired access token.")
    return TokenPayload(user_id=user_id, role=role)
