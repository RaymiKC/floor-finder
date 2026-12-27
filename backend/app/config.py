import threading
from functools import lru_cache
from urllib.parse import urlparse

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


ALLOWED_ENVIRONMENTS = frozenset({"development", "test", "production", "staging"})
PRODUCTION_LIKE_ENVIRONMENTS = frozenset({"production", "staging"})
ALLOWED_PAYMENTS_PROVIDERS = frozenset({"manual", "stripe"})
MIN_JWT_SECRET_LENGTH = 32
MIN_DEMO_PASSWORD_LENGTH = 12
MIN_RESERVATION_HOLD_MINUTES = 30
PLACEHOLDER_JWT_SECRET = "replace-with-a-random-string-of-at-least-32-characters"
# Public demo-only default; documented in README.md for sample data. Never use in production.
DEFAULT_DEMO_PASSWORD = "FloorFinder!Demo2026"
_PLACEHOLDER_SECRET_MARKERS = (
    "change_me",
    "change-me",
    "replace_me",
    "replace-me",
    "placeholder",
    "your_",
)


def _is_placeholder_secret(value: str) -> bool:
    lowered = value.strip().lower()
    if not lowered:
        return True
    return any(marker in lowered for marker in _PLACEHOLDER_SECRET_MARKERS)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    database_url: str = (
        "postgresql+psycopg://floorfinder:floorfinder@localhost:5432/floorfinder"
    )
    cors_origins: str = (
        "http://localhost:5173,http://127.0.0.1:5173,http://localhost:8080"
    )
    environment: str = "development"
    jwt_secret_key: str = Field(default="", repr=False)
    jwt_issuer: str = "floorfinder-api"
    access_token_expire_minutes: int = 15
    refresh_token_expire_days: int = 14
    password_reset_expire_minutes: int = 60
    cookie_secure: bool | None = None
    demo_user_password: str = Field(default=DEFAULT_DEMO_PASSWORD, repr=False)
    seed_demo_data: bool = True
    login_max_attempts: int = 5
    login_ip_max_attempts: int = 25
    login_window_seconds: int = 300
    register_max_attempts: int = 10
    register_window_seconds: int = 3600
    password_reset_max_attempts: int = 10
    password_reset_window_seconds: int = 900
    trusted_proxy_ips: str = "127.0.0.1,::1"
    log_level: str = "INFO"

    payments_provider: str = "manual"
    stripe_secret_key: str = Field(default="", repr=False)
    stripe_webhook_secret: str = Field(default="", repr=False)
    stripe_api_base_url: str = "https://api.stripe.com"
    frontend_url: str = "http://localhost:5173"
    reservation_hold_minutes: int = 30

    smtp_host: str = ""
    smtp_port: int = 587
    smtp_username: str = Field(default="", repr=False)
    smtp_password: str = Field(default="", repr=False)
    smtp_from: str = "FloorFinder <no-reply@floorfinder.local>"
    smtp_starttls: bool = True

    bootstrap_admin_email: str = ""
    bootstrap_admin_password: str = Field(default="", repr=False)
    bootstrap_admin_name: str = "FloorFinder Admin"

    @property
    def normalized_environment(self) -> str:
        return self.environment.strip().lower()

    @property
    def is_production_like(self) -> bool:
        return self.normalized_environment in PRODUCTION_LIKE_ENVIRONMENTS

    @property
    def normalized_payments_provider(self) -> str:
        return self.payments_provider.strip().lower()

    @property
    def effective_reservation_hold_minutes(self) -> int:
        minutes = int(self.reservation_hold_minutes or 0)
        return max(MIN_RESERVATION_HOLD_MINUTES, minutes)

    @property
    def secure_cookies(self) -> bool:
        if self.cookie_secure is not None:
            return bool(self.cookie_secure)
        return self.is_production_like

    @property
    def frontend_base_url(self) -> str:
        return self.frontend_url.strip().rstrip("/")

    @property
    def smtp_enabled(self) -> bool:
        return bool(self.smtp_host.strip())

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


def validate_security_settings(settings: Settings) -> None:
    environment = settings.normalized_environment
    if environment not in ALLOWED_ENVIRONMENTS:
        raise RuntimeError(
            "ENVIRONMENT must be one of: " + ", ".join(sorted(ALLOWED_ENVIRONMENTS)) + "."
        )
    jwt_secret = settings.jwt_secret_key.strip()
    if len(jwt_secret) < MIN_JWT_SECRET_LENGTH or jwt_secret == PLACEHOLDER_JWT_SECRET:
        raise RuntimeError(
            f"JWT_SECRET_KEY must be set to a random value of at least "
            f"{MIN_JWT_SECRET_LENGTH} characters."
        )
    provider = settings.normalized_payments_provider
    if provider not in ALLOWED_PAYMENTS_PROVIDERS:
        raise RuntimeError("PAYMENTS_PROVIDER must be one of: manual, stripe.")
    if provider == "stripe":
        if _is_placeholder_secret(settings.stripe_secret_key):
            raise RuntimeError(
                "STRIPE_SECRET_KEY must be set to a real Stripe key when PAYMENTS_PROVIDER is stripe."
            )
        if _is_placeholder_secret(settings.stripe_webhook_secret):
            raise RuntimeError(
                "STRIPE_WEBHOOK_SECRET must be set to a real webhook signing secret "
                "when PAYMENTS_PROVIDER is stripe."
            )
    if settings.is_production_like:
        if settings.seed_demo_data:
            raise RuntimeError(
                "SEED_DEMO_DATA must be false when ENVIRONMENT is production or staging."
            )
        if settings.smtp_enabled and not settings.smtp_starttls:
            raise RuntimeError(
                "SMTP_STARTTLS must be true when SMTP_HOST is configured in production or staging."
            )
        if provider != "stripe":
            raise RuntimeError(
                "PAYMENTS_PROVIDER must be stripe when ENVIRONMENT is production or staging."
            )
        parsed = urlparse(settings.frontend_url.strip())
        if parsed.scheme != "https" or not parsed.netloc:
            raise RuntimeError(
                "FRONTEND_URL must be an https URL in production or staging."
            )
        origins = settings.cors_origin_list
        if not origins or any("*" in origin for origin in origins):
            raise RuntimeError(
                "CORS_ORIGINS must list explicit origins without wildcards in "
                "production or staging."
            )
    elif (
        settings.seed_demo_data
        and len(settings.demo_user_password) < MIN_DEMO_PASSWORD_LENGTH
    ):
        raise RuntimeError(
            f"DEMO_USER_PASSWORD must be at least {MIN_DEMO_PASSWORD_LENGTH} characters "
            "when demo data is seeded."
        )


_runtime_overrides: dict[str, object] = {}
_settings_lock = threading.RLock()


@lru_cache(maxsize=1)
def _cached_settings() -> Settings:
    base = Settings()
    if _runtime_overrides:
        return base.model_copy(update=_runtime_overrides)
    return base


def _clear_settings_cache() -> None:
    with _settings_lock:
        _cached_settings.cache_clear()


def get_settings() -> Settings:
    with _settings_lock:
        return _cached_settings()


get_settings.cache_clear = _clear_settings_cache  # type: ignore[attr-defined]


def set_runtime_overrides(overrides: dict[str, object]) -> None:
    global _runtime_overrides
    with _settings_lock:
        _runtime_overrides = dict(overrides)
        _cached_settings.cache_clear()


def clear_runtime_overrides() -> None:
    with _settings_lock:
        global _runtime_overrides
        _runtime_overrides = {}
        _cached_settings.cache_clear()


def get_runtime_override_keys() -> set[str]:
    with _settings_lock:
        return set(_runtime_overrides)
