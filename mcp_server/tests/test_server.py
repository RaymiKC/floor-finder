"""Protocol-level tests for the FloorFinder MCP tools (in-memory MCP client, no live API)."""

from __future__ import annotations

import json
from collections.abc import Callable
from typing import Any

import httpx
import pytest
from mcp import Client as MCPClient
from mcp.types import CallToolResult

from floorfinder_mcp.config import Settings, load_settings
from floorfinder_mcp.server import create_server

TOKEN = "secret-token-abc"

READ_TOOLS = {
    "get_meta",
    "search_offers",
    "get_offer",
    "get_my_profile",
    "get_reservation",
    "get_retailer_locations",
    "get_retailer_inventory",
    "get_admin_overview",
}
WRITE_TOOLS = {
    "create_reservation",
    "cancel_reservation",
    "update_stock",
    "mark_sold_out",
    "confirm_sale",
    "confirm_pickup",
    "reset_demo",
}

META_PAYLOAD = {
    "cities": ["Toronto", "Ottawa"],
    "flooring_types": ["Vinyl", "Laminate"],
    "waste_options": [0, 5, 10, 15],
    "box_coverage_sqft": 24,
    "deposit_rate": 0.2,
    "currency": "CAD",
    "location_count": 3,
    "store_count": 3,
}
LOCATION_PAYLOAD = {
    "id": 2,
    "store_name": "Downtown",
    "city": "Toronto",
    "address": "1 King St",
    "phone": "555-0100",
}


def _text(result: CallToolResult) -> str:
    return "\n".join(
        block.text for block in result.content if getattr(block, "text", None)
    )


@pytest.fixture
def client_factory(api):
    """Build an in-memory MCP client connected to a server backed by the recording API."""

    def _make(settings: Settings):
        return MCPClient(create_server(settings, transport=api.transport))

    return _make


async def test_read_only_tools_are_registered_by_default(api, client_factory, make_settings) -> None:
    async with client_factory(make_settings()) as client:
        tools = await client.list_tools()

    names = {tool.name for tool in tools.tools}
    assert names == READ_TOOLS
    assert WRITE_TOOLS.isdisjoint(names)
    for tool in tools.tools:
        assert tool.annotations is not None
        assert tool.annotations.read_only_hint is True
        assert tool.description


async def test_write_tools_are_omitted_when_flag_is_unset(api, client_factory) -> None:
    settings = load_settings({"FLOORFINDER_API_TOKEN": TOKEN})
    assert settings.allow_writes is False
    async with client_factory(settings) as client:
        tools = await client.list_tools()
        result = await client.call_tool("reset_demo", {})

    assert {tool.name for tool in tools.tools} == READ_TOOLS
    assert result.is_error is True
    assert "Unknown tool" in _text(result)
    assert api.requests == []


async def test_write_tools_are_registered_when_enabled(api, client_factory) -> None:
    settings = load_settings(
        {"FLOORFINDER_API_TOKEN": TOKEN, "FLOORFINDER_MCP_ALLOW_WRITES": "1"}
    )
    async with client_factory(settings) as client:
        tools = await client.list_tools()

    by_name = {tool.name: tool for tool in tools.tools}
    assert set(by_name) == READ_TOOLS | WRITE_TOOLS
    for name in READ_TOOLS:
        assert by_name[name].annotations.read_only_hint is True
    for name in WRITE_TOOLS:
        assert by_name[name].annotations.read_only_hint is False
    assert by_name["create_reservation"].annotations.destructive_hint is False
    for name in (
        "cancel_reservation",
        "update_stock",
        "mark_sold_out",
        "confirm_sale",
        "confirm_pickup",
        "reset_demo",
    ):
        assert by_name[name].annotations.destructive_hint is True
    assert by_name["update_stock"].annotations.idempotent_hint is True


async def test_public_tools_work_without_token(api, client_factory, make_settings) -> None:
    api.route("GET", "/meta", META_PAYLOAD)
    api.route(
        "GET",
        "/offers/search",
        {"criteria": {"city": "Toronto"}, "offers": [{"id": 5}], "result_count": 1},
    )
    api.route("GET", "/offers/5", {"id": 5, "project_total": 1000.0, "can_reserve": True})

    async with client_factory(make_settings()) as client:
        meta = await client.call_tool("get_meta", {})
        search = await client.call_tool(
            "search_offers", {"city": " Toronto ", "flooring_type": "Vinyl"}
        )
        offer = await client.call_tool(
            "get_offer", {"offer_id": 5, "area_sqft": 640, "waste_percent": 12.5}
        )

    assert meta.is_error is False
    assert meta.structured_content == META_PAYLOAD
    assert json.loads(_text(meta)) == META_PAYLOAD

    assert search.is_error is False
    assert search.structured_content == {
        "criteria": {"city": "Toronto"},
        "offers": [{"id": 5}],
        "result_count": 1,
    }
    assert offer.is_error is False
    assert offer.structured_content == {
        "id": 5,
        "project_total": 1000.0,
        "can_reserve": True,
    }

    assert all("authorization" not in request.headers for request in api.requests)
    search_request = api.calls("GET", "/offers/search")[0]
    assert dict(search_request.url.params) == {
        "city": "Toronto",
        "flooring_type": "Vinyl",
        "area_sqft": "500.0",
        "waste_percent": "10.0",
        "sort": "price",
    }
    offer_request = api.calls("GET", "/offers/5")[0]
    assert dict(offer_request.url.params) == {
        "area_sqft": "640.0",
        "waste_percent": "12.5",
    }


async def test_search_offers_passes_sort_option(api, client_factory, make_settings) -> None:
    api.route("GET", "/offers/search", {"criteria": {}, "offers": [], "result_count": 0})
    async with client_factory(make_settings()) as client:
        result = await client.call_tool(
            "search_offers",
            {
                "city": "Ottawa",
                "flooring_type": "Laminate",
                "area_sqft": 800,
                "waste_percent": 15,
                "sort": "availability",
            },
        )

    assert result.is_error is False
    params = dict(api.last_request.url.params)
    assert params["sort"] == "availability"
    assert params["area_sqft"] == "800.0"
    assert params["waste_percent"] == "15.0"


@pytest.mark.parametrize(
    ("tool", "arguments"),
    [
        ("get_my_profile", {}),
        ("get_reservation", {"reference": "FF-1001"}),
        ("get_retailer_locations", {}),
        ("get_retailer_inventory", {"location_id": 2}),
        ("get_admin_overview", {}),
    ],
)
async def test_authenticated_tools_report_missing_token_cleanly(
    api, client_factory, make_settings, tool: str, arguments: dict[str, Any]
) -> None:
    async with client_factory(make_settings()) as client:
        result = await client.call_tool(tool, arguments)

    assert result.is_error is True
    text = _text(result)
    assert "Authentication required" in text
    assert "FLOORFINDER_API_TOKEN" in text
    assert tool in text
    assert "Traceback" not in text
    assert api.requests == []


async def test_authenticated_tools_send_bearer_token_to_expected_endpoints(
    api, client_factory, make_settings
) -> None:
    api.route(
        "GET",
        "/auth/me",
        {
            "id": 1,
            "email": "retailer@example.ca",
            "full_name": "Test Retailer",
            "role": "retailer",
            "location": LOCATION_PAYLOAD,
        },
    )
    api.route("GET", "/reservations/FF-1001", {"reference": "FF-1001", "status": "reserved"})
    api.route("GET", "/retailer/locations", [LOCATION_PAYLOAD])
    api.route(
        "GET",
        "/retailer/locations/2/inventory",
        {"location": LOCATION_PAYLOAD, "lots": [], "reservations": []},
    )
    api.route(
        "GET",
        "/admin/overview",
        {"metrics": {"total_reservations": 1}, "referrals": [], "commission_rate": 0.1, "currency": "CAD"},
    )

    async with client_factory(make_settings(api_token=TOKEN)) as client:
        profile = await client.call_tool("get_my_profile", {})
        reservation = await client.call_tool("get_reservation", {"reference": "ff-1001"})
        locations = await client.call_tool("get_retailer_locations", {})
        inventory = await client.call_tool("get_retailer_inventory", {"location_id": 2})
        overview = await client.call_tool("get_admin_overview", {})

    for result in (profile, reservation, locations, inventory, overview):
        assert result.is_error is False, _text(result)
    assert profile.structured_content["role"] == "retailer"
    assert reservation.structured_content == {"reference": "FF-1001", "status": "reserved"}
    assert locations.structured_content == {"locations": [LOCATION_PAYLOAD]}
    assert inventory.structured_content["location"] == LOCATION_PAYLOAD
    assert overview.structured_content["commission_rate"] == 0.1

    assert [(request.method, request.url.path) for request in api.requests] == [
        ("GET", "/api/auth/me"),
        ("GET", "/api/reservations/FF-1001"),
        ("GET", "/api/retailer/locations"),
        ("GET", "/api/retailer/locations/2/inventory"),
        ("GET", "/api/admin/overview"),
    ]
    assert all(
        request.headers["authorization"] == f"Bearer {TOKEN}" for request in api.requests
    )


async def test_write_tools_call_expected_endpoints_when_enabled(
    api, client_factory, make_settings
) -> None:
    api.route("POST", "/reservations", {"reference": "FF-1002", "status": "reserved"}, status=201)
    api.route("POST", "/reservations/FF-1002/cancel", {"reference": "FF-1002", "status": "cancelled"})
    api.route("PUT", "/retailer/lots/9/stock", {"id": 9, "on_hand_boxes": 12})
    api.route("POST", "/retailer/lots/9/sold-out", {"id": 9, "on_hand_boxes": 3})
    api.route(
        "POST",
        "/retailer/reservations/FF-1002/confirm",
        {"reservation": {"reference": "FF-1002", "status": "completed"}, "lot": {"id": 9}},
    )
    api.route(
        "POST",
        "/retailer/pickups/confirm",
        {"reservation": {"reference": "FF-1002", "status": "completed"}, "lot": {"id": 9}},
    )
    api.route("POST", "/demo/reset", {"ok": True})

    settings = make_settings(api_token=TOKEN, allow_writes=True)
    async with client_factory(settings) as client:
        created = await client.call_tool(
            "create_reservation", {"offer_id": 5, "area_sqft": 500, "waste_percent": 10}
        )
        cancelled = await client.call_tool("cancel_reservation", {"reference": "ff-1002"})
        updated = await client.call_tool("update_stock", {"lot_id": 9, "on_hand_boxes": 12})
        sold_out = await client.call_tool("mark_sold_out", {"lot_id": 9})
        confirmed = await client.call_tool(
            "confirm_sale", {"reference": "FF-1002", "pickup_code": "ABCD2345"}
        )
        pickup = await client.call_tool("confirm_pickup", {"pickup_code": "abcd2345"})
        reset = await client.call_tool("reset_demo", {})

    for result in (created, cancelled, updated, sold_out, confirmed, pickup, reset):
        assert result.is_error is False, _text(result)
    assert created.structured_content == {"reference": "FF-1002", "status": "reserved"}
    assert reset.structured_content == {"ok": True}

    assert [(request.method, request.url.path) for request in api.requests] == [
        ("POST", "/api/reservations"),
        ("POST", "/api/reservations/FF-1002/cancel"),
        ("PUT", "/api/retailer/lots/9/stock"),
        ("POST", "/api/retailer/lots/9/sold-out"),
        ("POST", "/api/retailer/reservations/FF-1002/confirm"),
        ("POST", "/api/retailer/pickups/confirm"),
        ("POST", "/api/demo/reset"),
    ]
    assert api.request_bodies[0] == {
        "offer_id": 5,
        "area_sqft": 500.0,
        "waste_percent": 10.0,
    }
    assert api.request_bodies[1] is None
    assert api.request_bodies[2] == {"on_hand_boxes": 12}
    assert api.request_bodies[3] is None
    assert api.request_bodies[4] == {"pickup_code": "ABCD2345"}
    assert api.request_bodies[5] == {"pickup_code": "ABCD2345"}
    assert all(
        request.headers["authorization"] == f"Bearer {TOKEN}" for request in api.requests
    )


async def test_write_tools_require_token_before_any_request(
    api, client_factory, make_settings
) -> None:
    async with client_factory(make_settings(allow_writes=True)) as client:
        results = [
            await client.call_tool(
                "create_reservation", {"offer_id": 5, "area_sqft": 500, "waste_percent": 10}
            ),
            await client.call_tool("cancel_reservation", {"reference": "FF-1001"}),
            await client.call_tool("update_stock", {"lot_id": 9, "on_hand_boxes": 12}),
            await client.call_tool("mark_sold_out", {"lot_id": 9}),
            await client.call_tool(
                "confirm_sale", {"reference": "FF-1001", "pickup_code": "ABCD2345"}
            ),
            await client.call_tool("confirm_pickup", {"pickup_code": "ABCD2345"}),
            await client.call_tool("reset_demo", {}),
        ]

    for result in results:
        assert result.is_error is True
        assert "Authentication required" in _text(result)
    assert api.requests == []


async def test_api_error_maps_to_clean_tool_error(api, client_factory, make_settings) -> None:
    api.route(
        "GET",
        "/offers/999",
        {"detail": "That flooring lot could not be found.", "code": "offer_not_found"},
        status=404,
    )
    async with client_factory(make_settings()) as client:
        result = await client.call_tool("get_offer", {"offer_id": 999})

    assert result.is_error is True
    text = _text(result)
    assert "HTTP 404" in text
    assert "code=offer_not_found" in text
    assert "That flooring lot could not be found." in text
    assert "Traceback" not in text


async def test_write_conflict_maps_to_clean_tool_error(api, client_factory, make_settings) -> None:
    api.route(
        "PUT",
        "/retailer/lots/9/stock",
        {
            "detail": "3 boxes are held for active reservations and stay protected. Choose 3 or more.",
            "code": "held_stock_protected",
        },
        status=409,
    )
    settings = make_settings(api_token=TOKEN, allow_writes=True)
    async with client_factory(settings) as client:
        result = await client.call_tool("update_stock", {"lot_id": 9, "on_hand_boxes": 1})

    assert result.is_error is True
    text = _text(result)
    assert "HTTP 409" in text
    assert "code=held_stock_protected" in text
    assert "3 boxes are held" in text
    assert TOKEN not in text


async def test_api_error_redacts_token_echoed_by_api(api, client_factory, make_settings) -> None:
    api.route(
        "GET",
        "/auth/me",
        {"detail": f"Token {TOKEN} is expired", "code": "invalid_token"},
        status=401,
    )
    async with client_factory(make_settings(api_token=TOKEN)) as client:
        result = await client.call_tool("get_my_profile", {})

    assert result.is_error is True
    text = _text(result)
    assert TOKEN not in text
    assert "[redacted]" in text
    assert "HTTP 401" in text
    assert "FLOORFINDER_API_TOKEN" in text


async def test_unreachable_api_maps_to_clean_tool_error(
    api, client_factory, make_settings
) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("connection refused", request=request)

    api.route_handler("GET", "/meta", handler)
    async with client_factory(make_settings(api_token=TOKEN)) as client:
        result = await client.call_tool("get_meta", {})

    assert result.is_error is True
    text = _text(result)
    assert "connection failed" in text
    assert "GET /meta" in text
    assert TOKEN not in text
    assert "Traceback" not in text


@pytest.mark.parametrize(
    ("tool", "arguments", "expected"),
    [
        ("get_offer", {"offer_id": 0}, "greater than 0"),
        ("get_offer", {"offer_id": -3}, "greater than 0"),
        ("get_offer", {"offer_id": 5, "area_sqft": 0}, "greater than 0"),
        ("get_offer", {"offer_id": 5, "area_sqft": 100_001}, "less than or equal to 100000"),
        ("get_offer", {"offer_id": 5, "waste_percent": 51}, "less than or equal to 50"),
        ("get_offer", {"offer_id": 5, "waste_percent": -1}, "greater than or equal to 0"),
        (
            "search_offers",
            {"city": "Toronto", "flooring_type": "Vinyl", "sort": "cheapest"},
            "Input should be 'price' or 'availability'",
        ),
        ("search_offers", {"city": "", "flooring_type": "Vinyl"}, "at least 1 character"),
        ("get_reservation", {"reference": "../admin/overview"}, "should match pattern"),
        ("get_reservation", {"reference": "FF 1001"}, "should match pattern"),
        ("get_retailer_inventory", {"location_id": 0}, "greater than 0"),
        ("update_stock", {"lot_id": 9, "on_hand_boxes": -1}, "greater than or equal to 0"),
        ("update_stock", {"lot_id": 9, "on_hand_boxes": 100_001}, "less than or equal to 100000"),
    ],
)
async def test_argument_bounds_are_enforced(
    api,
    client_factory,
    make_settings,
    tool: str,
    arguments: dict[str, Any],
    expected: str,
) -> None:
    settings = make_settings(api_token=TOKEN, allow_writes=True)
    async with client_factory(settings) as client:
        result = await client.call_tool(tool, arguments)

    assert result.is_error is True
    assert expected in _text(result)
    assert api.requests == []


async def test_blank_text_arguments_are_rejected(
    api, client_factory, make_settings
) -> None:
    async with client_factory(make_settings()) as client:
        result = await client.call_tool(
            "search_offers", {"city": "   ", "flooring_type": "Vinyl"}
        )

    assert result.is_error is True
    assert "city must not be blank" in _text(result)
    assert api.requests == []


async def test_tool_schemas_expose_bounds(api, client_factory, make_settings) -> None:
    async with client_factory(make_settings(allow_writes=True)) as client:
        tools = await client.list_tools()

    by_name = {tool.name: tool for tool in tools.tools}
    offer_params = by_name["get_offer"].input_schema["properties"]
    assert offer_params["offer_id"]["exclusiveMinimum"] == 0
    assert offer_params["area_sqft"]["default"] == 500
    assert offer_params["area_sqft"]["maximum"] == 100_000
    assert offer_params["waste_percent"]["minimum"] == 0
    assert offer_params["waste_percent"]["maximum"] == 50
    reference_schema = by_name["get_reservation"].input_schema["properties"]["reference"]
    assert reference_schema["pattern"] == r"^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$"
    stock_schema = by_name["update_stock"].input_schema["properties"]["on_hand_boxes"]
    assert stock_schema["minimum"] == 0
    assert stock_schema["maximum"] == 100_000
