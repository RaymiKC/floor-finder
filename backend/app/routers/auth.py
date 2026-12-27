from __future__ import annotations

import hashlib
import ipaddress

from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .. import models, schemas
from ..auth_deps import get_current_user
from ..config import get_settings
from ..database import get_db
from ..rate_limit import login_limiter, register_limiter
from ..security import (
    burn_password_check,
    create_access_token,
    hash_password,
    verify_password,
)

router = APIRouter(prefix="/auth", tags=["Authentication"])


def _user_out(user: models.User) -> schemas.UserOut:
    location = None
    if user.location is not None:
        location = schemas.LocationOut(
            id=user.location.id,
            store_name=user.location.store_name,
            city=user.location.city,
            address=user.location.address,
            phone=user.location.phone,
        )
    return schemas.UserOut(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        role=user.role,
        location=location,
    )


def _trusted_networks(raw: str) -> list[ipaddress.IPv4Network | ipaddress.IPv6Network]:
    networks: list[ipaddress.IPv4Network | ipaddress.IPv6Network] = []
    for item in raw.split(","):
        item = item.strip()
        if not item:
            continue
        try:
            networks.append(ipaddress.ip_network(item, strict=False))
        except ValueError:
            continue
    return networks


def _is_trusted_proxy(
    host: str, networks: list[ipaddress.IPv4Network | ipaddress.IPv6Network]
) -> bool:
    try:
        address = ipaddress.ip_address(host)
    except ValueError:
        return False
    return any(address in network for network in networks)


def resolve_client_ip(
    peer: str | None, forwarded_for: str | None, trusted_proxies: str
) -> str:
    """Resolve the client IP only when the socket peer is a configured trusted proxy.

    Walks ``X-Forwarded-For`` from right to left and returns the first untrusted
    address, so a client-supplied prefix cannot spoof the rate-limit key.
    """
    peer_host = (peer or "").strip() or "unknown"
    networks = _trusted_networks(trusted_proxies)
    if not forwarded_for or not _is_trusted_proxy(peer_host, networks):
        return peer_host
    candidates = [part.strip() for part in forwarded_for.split(",") if part.strip()]
    for candidate in reversed(candidates):
        try:
            address = ipaddress.ip_address(candidate)
        except ValueError:
            continue
        if not _is_trusted_proxy(str(address), networks):
            return str(address)
    return peer_host


def _client_ip(request: Request) -> str:
    settings = get_settings()
    peer = request.client.host if request.client else None
    return resolve_client_ip(
        peer, request.headers.get("x-forwarded-for"), settings.trusted_proxy_ips
    )


def _account_key(email: str) -> str:
    return hashlib.sha256(email.encode("utf-8", "replace")).hexdigest()[:32]


def _login_keys(ip: str, email: str) -> list[str]:
    return [f"login:ip:{ip}", f"login:account:{_account_key(email)}"]


@router.post(
    "/register",
    response_model=schemas.TokenResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Register a customer account",
    description=(
        "Creates a customer account and returns a bearer token. Password must be 10-128 "
        "characters with uppercase, lowercase, a number, and a symbol."
    ),
)
def register(
    payload: schemas.RegisterRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> schemas.TokenResponse:
    settings = get_settings()
    register_key = f"register:ip:{_client_ip(request)}"
    allowed, retry_after, _stamp = register_limiter.acquire(
        [
            (
                register_key,
                settings.register_max_attempts,
                settings.register_window_seconds,
            )
        ]
    )
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many registration attempts. Please try again later.",
            headers={"Retry-After": str(retry_after)},
        )

    email = str(payload.email).strip().lower()
    existing = db.scalar(select(models.User).where(func.lower(models.User.email) == email))
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with that email already exists.",
        )

    user = models.User(
        email=email,
        full_name=payload.full_name,
        hashed_password=hash_password(payload.password),
        role="customer",
        location_id=None,
        is_active=True,
    )
    db.add(user)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with that email already exists.",
        ) from exc
    db.refresh(user)

    token, expires_in = create_access_token(user.id, user.role)
    return schemas.TokenResponse(
        access_token=token, expires_in=expires_in, user=_user_out(user)
    )


@router.post(
    "/login",
    response_model=schemas.TokenResponse,
    summary="Sign in (OAuth2 password flow)",
    description=(
        "Accepts application/x-www-form-urlencoded `username` (email) and `password`, "
        "as used by the Swagger Authorize dialog and the web app."
    ),
)
def login(
    request: Request,
    form_data: OAuth2PasswordRequestForm = Depends(),
    db: Session = Depends(get_db),
) -> schemas.TokenResponse:
    settings = get_settings()
    email = form_data.username.strip().lower()
    ip = _client_ip(request)
    ip_key, account_key = _login_keys(ip, email)
    allowed, retry_after, stamp = login_limiter.acquire(
        [
            (ip_key, settings.login_ip_max_attempts, settings.login_window_seconds),
            (account_key, settings.login_max_attempts, settings.login_window_seconds),
        ]
    )
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many sign-in attempts. Please wait a few minutes and try again.",
            headers={"Retry-After": str(retry_after)},
        )

    user = db.scalar(select(models.User).where(func.lower(models.User.email) == email))
    if user is None:
        burn_password_check(form_data.password)
        valid = False
    else:
        valid = verify_password(form_data.password, user.hashed_password) and user.is_active

    if not valid or user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    # Successful sign-in removes only its own attempt from the IP window and clears
    # the account's failure history. It never resets the shared per-IP bucket.
    if stamp is not None:
        login_limiter.release([ip_key], stamp)
    login_limiter.clear([account_key])
    token, expires_in = create_access_token(user.id, user.role)
    return schemas.TokenResponse(
        access_token=token, expires_in=expires_in, user=_user_out(user)
    )


@router.get(
    "/me",
    response_model=schemas.UserOut,
    summary="Get the signed-in user",
)
def me(current_user: models.User = Depends(get_current_user)) -> schemas.UserOut:
    return _user_out(current_user)
