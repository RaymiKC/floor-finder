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


def production_settings(**overrides) -> Settings:
    values = {
        "environment": "production",
        "jwt_secret_key": "x" * 40,
        "seed_demo_data": False,
        "payments_provider": "stripe",
        "stripe_secret_key": "sk_test_51FloorFinderReviewKey0001",
        "stripe_webhook_secret": "whsec_FloorFinderReviewSecret0001",
        "frontend_url": "https://floorfinder.example.com",
        "cors_origins": "https://floorfinder.example.com",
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
        validate_security_settings(production_settings(seed_demo_data=True))
    validate_security_settings(production_settings())
    validate_security_settings(production_settings(environment="staging"))


def test_seeded_demo_password_must_not_be_trivially_short():
    with pytest.raises(RuntimeError, match="DEMO_USER_PASSWORD"):
        validate_security_settings(make_settings(demo_user_password="short"))


def test_production_requires_stripe_provider_and_keys():
    with pytest.raises(RuntimeError, match="PAYMENTS_PROVIDER"):
        validate_security_settings(production_settings(payments_provider="manual"))
    with pytest.raises(RuntimeError, match="STRIPE_SECRET_KEY"):
        validate_security_settings(production_settings(stripe_secret_key=""))
    with pytest.raises(RuntimeError, match="STRIPE_SECRET_KEY"):
        validate_security_settings(
            production_settings(stripe_secret_key="CHANGE_ME_stripe_secret_key")
        )
    with pytest.raises(RuntimeError, match="STRIPE_WEBHOOK_SECRET"):
        validate_security_settings(production_settings(stripe_webhook_secret=""))
    with pytest.raises(RuntimeError, match="STRIPE_WEBHOOK_SECRET"):
        validate_security_settings(
            production_settings(stripe_webhook_secret="CHANGE_ME_stripe_webhook_secret")
        )
    with pytest.raises(RuntimeError, match="PAYMENTS_PROVIDER"):
        validate_security_settings(production_settings(payments_provider="paypal"))
    with pytest.raises(RuntimeError, match="SMTP_STARTTLS"):
        validate_security_settings(
            production_settings(smtp_host="smtp.example.com", smtp_starttls=False)
        )
    validate_security_settings(
        production_settings(smtp_host="smtp.example.com", smtp_starttls=True)
    )


def test_stripe_provider_requires_keys_outside_production():
    with pytest.raises(RuntimeError, match="STRIPE_SECRET_KEY"):
        validate_security_settings(make_settings(payments_provider="stripe"))
    validate_security_settings(
        make_settings(
            payments_provider="stripe",
            stripe_secret_key="sk_test_51FloorFinderReviewKey0001",
            stripe_webhook_secret="whsec_FloorFinderReviewSecret0001",
        )
    )
    with pytest.raises(RuntimeError, match="STRIPE_SECRET_KEY"):
        validate_security_settings(
            make_settings(
                payments_provider="stripe",
                stripe_secret_key="sk_test_replace_me",
                stripe_webhook_secret="whsec_FloorFinderReviewSecret0001",
            )
        )


def test_production_requires_https_frontend_and_explicit_cors():
    with pytest.raises(RuntimeError, match="FRONTEND_URL"):
        validate_security_settings(production_settings(frontend_url="http://floorfinder.example.com"))
    with pytest.raises(RuntimeError, match="CORS_ORIGINS"):
        validate_security_settings(production_settings(cors_origins="*"))
    with pytest.raises(RuntimeError, match="CORS_ORIGINS"):
        validate_security_settings(production_settings(cors_origins="https://*.example.com"))
    with pytest.raises(RuntimeError, match="CORS_ORIGINS"):
        validate_security_settings(production_settings(cors_origins=""))


def test_defaults_and_cookie_secure_behavior():
    dev = make_settings()
    assert dev.access_token_expire_minutes == 15
    assert dev.refresh_token_expire_days == 14
    assert dev.secure_cookies is False
    assert dev.effective_reservation_hold_minutes == 30
    prod = production_settings()
    assert prod.secure_cookies is True
    assert production_settings(environment="staging").secure_cookies is True
    assert production_settings(cookie_secure=False).secure_cookies is False
    assert make_settings(cookie_secure=True).secure_cookies is True
    assert make_settings(reservation_hold_minutes=5).effective_reservation_hold_minutes == 30
    assert make_settings(reservation_hold_minutes=45).effective_reservation_hold_minutes == 45
