"""Shared fixtures for the FloorFinder MCP server tests."""

from __future__ import annotations

import json
from collections.abc import Callable
from typing import Any

import httpx
import pytest

from floorfinder_mcp.config import Settings

API_BASE = "http://api.test/api"


class RecordingAPI:
    """Scriptable ``httpx.MockTransport`` handler that records every request.

    Routes are keyed by ``(method, path)`` where ``path`` is relative to the ``/api``
    prefix, for example ``("GET", "/offers/search")``.
    """

    def __init__(self) -> None:
        self.requests: list[httpx.Request] = []
        self.request_bodies: list[Any] = []
        self._routes: dict[
            tuple[str, str],
            tuple[int, Any] | Callable[[httpx.Request], httpx.Response],
        ] = {}

    def route(
        self, method: str, path: str, payload: Any = None, *, status: int = 200
    ) -> None:
        self._routes[(method.upper(), path)] = (status, payload)

    def route_handler(
        self,
        method: str,
        path: str,
        handler: Callable[[httpx.Request], httpx.Response],
    ) -> None:
        self._routes[(method.upper(), path)] = handler

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        self.request_bodies.append(_decode_body(request))
        path = request.url.path
        if path.startswith("/api/"):
            path = path[len("/api") :]
        entry = self._routes.get((request.method.upper(), path))
        if entry is None:
            return httpx.Response(
                599,
                json={
                    "detail": f"No mock route for {request.method} {path}",
                    "code": "mock_missing",
                },
            )
        if callable(entry):
            return entry(request)
        status, payload = entry
        if payload is None:
            return httpx.Response(status)
        return httpx.Response(status, json=payload)

    @property
    def transport(self) -> httpx.MockTransport:
        return httpx.MockTransport(self)

    @property
    def last_request(self) -> httpx.Request:
        assert self.requests, "no request was recorded"
        return self.requests[-1]

    def calls(self, method: str, path: str) -> list[httpx.Request]:
        """Requests recorded for ``method`` and a path relative to ``/api``."""
        return [
            request
            for request in self.requests
            if request.method.upper() == method.upper()
            and request.url.path == f"/api{path}"
        ]


def _decode_body(request: httpx.Request) -> Any:
    body = request.content
    if not body:
        return None
    try:
        return json.loads(body)
    except ValueError:
        return body.decode("utf-8", errors="replace")


@pytest.fixture
def api() -> RecordingAPI:
    return RecordingAPI()


@pytest.fixture
def make_settings() -> Callable[..., Settings]:
    def _make(**overrides: Any) -> Settings:
        values: dict[str, Any] = {
            "api_base_url": API_BASE,
            "api_token": None,
            "allow_writes": False,
            "timeout_seconds": 5.0,
        }
        values.update(overrides)
        return Settings(**values)

    return _make
