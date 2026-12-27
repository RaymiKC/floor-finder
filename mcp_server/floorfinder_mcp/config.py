"""Environment-driven configuration for the FloorFinder MCP server.

All values come from environment variables; nothing is read from files or hardcoded.
The bearer token is never logged or included in :meth:`Settings.redacted`.
"""

from __future__ import annotations

import math
import os
from collections.abc import Mapping
from dataclasses import dataclass
from urllib.parse import urlsplit, urlunsplit

DEFAULT_API_URL = "http://127.0.0.1:8000"
DEFAULT_TIMEOUT_SECONDS = 10.0
MIN_TIMEOUT_SECONDS = 1.0
MAX_TIMEOUT_SECONDS = 120.0
MAX_TOKEN_LENGTH = 8192

ENV_API_URL = "FLOORFINDER_API_URL"
ENV_API_TOKEN = "FLOORFINDER_API_TOKEN"
ENV_ALLOW_WRITES = "FLOORFINDER_MCP_ALLOW_WRITES"
ENV_TIMEOUT_SECONDS = "FLOORFINDER_MCP_TIMEOUT"

_ALLOWED_SCHEMES = ("http", "https")
_DEFAULT_PORTS = {"http": 80, "https": 443}
_TRUTHY = frozenset({"1", "true", "yes", "on"})
_FALSY = frozenset({"0", "false", "no", "off", ""})


class ConfigError(ValueError):
    """Raised when an environment variable holds an invalid value."""


@dataclass(frozen=True)
class Settings:
    """Validated runtime settings.

    Treat ``api_token`` as a secret: it is only ever placed in the ``Authorization``
    header and is excluded from :meth:`redacted`.
    """

    api_base_url: str
    api_token: str | None = None
    allow_writes: bool = False
    timeout_seconds: float = DEFAULT_TIMEOUT_SECONDS

    @property
    def has_token(self) -> bool:
        return bool(self.api_token)

    def redacted(self) -> dict[str, object]:
        """Return a log-safe summary; the token is reduced to ``set``/``unset``."""
        return {
            "api_base_url": self.api_base_url,
            "api_token": "set" if self.api_token else "unset",
            "allow_writes": self.allow_writes,
            "timeout_seconds": self.timeout_seconds,
        }


def _has_control_or_space(value: str) -> bool:
    return any(ord(ch) <= 0x20 or ord(ch) == 0x7F for ch in value)


def normalize_api_base_url(raw: str | None) -> str:
    """Validate ``FLOORFINDER_API_URL`` and return the canonical ``.../api`` base URL.

    Accepts a base with or without the ``/api`` suffix and with or without a trailing
    slash. The result always has scheme ``http`` or ``https``, a host, a path ending in
    ``/api`` and no trailing slash, query string, fragment or embedded credentials.
    """
    value = (raw or "").strip()
    if not value:
        value = DEFAULT_API_URL

    if _has_control_or_space(value):
        raise ConfigError(
            "FLOORFINDER_API_URL must not contain whitespace or control characters."
        )

    parts = urlsplit(value)
    scheme = parts.scheme.lower()
    if scheme not in _ALLOWED_SCHEMES:
        raise ConfigError("FLOORFINDER_API_URL must start with http:// or https://.")
    if not parts.hostname:
        raise ConfigError("FLOORFINDER_API_URL must include a host name.")
    if parts.username is not None or parts.password is not None:
        raise ConfigError(
            "FLOORFINDER_API_URL must not embed credentials; "
            "use FLOORFINDER_API_TOKEN for authentication."
        )
    if parts.query or parts.fragment:
        raise ConfigError(
            "FLOORFINDER_API_URL must not include a query string or fragment."
        )
    try:
        port = parts.port
    except ValueError as exc:
        raise ConfigError("FLOORFINDER_API_URL has an invalid port.") from exc

    path = "/" + parts.path.strip("/") if parts.path.strip("/") else ""
    if not path:
        path = "/api"
    elif not path.endswith("/api"):
        raise ConfigError(
            "FLOORFINDER_API_URL path must be empty or end with '/api'."
        )

    host = parts.hostname.lower()
    if ":" in host:  # IPv6 literal
        host = f"[{host}]"
    if port is None or port == _DEFAULT_PORTS[scheme]:
        netloc = host
    else:
        netloc = f"{host}:{port}"
    return urlunsplit((scheme, netloc, path, "", ""))


def validate_token(raw: str | None) -> str | None:
    """Return the bearer token without surrounding whitespace, or ``None`` when unset.

    Embedded whitespace and control characters are rejected so the token cannot smuggle
    extra HTTP headers into the ``Authorization`` header.
    """
    if raw is None:
        return None
    token = raw.strip()
    if not token:
        return None
    if len(token) > MAX_TOKEN_LENGTH:
        raise ConfigError(
            f"FLOORFINDER_API_TOKEN must be at most {MAX_TOKEN_LENGTH} characters."
        )
    if _has_control_or_space(token):
        raise ConfigError(
            "FLOORFINDER_API_TOKEN must not contain whitespace or control characters."
        )
    return token


def parse_allow_writes(raw: str | None) -> bool:
    """Parse ``FLOORFINDER_MCP_ALLOW_WRITES``. Unset means read-only (``False``)."""
    if raw is None:
        return False
    value = raw.strip().lower()
    if value in _FALSY:
        return False
    if value in _TRUTHY:
        return True
    raise ConfigError(
        "FLOORFINDER_MCP_ALLOW_WRITES must be one of: 0, 1, true, false, yes, no, on, off."
    )


def parse_timeout(raw: str | None) -> float:
    """Parse ``FLOORFINDER_MCP_TIMEOUT`` (seconds) and enforce a safe range."""
    if raw is None or not raw.strip():
        return DEFAULT_TIMEOUT_SECONDS
    try:
        value = float(raw.strip())
    except ValueError as exc:
        raise ConfigError("FLOORFINDER_MCP_TIMEOUT must be a number of seconds.") from exc
    if not math.isfinite(value) or not (
        MIN_TIMEOUT_SECONDS <= value <= MAX_TIMEOUT_SECONDS
    ):
        raise ConfigError(
            f"FLOORFINDER_MCP_TIMEOUT must be between {MIN_TIMEOUT_SECONDS:g} "
            f"and {MAX_TIMEOUT_SECONDS:g} seconds."
        )
    return value


def load_settings(environ: Mapping[str, str] | None = None) -> Settings:
    """Build :class:`Settings` from environment variables (``os.environ`` by default)."""
    env = os.environ if environ is None else environ
    return Settings(
        api_base_url=normalize_api_base_url(env.get(ENV_API_URL)),
        api_token=validate_token(env.get(ENV_API_TOKEN)),
        allow_writes=parse_allow_writes(env.get(ENV_ALLOW_WRITES)),
        timeout_seconds=parse_timeout(env.get(ENV_TIMEOUT_SECONDS)),
    )
