from __future__ import annotations

import hashlib
import ipaddress

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .. import auth_service, models, schemas
from ..auth_deps import get_current_user
from ..config import get_settings
from ..database import get_db
from ..rate_limit import (
    forgot_limiter,
    login_limiter,
    register_limiter,
    reset_limiter,
)
from ..security import (
    burn_password_check,
    create_access_token,
    hash_password,
    verify_password,
)

router = APIRouter(prefix="/auth", tags=["Authentication"])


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
    response: Response,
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
    refresh_token = auth_service.issue_refresh_token(db, user)
    auth_service.create_refresh_cookie_value(response, refresh_token)
    return schemas.TokenResponse(
        access_token=token,
        expires_in=expires_in,
        user=auth_service.user_out(user),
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
    response: Response,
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
    refresh_token = auth_service.issue_refresh_token(db, user)
    auth_service.create_refresh_cookie_value(response, refresh_token)
    return schemas.TokenResponse(
        access_token=token,
        expires_in=expires_in,
        user=auth_service.user_out(user),
    )


@router.post(
    "/refresh",
    response_model=schemas.TokenResponse,
    summary="Rotate the refresh token and issue a new access token",
)
def refresh(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> schemas.TokenResponse:
    raw_token = request.cookies.get(auth_service.REFRESH_COOKIE_NAME)
    user, new_refresh_token = auth_service.rotate_refresh_token(db, raw_token)
    auth_service.create_refresh_cookie_value(response, new_refresh_token)
    token, expires_in = create_access_token(user.id, user.role)
    return schemas.TokenResponse(
        access_token=token,
        expires_in=expires_in,
        user=auth_service.user_out(user),
    )


@router.post(
    "/logout",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Revoke the refresh session and clear the cookie",
)
def logout(request: Request, db: Session = Depends(get_db)) -> Response:
    raw_token = request.cookies.get(auth_service.REFRESH_COOKIE_NAME)
    auth_service.revoke_refresh_token(db, raw_token)
    response = Response(status_code=status.HTTP_204_NO_CONTENT)
    auth_service.clear_refresh_cookie(response)
    return response


@router.post(
    "/forgot-password",
    response_model=schemas.MessageResponse,
    status_code=status.HTTP_202_ACCEPTED,
    summary="Request a password reset email",
)
def forgot_password(
    payload: schemas.ForgotPasswordRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> schemas.MessageResponse:
    settings = get_settings()
    email_norm = str(payload.email).strip().lower()
    allowed, retry_after, _stamp = forgot_limiter.acquire(
        [
            (
                f"forgot:ip:{_client_ip(request)}",
                settings.password_reset_max_attempts,
                settings.password_reset_window_seconds,
            ),
            (
                f"forgot:account:{_account_key(email_norm)}",
                settings.password_reset_max_attempts,
                settings.password_reset_window_seconds,
            ),
        ]
    )
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many password reset requests. Please wait and try again.",
            headers={"Retry-After": str(retry_after)},
        )
    auth_service.request_password_reset(db, email_norm)
    return schemas.MessageResponse(
        detail="If an account exists for that email, a password reset link has been sent."
    )


@router.post(
    "/reset-password",
    response_model=schemas.MessageResponse,
    summary="Reset a password with an emailed token",
)
def reset_password(
    payload: schemas.ResetPasswordRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> schemas.MessageResponse:
    settings = get_settings()
    allowed, retry_after, _stamp = reset_limiter.acquire(
        [
            (
                f"reset:ip:{_client_ip(request)}",
                settings.password_reset_max_attempts,
                settings.password_reset_window_seconds,
            )
        ]
    )
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many password reset attempts. Please wait and try again.",
            headers={"Retry-After": str(retry_after)},
        )
    auth_service.reset_password(db, payload.token, payload.new_password)
    return schemas.MessageResponse(
        detail="Password has been reset. Sign in with your new password."
    )


@router.get(
    "/me",
    response_model=schemas.UserOut,
    summary="Get the signed-in user",
)
def me(current_user: models.User = Depends(get_current_user)) -> schemas.UserOut:
    return auth_service.user_out(current_user)


@router.patch(
    "/me",
    response_model=schemas.UserOut,
    summary="Update your profile",
)
def update_me(
    payload: schemas.ProfileUpdate,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> schemas.UserOut:
    updated = auth_service.update_profile(db, current_user, payload)
    return auth_service.user_out(updated)
