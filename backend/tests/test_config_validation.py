import pytest

from app.config import Settings, validate_security_settings


def make_settings(**overrides) -> Settings:
    values = {
        "environment": "development",
        "jwt_secret_key": "x" * 40,
        "seed_demo_data": True,
    }
    values.update(overrides)
    return Settings(_env_file=None, **values)


def test_development_settings_with_secret_are_valid():
    validate_security_settings(make_settings())


def test_missing_or_short_jwt_secret_is_rejected():
    with pytest.raises(RuntimeError, match="JWT_SECRET_KEY"):
        validate_security_settings(make_settings(jwt_secret_key=""))
    with pytest.raises(RuntimeError, match="JWT_SECRET_KEY"):
        validate_security_settings(make_settings(jwt_secret_key="short"))
    with pytest.raises(RuntimeError, match="JWT_SECRET_KEY"):
        validate_security_settings(
            make_settings(
                jwt_secret_key="replace-with-a-random-string-of-at-least-32-characters"
            )
        )


def test_unknown_environment_is_rejected():
    with pytest.raises(RuntimeError, match="ENVIRONMENT"):
        validate_security_settings(make_settings(environment="prod"))


def test_production_requires_demo_seed_disabled():
    with pytest.raises(RuntimeError, match="SEED_DEMO_DATA"):
        validate_security_settings(make_settings(environment="production"))
    validate_security_settings(
        make_settings(environment="production", seed_demo_data=False)
    )
    validate_security_settings(
        make_settings(environment="staging", seed_demo_data=False)
    )


def test_seeded_demo_password_must_not_be_trivially_short():
    with pytest.raises(RuntimeError, match="DEMO_USER_PASSWORD"):
        validate_security_settings(make_settings(demo_user_password="short"))
