import logging
import re
import time
import uuid
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.orm import Session

from . import platform_settings_service, services
from .config import get_settings, validate_security_settings
from .database import SessionLocal, get_db, init_db
from .logging_config import configure_logging
from .routers import api_router

configure_logging(get_settings().log_level)

APP_VERSION = "1.0.0"
REQUEST_ID_HEADER = "X-Request-ID"
_REQUEST_ID_PATTERN = re.compile(r"^[A-Za-z0-9._-]{1,64}$")
request_logger = logging.getLogger("floorfinder.request")

settings = get_settings()

OPENAPI_TAGS = [
    {"name": "Authentication", "description": "Register, sign in, refresh sessions, and manage your profile."},
    {"name": "Customer", "description": "Public store and catalog discovery plus authenticated reservations."},
    {"name": "Retailer", "description": "Store-scoped catalogue, inventory, and pickup verification."},
    {"name": "Admin", "description": "Stores, users, referral metrics, commission ledger, and refunds."},
    {"name": "Payments", "description": "Stripe webhook receiver."},
    {"name": "Demo", "description": "Admin-only sample data reset."},
    {"name": "System", "description": "Health and readiness checks."},
]


API_DOCS_ENABLED = not settings.is_production_like


@asynccontextmanager
async def lifespan(_: FastAPI):
    current = get_settings()
    validate_security_settings(current)
    if not current.is_production_like:
        init_db()
    with SessionLocal() as db:
        platform_settings_service.load_runtime_overrides(db)
    effective = get_settings()
    validate_security_settings(effective)
    configure_logging(effective.log_level)
    if effective.seed_demo_data:
        with SessionLocal() as db:
            services.seed_if_needed(db)
    yield


app = FastAPI(
    title="FloorFinder API",
    description=(
        "REST API for FloorFinder. Use **Authorize** with a demo account in local "
        "development or register a customer account to try protected endpoints."
    ),
    version=APP_VERSION,
    lifespan=lifespan,
    docs_url="/docs" if API_DOCS_ENABLED else None,
    redoc_url="/redoc" if API_DOCS_ENABLED else None,
    openapi_url="/openapi.json" if API_DOCS_ENABLED else None,
    openapi_tags=OPENAPI_TAGS,
    swagger_ui_parameters={
        "persistAuthorization": API_DOCS_ENABLED,
        "displayRequestDuration": True,
        "tryItOutEnabled": True,
    },
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-Request-ID"],
    expose_headers=["X-Request-ID"],
)


def _request_id_from(request: Request) -> str:
    candidate = (request.headers.get("x-request-id") or "").strip()
    if candidate and _REQUEST_ID_PATTERN.fullmatch(candidate):
        return candidate
    return uuid.uuid4().hex


def _apply_security_headers(request: Request, response) -> None:
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "no-referrer")
    response.headers.setdefault(
        "Permissions-Policy", "camera=(), microphone=(), geolocation=()"
    )
    response.headers.setdefault("Cross-Origin-Opener-Policy", "same-origin")
    response.headers.setdefault("Cache-Control", "no-store")
    forwarded_proto = request.headers.get("x-forwarded-proto", "")
    if request.url.scheme == "https" or forwarded_proto == "https":
        response.headers.setdefault(
            "Strict-Transport-Security", "max-age=31536000; includeSubDomains"
        )


@app.middleware("http")
async def request_context(request: Request, call_next):
    request_id = _request_id_from(request)
    request.state.request_id = request_id
    started = time.perf_counter()
    try:
        response = await call_next(request)
    except Exception:
        duration_ms = round((time.perf_counter() - started) * 1000, 2)
        request_logger.error(
            "request_failed",
            extra={
                "request_id": request_id,
                "method": request.method,
                "path": request.url.path,
                "status": 500,
                "duration_ms": duration_ms,
            },
        )
        raise
    duration_ms = round((time.perf_counter() - started) * 1000, 2)
    _apply_security_headers(request, response)
    response.headers[REQUEST_ID_HEADER] = request_id
    request_logger.info(
        "request_completed",
        extra={
            "request_id": request_id,
            "method": request.method,
            "path": request.url.path,
            "status": response.status_code,
            "duration_ms": duration_ms,
        },
    )
    return response


@app.exception_handler(services.ServiceError)
async def service_error_handler(_: Request, exc: services.ServiceError) -> JSONResponse:
    return JSONResponse(
        status_code=exc.status_code,
        content={"detail": exc.detail, "code": exc.code},
    )


@app.exception_handler(RequestValidationError)
async def validation_error_handler(
    _: Request, exc: RequestValidationError
) -> JSONResponse:
    # Never echo submitted values (which may be passwords or provider secrets).
    details = [
        {
            "loc": list(error.get("loc", ())),
            "msg": error.get("msg", "Invalid input."),
            "type": error.get("type", "value_error"),
        }
        for error in exc.errors()
    ]
    return JSONResponse(
        status_code=422,
        content={"detail": details, "code": "validation_error"},
    )


@app.get("/", include_in_schema=False)
def root() -> dict:
    links = {
        "name": "FloorFinder API",
        "health": "/api/health",
        "ready": "/api/ready",
    }
    if API_DOCS_ENABLED:
        links["docs"] = "/docs"
        links["openapi"] = "/openapi.json"
    return links


@app.get("/api/health", tags=["System"], summary="Liveness check")
def health() -> dict:
    return {"status": "ok"}


@app.get("/api/ready", tags=["System"], summary="Readiness check")
def ready(db: Session = Depends(get_db)):
    current = get_settings()
    payload: dict[str, str] = {"status": "ok"}
    if not current.is_production_like:
        payload.update(
            version=APP_VERSION,
            environment=current.normalized_environment,
            payments_provider=current.normalized_payments_provider,
        )
    try:
        db.execute(text("SELECT 1"))
    except Exception:
        request_logger.error("readiness_failed", extra={"event": "readiness_failed"})
        payload["status"] = "unavailable"
        return JSONResponse(status_code=503, content=payload)
    return payload


app.include_router(api_router, prefix="/api")
