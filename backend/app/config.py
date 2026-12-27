from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


ALLOWED_ENVIRONMENTS = frozenset({"development", "test", "production", "staging"})
PRODUCTION_LIKE_ENVIRONMENTS = frozenset({"production", "staging"})
MIN_JWT_SECRET_LENGTH = 32
MIN_DEMO_PASSWORD_LENGTH = 12
PLACEHOLDER_JWT_SECRET = "replace-with-a-random-string-of-at-least-32-characters"
# Public demo-only default; documented in README.md for sample data. Never use in production.
DEFAULT_DEMO_PASSWORD = "FloorFinder!Demo2026"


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
    jwt_secret_key: str = ""
    jwt_issuer: str = "floorfinder-api"
    access_token_expire_minutes: int = 60
    demo_user_password: str = DEFAULT_DEMO_PASSWORD
    seed_demo_data: bool = True
    login_max_attempts: int = 5
    login_ip_max_attempts: int = 25
    login_window_seconds: int = 300
    register_max_attempts: int = 10
    register_window_seconds: int = 3600
    trusted_proxy_ips: str = "127.0.0.1,::1"

    @property
    def normalized_environment(self) -> str:
        return self.environment.strip().lower()

    @property
    def is_production_like(self) -> bool:
        return self.normalized_environment in PRODUCTION_LIKE_ENVIRONMENTS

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
    if settings.is_production_like:
        if settings.seed_demo_data:
            raise RuntimeError(
                "SEED_DEMO_DATA must be false when ENVIRONMENT is production or staging."
            )
    elif (
        settings.seed_demo_data
        and len(settings.demo_user_password) < MIN_DEMO_PASSWORD_LENGTH
    ):
        raise RuntimeError(
            f"DEMO_USER_PASSWORD must be at least {MIN_DEMO_PASSWORD_LENGTH} characters "
            "when demo data is seeded."
        )


@lru_cache
def get_settings() -> Settings:
    return Settings()
