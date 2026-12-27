"""Tests for environment configuration and URL normalization."""

from __future__ import annotations

import pytest

from floorfinder_mcp.config import (
    DEFAULT_API_URL,
    DEFAULT_TIMEOUT_SECONDS,
    ConfigError,
    load_settings,
    normalize_api_base_url,
    parse_allow_writes,
    parse_timeout,
    validate_token,
)


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        (None, "http://127.0.0.1:8000/api"),
        ("", "http://127.0.0.1:8000/api"),
        ("   ", "http://127.0.0.1:8000/api"),
        ("http://127.0.0.1:8000", "http://127.0.0.1:8000/api"),
        ("http://127.0.0.1:8000/", "http://127.0.0.1:8000/api"),
        ("http://127.0.0.1:8000/api", "http://127.0.0.1:8000/api"),
        ("http://127.0.0.1:8000/api/", "http://127.0.0.1:8000/api"),
        ("  http://127.0.0.1:8000/api/  ", "http://127.0.0.1:8000/api"),
        ("HTTPS://Example.COM/api/", "https://example.com/api"),
        ("https://example.com", "https://example.com/api"),
        ("https://example.com:443/api", "https://example.com/api"),
        ("http://example.com:80", "http://example.com/api"),
        ("http://example.com:8080/backend/api/", "http://example.com:8080/backend/api"),
        ("http://[::1]:9000", "http://[::1]:9000/api"),
        ("http://[::1]:9000/api/", "http://[::1]:9000/api"),
    ],
)
def test_normalize_api_base_url(raw: str | None, expected: str) -> None:
    assert normalize_api_base_url(raw) == expected


def test_default_api_url_gets_api_prefix() -> None:
    assert normalize_api_base_url(DEFAULT_API_URL) == "http://127.0.0.1:8000/api"


@pytest.mark.parametrize(
    "raw",
    [
        "ftp://example.com",
        "ws://example.com/api",
        "example.com:8000",
        "not a url",
        "http://",
        "http:///api",
        "http://user:secret@example.com",
        "http://user@example.com/api",
        "http://example.com/api?foo=bar",
        "http://example.com/api#frag",
        "http://example.com/other",
        "http://example.com/notapi",
        "http://example.com:99999",
        "http://example.com:abc",
        "http://example.com /api",
        "http://example.com/api\nX-Injected: 1",
    ],
)
def test_normalize_api_base_url_rejects_invalid_values(raw: str) -> None:
    with pytest.raises(ConfigError):
        normalize_api_base_url(raw)


def test_validate_token_strips_surrounding_whitespace() -> None:
    assert validate_token(None) is None
    assert validate_token("") is None
    assert validate_token("   ") is None
    assert validate_token("  eyJ.demo.token \n") == "eyJ.demo.token"


@pytest.mark.parametrize(
    "raw",
    [
        "two words",
        "line\nbreak",
        "carriage\rreturn",
        "tab\there",
        "nul\x00byte",
        "abc\r\nX-Injected: yes",
        "x" * 9000,
    ],
)
def test_validate_token_rejects_header_injection_and_oversized_values(raw: str) -> None:
    with pytest.raises(ConfigError):
        validate_token(raw)


@pytest.mark.parametrize("raw", [None, "", "0", "false", "FALSE", "no", "off", " 0 "])
def test_allow_writes_disabled_by_default_and_for_falsy_values(raw: str | None) -> None:
    assert parse_allow_writes(raw) is False


@pytest.mark.parametrize("raw", ["1", "true", "TRUE", "yes", "on", " 1 "])
def test_allow_writes_enabled_for_truthy_values(raw: str) -> None:
    assert parse_allow_writes(raw) is True


@pytest.mark.parametrize("raw", ["2", "maybe", "enabled"])
def test_allow_writes_rejects_unknown_values(raw: str) -> None:
    with pytest.raises(ConfigError):
        parse_allow_writes(raw)


def test_timeout_defaults_and_accepts_in_range_values() -> None:
    assert parse_timeout(None) == DEFAULT_TIMEOUT_SECONDS
    assert parse_timeout("") == DEFAULT_TIMEOUT_SECONDS
    assert parse_timeout("30") == 30.0
    assert parse_timeout(" 2.5 ") == 2.5
    assert parse_timeout("120") == 120.0


@pytest.mark.parametrize("raw", ["abc", "0", "-1", "121", "nan", "inf", "0.5"])
def test_timeout_rejects_invalid_values(raw: str) -> None:
    with pytest.raises(ConfigError):
        parse_timeout(raw)


def test_load_settings_defaults_are_read_only_and_tokenless() -> None:
    settings = load_settings({})
    assert settings.api_base_url == "http://127.0.0.1:8000/api"
    assert settings.api_token is None
    assert settings.has_token is False
    assert settings.allow_writes is False
    assert settings.timeout_seconds == DEFAULT_TIMEOUT_SECONDS


def test_load_settings_reads_all_environment_variables() -> None:
    settings = load_settings(
        {
            "FLOORFINDER_API_URL": "https://floorfinder.example/api/",
            "FLOORFINDER_API_TOKEN": " demo.jwt.token ",
            "FLOORFINDER_MCP_ALLOW_WRITES": "1",
            "FLOORFINDER_MCP_TIMEOUT": "25",
        }
    )
    assert settings.api_base_url == "https://floorfinder.example/api"
    assert settings.api_token == "demo.jwt.token"
    assert settings.has_token is True
    assert settings.allow_writes is True
    assert settings.timeout_seconds == 25.0


def test_load_settings_propagates_config_errors() -> None:
    with pytest.raises(ConfigError):
        load_settings({"FLOORFINDER_API_URL": "ftp://example.com"})
    with pytest.raises(ConfigError):
        load_settings({"FLOORFINDER_MCP_ALLOW_WRITES": "please"})
    with pytest.raises(ConfigError):
        load_settings({"FLOORFINDER_API_TOKEN": "bad token"})


def test_redacted_never_exposes_the_token() -> None:
    settings = load_settings({"FLOORFINDER_API_TOKEN": "super-secret-token-value"})
    summary = settings.redacted()
    assert summary["api_token"] == "set"
    assert "super-secret-token-value" not in repr(summary)
