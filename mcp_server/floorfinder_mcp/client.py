"""Async HTTP client for the FloorFinder REST API.

The client owns an ``httpx.AsyncClient``, attaches the bearer token only to
authenticated endpoints and never logs, echoes or embeds the token in URLs or errors.
"""

from __future__ import annotations

import json
import logging
from collections.abc import Mapping
from typing import Any, Literal
from urllib.parse import quote

import httpx

from . import __version__
from .config import Settings

logger = logging.getLogger(__name__)

MAX_DETAIL_LENGTH = 500

ErrorKind = Literal["http", "timeout", "connection", "invalid_response"]

_STATUS_HINTS: dict[int, str] = {
    400: "Bad request",
    401: "Not authenticated",
    403: "Not authorized",
    404: "Not found",
    409: "Conflict with the current state of the resource",
    422: "The request was rejected as invalid",
    429: "Too many requests",
    500: "FloorFinder API internal server error",
    502: "FloorFinder API gateway error",
    503: "FloorFinder API is unavailable",
    504: "FloorFinder API gateway timeout",
}


class MissingTokenError(Exception):
    """Raised when an authenticated endpoint is called without ``FLOORFINDER_API_TOKEN``."""

    def __init__(self, path: str) -> None:
        self.path = path
        super().__init__("FLOORFINDER_API_TOKEN is not set")


class FloorFinderAPIError(Exception):
    """A failed FloorFinder API call.

    ``str(error)`` is safe to show to an MCP client: it carries the HTTP status, the
    API's ``detail``/``code`` (sanitized) and never the bearer token or URL credentials.
    """

    def __init__(
        self,
        *,
        kind: ErrorKind,
        detail: str,
        status_code: int | None = None,
        code: str | None = None,
        method: str = "",
        path: str = "",
    ) -> None:
        self.kind = kind
        self.status_code = status_code
        self.detail = detail
        self.code = code
        self.method = method
        self.path = path
        super().__init__(self._format())

    def _format(self) -> str:
        target = f"{self.method} {self.path}".strip() or "request"
        if self.kind == "http":
            label = f"HTTP {self.status_code}"
            if self.code:
                label += f", code={self.code}"
            text = f"FloorFinder API error ({label}): {self.detail}"
            if self.status_code in (401, 403):
                text += (
                    " Check FLOORFINDER_API_TOKEN and the signed-in account's role."
                )
            return text
        if self.kind == "timeout":
            return f"FloorFinder API timeout: {target} did not complete in time. {self.detail}"
        if self.kind == "connection":
            return (
                f"FloorFinder API connection failed: {target} could not reach the API. "
                f"{self.detail}"
            )
        return f"FloorFinder API returned an invalid response: {self.detail}"

    def to_dict(self) -> dict[str, Any]:
        """Structured form of the error for callers and tests."""
        payload: dict[str, Any] = {"kind": self.kind, "detail": self.detail}
        if self.status_code is not None:
            payload["status"] = self.status_code
        if self.code:
            payload["code"] = self.code
        if self.method:
            payload["method"] = self.method
        if self.path:
            payload["path"] = self.path
        return payload


def _collapse(text: str, limit: int = MAX_DETAIL_LENGTH) -> str:
    normalized = " ".join(str(text).split())
    if len(normalized) > limit:
        normalized = normalized[: limit - 3].rstrip() + "..."
    return normalized


def _describe_detail(detail: Any) -> str:
    """Render an API ``detail`` value (string, list of validation errors or object)."""
    if detail is None:
        return ""
    if isinstance(detail, str):
        return detail
    if isinstance(detail, list):
        parts: list[str] = []
        for item in detail:
            if isinstance(item, dict):
                location = [
                    str(part)
                    for part in item.get("loc", ())
                    if part not in ("body", "query", "path")
                ]
                message = str(item.get("msg", "")).strip()
                if location and message:
                    parts.append(f"{'.'.join(location)}: {message}")
                elif message:
                    parts.append(message)
                else:
                    parts.append("invalid value")
            else:
                parts.append(str(item))
        return "; ".join(part for part in parts if part)
    if isinstance(detail, dict):
        return json.dumps(detail, ensure_ascii=False, sort_keys=True)
    return str(detail)


def _parse_error(response: httpx.Response) -> tuple[str, str | None]:
    """Extract ``(detail, code)`` from a FloorFinder error response body."""
    fallback = (
        _STATUS_HINTS.get(response.status_code)
        or response.reason_phrase
        or "request failed"
    )
    try:
        payload = response.json()
    except ValueError:
        text = _collapse(response.text or "")
        return (text or fallback, None)
    if not isinstance(payload, dict):
        return (fallback, None)

    raw_detail = payload.get("detail")
    if raw_detail is None:
        raw_detail = payload.get("message")
    detail = _collapse(_describe_detail(raw_detail)) if raw_detail is not None else ""

    raw_code = payload.get("code")
    code = None
    if isinstance(raw_code, str) and raw_code.strip():
        code = _collapse(raw_code, 64)
    return (detail or fallback, code)


class FloorFinderClient:
    """Async client for the FloorFinder REST API.

    Create one instance per event loop and call :meth:`aclose` (or use ``async with``)
    when done. ``transport`` lets tests inject an ``httpx.MockTransport``.
    """

    def __init__(
        self,
        settings: Settings,
        *,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self._settings = settings
        self._http = httpx.AsyncClient(
            timeout=httpx.Timeout(settings.timeout_seconds),
            transport=transport,
            follow_redirects=False,
            headers={
                "Accept": "application/json",
                "User-Agent": f"floorfinder-mcp/{__version__}",
            },
        )

    @property
    def settings(self) -> Settings:
        return self._settings

    async def __aenter__(self) -> FloorFinderClient:
        return self

    async def __aexit__(self, *exc_info: object) -> None:
        await self.aclose()

    async def aclose(self) -> None:
        await self._http.aclose()

    def _safe(self, text: str) -> str:
        token = self._settings.api_token
        if token and token in text:
            text = text.replace(token, "[redacted]")
        return _collapse(text)

    def _url_for(self, path: str) -> str:
        return f"{self._settings.api_base_url}/{path.lstrip('/')}"

    async def request(
        self,
        method: str,
        path: str,
        *,
        params: Mapping[str, Any] | None = None,
        json_body: Any | None = None,
        authenticated: bool = False,
    ) -> Any:
        """Send a request and return the decoded JSON body (``{}`` for an empty 2xx body).

        ``authenticated=True`` attaches ``Authorization: Bearer <token>`` and raises
        :class:`MissingTokenError` before any network call when no token is configured.
        Public endpoints never receive the token.
        """
        clean_path = "/" + path.lstrip("/")
        url = self._url_for(clean_path)
        headers: dict[str, str] = {}
        if authenticated:
            token = self._settings.api_token
            if not token:
                raise MissingTokenError(clean_path)
            headers["Authorization"] = f"Bearer {token}"

        request_kwargs: dict[str, Any] = {"params": params, "headers": headers}
        if json_body is not None:
            request_kwargs["json"] = json_body

        logger.debug("FloorFinder API request: %s %s", method, clean_path)
        try:
            response = await self._http.request(method, url, **request_kwargs)
        except httpx.TimeoutException:
            raise FloorFinderAPIError(
                kind="timeout",
                method=method,
                path=clean_path,
                detail=f"Timed out after {self._settings.timeout_seconds:g}s.",
            ) from None
        except httpx.HTTPError as exc:
            raise FloorFinderAPIError(
                kind="connection",
                method=method,
                path=clean_path,
                detail=self._safe(f"{type(exc).__name__}."),
            ) from None

        logger.debug(
            "FloorFinder API response: %s %s -> HTTP %s",
            method,
            clean_path,
            response.status_code,
        )
        if response.status_code >= 400:
            detail, code = _parse_error(response)
            raise FloorFinderAPIError(
                kind="http",
                status_code=response.status_code,
                detail=self._safe(detail),
                code=self._safe(code) if code else None,
                method=method,
                path=clean_path,
            )
        if not response.content:
            return {}
        try:
            return response.json()
        except ValueError:
            raise FloorFinderAPIError(
                kind="invalid_response",
                status_code=response.status_code,
                method=method,
                path=clean_path,
                detail=(
                    f"{method} {clean_path} returned HTTP {response.status_code} "
                    "with a non-JSON body."
                ),
            ) from None

    # --- Public endpoints -------------------------------------------------------

    async def get_meta(self) -> dict[str, Any]:
        return await self.request("GET", "/meta")

    async def search_offers(
        self,
        *,
        city: str,
        flooring_type: str,
        area_sqft: float,
        waste_percent: float,
        sort: str,
    ) -> dict[str, Any]:
        return await self.request(
            "GET",
            "/offers/search",
            params={
                "city": city,
                "flooring_type": flooring_type,
                "area_sqft": area_sqft,
                "waste_percent": waste_percent,
                "sort": sort,
            },
        )

    async def get_offer(
        self, offer_id: int, *, area_sqft: float, waste_percent: float
    ) -> dict[str, Any]:
        return await self.request(
            "GET",
            f"/offers/{offer_id}",
            params={"area_sqft": area_sqft, "waste_percent": waste_percent},
        )

    # --- Authenticated endpoints ------------------------------------------------

    async def get_my_profile(self) -> dict[str, Any]:
        return await self.request("GET", "/auth/me", authenticated=True)

    async def get_reservation(self, reference: str) -> dict[str, Any]:
        return await self.request(
            "GET", f"/reservations/{quote(reference, safe='')}", authenticated=True
        )

    async def cancel_reservation(self, reference: str) -> dict[str, Any]:
        return await self.request(
            "POST",
            f"/reservations/{quote(reference, safe='')}/cancel",
            authenticated=True,
        )

    async def get_retailer_locations(self) -> list[dict[str, Any]]:
        return await self.request("GET", "/retailer/locations", authenticated=True)

    async def get_retailer_inventory(self, location_id: int) -> dict[str, Any]:
        return await self.request(
            "GET",
            f"/retailer/locations/{location_id}/inventory",
            authenticated=True,
        )

    async def update_stock(self, lot_id: int, on_hand_boxes: int) -> dict[str, Any]:
        return await self.request(
            "PUT",
            f"/retailer/lots/{lot_id}/stock",
            json_body={"on_hand_boxes": on_hand_boxes},
            authenticated=True,
        )

    async def mark_sold_out(self, lot_id: int) -> dict[str, Any]:
        return await self.request(
            "POST", f"/retailer/lots/{lot_id}/sold-out", authenticated=True
        )

    async def confirm_sale(self, reference: str, pickup_code: str) -> dict[str, Any]:
        return await self.request(
            "POST",
            f"/retailer/reservations/{quote(reference, safe='')}/confirm",
            json_body={"pickup_code": pickup_code},
            authenticated=True,
        )

    async def confirm_pickup(self, pickup_code: str) -> dict[str, Any]:
        return await self.request(
            "POST",
            "/retailer/pickups/confirm",
            json_body={"pickup_code": pickup_code},
            authenticated=True,
        )

    async def get_admin_overview(self) -> dict[str, Any]:
        return await self.request("GET", "/admin/overview", authenticated=True)

    async def create_reservation(
        self, *, offer_id: int, area_sqft: float, waste_percent: float
    ) -> dict[str, Any]:
        return await self.request(
            "POST",
            "/reservations",
            json_body={
                "offer_id": offer_id,
                "area_sqft": area_sqft,
                "waste_percent": waste_percent,
            },
            authenticated=True,
        )

    async def reset_demo(self) -> dict[str, Any]:
        return await self.request("POST", "/demo/reset", authenticated=True)
