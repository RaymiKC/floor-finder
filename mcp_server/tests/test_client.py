"""Unit tests for FloorFinderClient using httpx.MockTransport (no live API)."""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

import httpx
import pytest

from floorfinder_mcp.client import (
    FloorFinderAPIError,
    FloorFinderClient,
    MissingTokenError,
)
from floorfinder_mcp.config import Settings

TOKEN = "test-bearer-token-123"


def _raise(error_factory: Callable[[], httpx.HTTPError]) -> Callable[[httpx.Request], httpx.Response]:
    def handler(request: httpx.Request) -> httpx.Response:
        raise error_factory()

    return handler


async def test_public_request_never_sends_authorization_header(
    api, make_settings: Callable[..., Settings]
) -> None:
    api.route("GET", "/meta", {"cities": ["Toronto"], "currency": "CAD"})
    async with FloorFinderClient(
        make_settings(api_token=TOKEN), transport=api.transport
    ) as client:
        data = await client.get_meta()

    assert data == {"cities": ["Toronto"], "currency": "CAD"}
    request = api.last_request
    assert request.method == "GET"
    assert str(request.url) == "http://api.test/api/meta"
    assert "authorization" not in request.headers
    assert request.headers["accept"] == "application/json"
    assert request.headers["user-agent"].startswith("floorfinder-mcp/")


async def test_authenticated_request_injects_bearer_header(
    api, make_settings: Callable[..., Settings]
) -> None:
    payload = {
        "id": 1,
        "email": "customer@example.ca",
        "full_name": "Test Customer",
        "role": "customer",
        "location": None,
    }
    api.route("GET", "/auth/me", payload)
    async with FloorFinderClient(
        make_settings(api_token=TOKEN), transport=api.transport
    ) as client:
        profile = await client.get_my_profile()

    assert profile == payload
    request = api.last_request
    assert request.method == "GET"
    assert request.url.path == "/api/auth/me"
    assert request.headers["authorization"] == f"Bearer {TOKEN}"
    assert TOKEN not in str(request.url)


async def test_authenticated_request_without_token_fails_before_network(
    api, make_settings: Callable[..., Settings]
) -> None:
    async with FloorFinderClient(make_settings(), transport=api.transport) as client:
        with pytest.raises(MissingTokenError):
            await client.get_my_profile()
        with pytest.raises(MissingTokenError):
            await client.reset_demo()

    assert api.requests == []


async def test_search_offers_sends_query_parameters(
    api, make_settings: Callable[..., Settings]
) -> None:
    api.route("GET", "/offers/search", {"criteria": {}, "offers": [], "result_count": 0})
    async with FloorFinderClient(make_settings(), transport=api.transport) as client:
        await client.search_offers(
            city="Toronto",
            flooring_type="Vinyl",
            area_sqft=750.5,
            waste_percent=12.5,
            sort="availability",
        )

    request = api.last_request
    assert request.url.path == "/api/offers/search"
    assert dict(request.url.params) == {
        "city": "Toronto",
        "flooring_type": "Vinyl",
        "area_sqft": "750.5",
        "waste_percent": "12.5",
        "sort": "availability",
    }


async def test_get_offer_builds_path_and_parameters(
    api, make_settings: Callable[..., Settings]
) -> None:
    api.route("GET", "/offers/7", {"id": 7, "project_total": 1234.5})
    async with FloorFinderClient(make_settings(), transport=api.transport) as client:
        offer = await client.get_offer(7, area_sqft=640.0, waste_percent=10.0)

    assert offer == {"id": 7, "project_total": 1234.5}
    request = api.last_request
    assert request.url.path == "/api/offers/7"
    assert dict(request.url.params) == {"area_sqft": "640.0", "waste_percent": "10.0"}


async def test_reference_is_percent_encoded_in_path(
    api, make_settings: Callable[..., Settings]
) -> None:
    api.route("GET", "/reservations/a/b", {"reference": "a/b"})
    async with FloorFinderClient(
        make_settings(api_token=TOKEN), transport=api.transport
    ) as client:
        await client.get_reservation("a/b")

    assert api.last_request.url.raw_path.startswith(b"/api/reservations/a%2Fb")


@pytest.mark.parametrize(
    ("status", "detail", "code"),
    [
        (401, "Not authenticated.", "not_authenticated"),
        (403, "Retailer access required.", "forbidden"),
        (404, "We couldn't find reservation FF-9999.", "reservation_not_found"),
        (
            409,
            "3 boxes are held for active reservations and stay protected.",
            "held_stock_protected",
        ),
        (422, "Project area must be greater than zero.", "invalid_area"),
        (429, "Too many requests.", "rate_limited"),
        (500, "Unexpected failure.", "server_error"),
    ],
)
async def test_error_statuses_map_to_structured_api_error(
    api,
    make_settings: Callable[..., Settings],
    status: int,
    detail: str,
    code: str,
) -> None:
    api.route("GET", "/meta", {"detail": detail, "code": code}, status=status)
    async with FloorFinderClient(make_settings(), transport=api.transport) as client:
        with pytest.raises(FloorFinderAPIError) as excinfo:
            await client.get_meta()

    error = excinfo.value
    assert error.kind == "http"
    assert error.status_code == status
    assert error.detail == detail
    assert error.code == code
    assert error.to_dict() == {
        "kind": "http",
        "detail": detail,
        "status": status,
        "code": code,
        "method": "GET",
        "path": "/meta",
    }
    message = str(error)
    assert f"HTTP {status}" in message
    assert f"code={code}" in message
    assert detail in message
    if status in (401, 403):
        assert "FLOORFINDER_API_TOKEN" in message
    else:
        assert "FLOORFINDER_API_TOKEN" not in message


async def test_error_detail_redacts_echoed_token(
    api, make_settings: Callable[..., Settings]
) -> None:
    api.route(
        "GET",
        "/auth/me",
        {"detail": f"Token {TOKEN} is not valid", "code": "invalid_token"},
        status=401,
    )
    async with FloorFinderClient(
        make_settings(api_token=TOKEN), transport=api.transport
    ) as client:
        with pytest.raises(FloorFinderAPIError) as excinfo:
            await client.get_my_profile()

    message = str(excinfo.value)
    assert TOKEN not in message
    assert "[redacted]" in message
    assert "HTTP 401" in message


async def test_422_validation_detail_list_is_formatted(
    api, make_settings: Callable[..., Settings]
) -> None:
    api.route(
        "GET",
        "/offers/5",
        {
            "detail": [
                {
                    "type": "greater_than",
                    "loc": ["body", "area_sqft"],
                    "msg": "Input should be greater than 0",
                },
                {
                    "type": "missing",
                    "loc": ["query", "city"],
                    "msg": "Field required",
                },
            ]
        },
        status=422,
    )
    async with FloorFinderClient(make_settings(), transport=api.transport) as client:
        with pytest.raises(FloorFinderAPIError) as excinfo:
            await client.get_offer(5, area_sqft=0.0, waste_percent=10.0)

    error = excinfo.value
    assert error.status_code == 422
    assert error.code is None
    assert error.detail == (
        "area_sqft: Input should be greater than 0; city: Field required"
    )


async def test_non_json_error_body_uses_text_or_status_hint(
    api, make_settings: Callable[..., Settings]
) -> None:
    api.route_handler(
        "GET", "/meta", lambda request: httpx.Response(503, text="Service down")
    )
    async with FloorFinderClient(make_settings(), transport=api.transport) as client:
        with pytest.raises(FloorFinderAPIError) as excinfo:
            await client.get_meta()
    assert excinfo.value.status_code == 503
    assert excinfo.value.detail == "Service down"
    assert excinfo.value.code is None

    api.route_handler("GET", "/meta", lambda request: httpx.Response(500))
    async with FloorFinderClient(make_settings(), transport=api.transport) as client:
        with pytest.raises(FloorFinderAPIError) as excinfo:
            await client.get_meta()
    assert excinfo.value.status_code == 500
    assert excinfo.value.detail == "FloorFinder API internal server error"


async def test_non_json_success_body_is_an_invalid_response_error(
    api, make_settings: Callable[..., Settings]
) -> None:
    api.route_handler(
        "GET", "/meta", lambda request: httpx.Response(200, text="<html>ok</html>")
    )
    async with FloorFinderClient(make_settings(), transport=api.transport) as client:
        with pytest.raises(FloorFinderAPIError) as excinfo:
            await client.get_meta()

    error = excinfo.value
    assert error.kind == "invalid_response"
    assert error.status_code == 200
    assert "non-JSON body" in str(error)


async def test_connection_error_maps_to_safe_api_error(
    api, make_settings: Callable[..., Settings]
) -> None:
    api.route_handler(
        "GET",
        "/meta",
        _raise(lambda: httpx.ConnectError("connection refused")),
    )
    async with FloorFinderClient(
        make_settings(api_token=TOKEN), transport=api.transport
    ) as client:
        with pytest.raises(FloorFinderAPIError) as excinfo:
            await client.get_meta()

    error = excinfo.value
    assert error.kind == "connection"
    assert error.status_code is None
    message = str(error)
    assert "FloorFinder API connection failed" in message
    assert "GET /meta" in message
    assert "ConnectError" in message
    assert TOKEN not in message


async def test_timeout_maps_to_safe_api_error(
    api, make_settings: Callable[..., Settings]
) -> None:
    api.route_handler(
        "GET",
        "/meta",
        _raise(lambda: httpx.ReadTimeout("timed out")),
    )
    async with FloorFinderClient(
        make_settings(timeout_seconds=5.0), transport=api.transport
    ) as client:
        with pytest.raises(FloorFinderAPIError) as excinfo:
            await client.get_meta()

    error = excinfo.value
    assert error.kind == "timeout"
    message = str(error)
    assert "FloorFinder API timeout" in message
    assert "GET /meta" in message
    assert "5s" in message


async def test_empty_success_body_returns_empty_object(
    api, make_settings: Callable[..., Settings]
) -> None:
    api.route_handler("GET", "/meta", lambda request: httpx.Response(204))
    async with FloorFinderClient(make_settings(), transport=api.transport) as client:
        assert await client.get_meta() == {}


@pytest.mark.parametrize(
    ("call", "method", "path", "expected_body"),
    [
        (
            lambda client: client.create_reservation(
                offer_id=5, area_sqft=600.0, waste_percent=10.0
            ),
            "POST",
            "/api/reservations",
            {"offer_id": 5, "area_sqft": 600.0, "waste_percent": 10.0},
        ),
        (
            lambda client: client.cancel_reservation("FF-1001"),
            "POST",
            "/api/reservations/FF-1001/cancel",
            None,
        ),
        (
            lambda client: client.update_stock(9, 12),
            "PUT",
            "/api/retailer/lots/9/stock",
            {"on_hand_boxes": 12},
        ),
        (
            lambda client: client.mark_sold_out(9),
            "POST",
            "/api/retailer/lots/9/sold-out",
            None,
        ),
        (
            lambda client: client.confirm_sale("FF-1001", "ABCD2345"),
            "POST",
            "/api/retailer/reservations/FF-1001/confirm",
            {"pickup_code": "ABCD2345"},
        ),
        (
            lambda client: client.confirm_pickup("ABCD2345"),
            "POST",
            "/api/retailer/pickups/confirm",
            {"pickup_code": "ABCD2345"},
        ),
        (
            lambda client: client.reset_demo(),
            "POST",
            "/api/demo/reset",
            None,
        ),
    ],
)
async def test_write_endpoints_use_expected_method_path_body_and_token(
    api,
    make_settings: Callable[..., Settings],
    call: Callable[[FloorFinderClient], Any],
    method: str,
    path: str,
    expected_body: Any,
) -> None:
    api.route(method, path.removeprefix("/api"), {"ok": True})
    async with FloorFinderClient(
        make_settings(api_token=TOKEN), transport=api.transport
    ) as client:
        result = await call(client)

    assert result == {"ok": True}
    request = api.last_request
    assert request.method == method
    assert request.url.path == path
    assert request.headers["authorization"] == f"Bearer {TOKEN}"
    assert api.request_bodies[-1] == expected_body


@pytest.mark.parametrize(
    ("call", "path", "payload"),
    [
        (
            lambda client: client.get_reservation("FF-1001"),
            "/api/reservations/FF-1001",
            {"reference": "FF-1001"},
        ),
        (
            lambda client: client.get_retailer_locations(),
            "/api/retailer/locations",
            [
                {
                    "id": 1,
                    "store_name": "Downtown",
                    "city": "Toronto",
                    "address": "1 King St",
                    "phone": "555-0100",
                }
            ],
        ),
        (
            lambda client: client.get_retailer_inventory(3),
            "/api/retailer/locations/3/inventory",
            {"location": {}, "lots": [], "reservations": []},
        ),
        (
            lambda client: client.get_admin_overview(),
            "/api/admin/overview",
            {
                "metrics": {},
                "referrals": [],
                "commission_rate": 0.1,
                "currency": "CAD",
            },
        ),
    ],
)
async def test_authenticated_read_endpoints_use_expected_path_and_token(
    api,
    make_settings: Callable[..., Settings],
    call: Callable[[FloorFinderClient], Any],
    path: str,
    payload: Any,
) -> None:
    api.route("GET", path.removeprefix("/api"), payload)
    async with FloorFinderClient(
        make_settings(api_token=TOKEN), transport=api.transport
    ) as client:
        result = await call(client)

    assert result == payload
    request = api.last_request
    assert request.method == "GET"
    assert request.url.path == path
    assert request.headers["authorization"] == f"Bearer {TOKEN}"
