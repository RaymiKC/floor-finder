from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.orm import Session

from . import services
from .config import get_settings, validate_security_settings
from .database import SessionLocal, get_db, init_db
from .routers import api_router

settings = get_settings()

OPENAPI_TAGS = [
    {"name": "Authentication", "description": "Register, sign in, and inspect the current user."},
    {"name": "Customer", "description": "Public catalog search plus authenticated reservations."},
    {"name": "Retailer", "description": "Store-scoped inventory and pickup confirmation."},
    {"name": "Admin", "description": "Referral metrics and commission ledger."},
    {"name": "Demo", "description": "Admin-only sample data reset."},
    {"name": "System", "description": "Health checks."},
]


API_DOCS_ENABLED = not settings.is_production_like


@asynccontextmanager
async def lifespan(_: FastAPI):
    validate_security_settings(settings)
    init_db()
    if settings.seed_demo_data:
        with SessionLocal() as db:
            services.seed_if_needed(db)
    yield


app = FastAPI(
    title="FloorFinder API",
    description=(
        "Authenticated REST API for the FloorFinder prototype. Use **Authorize** with a "
        "demo account (see README) or register a customer account to try protected endpoints."
    ),
    version="0.2.0",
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
    allow_credentials=False,
    allow_methods=["GET", "POST", "PUT", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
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
    return response


@app.exception_handler(services.ServiceError)
async def service_error_handler(_: Request, exc: services.ServiceError) -> JSONResponse:
    return JSONResponse(
        status_code=exc.status_code,
        content={"detail": exc.detail, "code": exc.code},
    )


@app.get("/", include_in_schema=False)
def root() -> dict:
    links = {
        "name": "FloorFinder API",
        "health": "/api/health",
    }
    if API_DOCS_ENABLED:
        links["docs"] = "/docs"
        links["openapi"] = "/openapi.json"
    return links


@app.get("/api/health", tags=["System"], summary="Health check")
def health(db: Session = Depends(get_db)) -> dict:
    db.execute(text("SELECT 1"))
    return {"status": "ok"}


app.include_router(api_router, prefix="/api")
