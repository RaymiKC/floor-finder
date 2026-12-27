"""FloorFinder MCP server.

Run the stdio MCP server with ``python -m floorfinder_mcp.server``. Read-only tools are
always available; write tools are only registered when ``FLOORFINDER_MCP_ALLOW_WRITES``
enables them. All role checks are enforced by the FloorFinder API itself.
"""

from __future__ import annotations

import argparse
import logging
import re
import sys
from collections.abc import AsyncIterator, Awaitable
from contextlib import asynccontextmanager
from typing import Annotated, Any, Literal

import httpx
from mcp.server.mcpserver import MCPServer
from mcp.server.mcpserver.exceptions import ToolError
from mcp.types import ToolAnnotations
from pydantic import Field

from . import __version__
from .client import FloorFinderAPIError, FloorFinderClient, MissingTokenError
from .config import ConfigError, Settings, load_settings

logger = logging.getLogger(__name__)

SERVER_NAME = "floorfinder"

_MAX_INT32 = 2_147_483_647
_MAX_AREA_SQFT = 100_000.0
_MAX_WASTE_PERCENT = 50.0
_MAX_BOXES = 100_000
_MAX_TEXT_LENGTH = 100

_REFERENCE_PATTERN = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$")
_PICKUP_CODE_PATTERN = re.compile(r"^[A-Z0-9]{6,16}$")

# Argument annotations: Field bounds become JSON Schema constraints and are validated
# by the MCP SDK before the tool body runs; the body re-checks them defensively.
OfferId = Annotated[
    int,
    Field(
        gt=0,
        le=_MAX_INT32,
        description="Positive offer id (lot id) returned by search_offers or get_retailer_inventory.",
    ),
]
LocationId = Annotated[
    int,
    Field(gt=0, le=_MAX_INT32, description="Positive store location id."),
]
LotId = Annotated[
    int,
    Field(gt=0, le=_MAX_INT32, description="Positive lot id returned by get_retailer_inventory."),
]
AreaSqft = Annotated[
    float,
    Field(
        gt=0,
        le=_MAX_AREA_SQFT,
        description="Project area in square feet; greater than 0 and at most 100000.",
    ),
]
WastePercent = Annotated[
    float,
    Field(
        ge=0,
        le=_MAX_WASTE_PERCENT,
        description="Waste allowance percentage; between 0 and 50.",
    ),
]
OnHandBoxes = Annotated[
    int,
    Field(
        ge=0,
        le=_MAX_BOXES,
        description="New on-hand box count; an integer between 0 and 100000.",
    ),
]
SortOption = Literal["price", "availability"]
CityName = Annotated[
    str,
    Field(min_length=1, max_length=_MAX_TEXT_LENGTH, description="City name, e.g. from get_meta."),
]
FlooringType = Annotated[
    str,
    Field(
        min_length=1,
        max_length=_MAX_TEXT_LENGTH,
        description="Flooring type, e.g. from get_meta.",
    ),
]
Reference = Annotated[
    str,
    Field(
        min_length=1,
        max_length=64,
        pattern=r"^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$",
        description="Reservation reference such as FF-1001.",
    ),
]
PickupCode = Annotated[
    str,
    Field(
        min_length=6,
        max_length=16,
        pattern=r"^[A-Za-z0-9]{6,16}$",
        description="Customer pickup code shown on the pickup pass, for example ABCD2345.",
    ),
]

_READ_ONLY = ToolAnnotations(
    read_only_hint=True,
    destructive_hint=False,
    idempotent_hint=True,
    open_world_hint=True,
)
_WRITE_CREATE = ToolAnnotations(
    read_only_hint=False,
    destructive_hint=False,
    idempotent_hint=False,
    open_world_hint=True,
)
_WRITE_MUTATE = ToolAnnotations(
    read_only_hint=False,
    destructive_hint=True,
    idempotent_hint=False,
    open_world_hint=True,
)
_WRITE_IDEMPOTENT = ToolAnnotations(
    read_only_hint=False,
    destructive_hint=True,
    idempotent_hint=True,
    open_world_hint=True,
)


def _missing_token_message(tool_name: str | None = None) -> str:
    target = f", so {tool_name} cannot run" if tool_name else ""
    return (
        f"Authentication required: FLOORFINDER_API_TOKEN is not set{target}. "
        "Public tools (get_meta, search_offers, get_offer) work without a token; "
        "set FLOORFINDER_API_TOKEN to a bearer token from POST /api/auth/login and restart "
        "the MCP server to use authenticated tools."
    )


def _require_token(settings: Settings, tool_name: str) -> None:
    if not settings.api_token:
        raise ToolError(_missing_token_message(tool_name))


async def _api_call(call: Awaitable[Any]) -> Any:
    """Await an API call and convert failures into clean, safe tool errors."""
    try:
        return await call
    except MissingTokenError:
        raise ToolError(_missing_token_message()) from None
    except FloorFinderAPIError as exc:
        raise ToolError(str(exc)) from None


def _clean_text(value: str, field_name: str) -> str:
    cleaned = value.strip()
    if not cleaned:
        raise ToolError(f"{field_name} must not be blank.")
    if len(cleaned) > _MAX_TEXT_LENGTH:
        raise ToolError(f"{field_name} must be at most {_MAX_TEXT_LENGTH} characters.")
    if any(ord(ch) < 0x20 or ord(ch) == 0x7F for ch in cleaned):
        raise ToolError(f"{field_name} must not contain control characters.")
    return cleaned


def _ensure_positive_int(value: int, field_name: str) -> int:
    if isinstance(value, bool) or not isinstance(value, int) or not 0 < value <= _MAX_INT32:
        raise ToolError(f"{field_name} must be an integer between 1 and {_MAX_INT32}.")
    return value


def _ensure_area(area_sqft: float) -> float:
    if (
        isinstance(area_sqft, bool)
        or not isinstance(area_sqft, (int, float))
        or not 0 < float(area_sqft) <= _MAX_AREA_SQFT
    ):
        raise ToolError(f"area_sqft must be greater than 0 and at most {_MAX_AREA_SQFT:g}.")
    return float(area_sqft)


def _ensure_waste(waste_percent: float) -> float:
    if (
        isinstance(waste_percent, bool)
        or not isinstance(waste_percent, (int, float))
        or not 0 <= float(waste_percent) <= _MAX_WASTE_PERCENT
    ):
        raise ToolError(f"waste_percent must be between 0 and {_MAX_WASTE_PERCENT:g}.")
    return float(waste_percent)


def _ensure_boxes(on_hand_boxes: int) -> int:
    if (
        isinstance(on_hand_boxes, bool)
        or not isinstance(on_hand_boxes, int)
        or not 0 <= on_hand_boxes <= _MAX_BOXES
    ):
        raise ToolError(f"on_hand_boxes must be an integer between 0 and {_MAX_BOXES}.")
    return on_hand_boxes


def _normalize_reference(value: str) -> str:
    reference = value.strip().upper()
    if not _REFERENCE_PATTERN.fullmatch(reference):
        raise ToolError(
            "reference must look like 'FF-1001': letters, digits, '-' or '_' only, "
            "starting with a letter or digit, at most 64 characters."
        )
    return reference


def _normalize_pickup_code(value: str) -> str:
    code = value.strip().upper()
    if not _PICKUP_CODE_PATTERN.fullmatch(code):
        raise ToolError(
            "pickup_code must be 6 to 16 letters or digits shown on the customer pickup pass."
        )
    return code


def _register_read_tools(
    server: MCPServer, api: FloorFinderClient, settings: Settings
) -> None:
    @server.tool(annotations=_READ_ONLY)
    async def get_meta() -> dict[str, Any]:
        """Get FloorFinder reference data: cities, flooring types, waste options, box coverage, deposit rate, currency and network counts."""
        return await _api_call(api.get_meta())

    @server.tool(annotations=_READ_ONLY)
    async def search_offers(
        city: CityName,
        flooring_type: FlooringType,
        area_sqft: AreaSqft = 500,
        waste_percent: WastePercent = 10,
        sort: SortOption = "price",
    ) -> dict[str, Any]:
        """Search offers for a city and flooring type; returns matching offers with quotes and result_count."""
        cleaned_city = _clean_text(city, "city")
        cleaned_flooring_type = _clean_text(flooring_type, "flooring_type")
        return await _api_call(
            api.search_offers(
                city=cleaned_city,
                flooring_type=cleaned_flooring_type,
                area_sqft=_ensure_area(area_sqft),
                waste_percent=_ensure_waste(waste_percent),
                sort=sort,
            )
        )

    @server.tool(annotations=_READ_ONLY)
    async def get_offer(
        offer_id: OfferId,
        area_sqft: AreaSqft = 500,
        waste_percent: WastePercent = 10,
    ) -> dict[str, Any]:
        """Get one offer's quote: required boxes, project total, deposit, balance and availability."""
        return await _api_call(
            api.get_offer(
                _ensure_positive_int(offer_id, "offer_id"),
                area_sqft=_ensure_area(area_sqft),
                waste_percent=_ensure_waste(waste_percent),
            )
        )

    @server.tool(annotations=_READ_ONLY)
    async def get_my_profile() -> dict[str, Any]:
        """Get the authenticated user's profile: id, email, full name, role and location."""
        _require_token(settings, "get_my_profile")
        return await _api_call(api.get_my_profile())

    @server.tool(annotations=_READ_ONLY)
    async def get_reservation(reference: Reference) -> dict[str, Any]:
        """Get a reservation by reference (customers: own; retailers: their store's; admins: any)."""
        _require_token(settings, "get_reservation")
        return await _api_call(api.get_reservation(_normalize_reference(reference)))

    @server.tool(annotations=_READ_ONLY)
    async def get_retailer_locations() -> dict[str, Any]:
        """List the retailer's store locations as {locations: [...]}; only their assigned location is returned."""
        _require_token(settings, "get_retailer_locations")
        locations = await _api_call(api.get_retailer_locations())
        if not isinstance(locations, list):
            raise ToolError("Unexpected response from the FloorFinder API: expected a list of locations.")
        return {"locations": locations}

    @server.tool(annotations=_READ_ONLY)
    async def get_retailer_inventory(location_id: LocationId) -> dict[str, Any]:
        """Get a store location's inventory: location, lots with stock and reservations."""
        _require_token(settings, "get_retailer_inventory")
        return await _api_call(
            api.get_retailer_inventory(_ensure_positive_int(location_id, "location_id"))
        )

    @server.tool(annotations=_READ_ONLY)
    async def get_admin_overview() -> dict[str, Any]:
        """Get the admin overview: metrics, referral commissions, commission rate and currency."""
        _require_token(settings, "get_admin_overview")
        return await _api_call(api.get_admin_overview())


def _register_write_tools(
    server: MCPServer, api: FloorFinderClient, settings: Settings
) -> None:
    @server.tool(annotations=_WRITE_CREATE)
    async def create_reservation(
        offer_id: OfferId, area_sqft: AreaSqft, waste_percent: WastePercent
    ) -> dict[str, Any]:
        """Create a customer reservation for an offer; returns the reservation with reference, QR SVG and totals."""
        _require_token(settings, "create_reservation")
        return await _api_call(
            api.create_reservation(
                offer_id=_ensure_positive_int(offer_id, "offer_id"),
                area_sqft=_ensure_area(area_sqft),
                waste_percent=_ensure_waste(waste_percent),
            )
        )

    @server.tool(annotations=_WRITE_MUTATE)
    async def cancel_reservation(reference: Reference) -> dict[str, Any]:
        """Cancel the authenticated customer's own active reservation."""
        _require_token(settings, "cancel_reservation")
        return await _api_call(api.cancel_reservation(_normalize_reference(reference)))

    @server.tool(annotations=_WRITE_IDEMPOTENT)
    async def update_stock(lot_id: LotId, on_hand_boxes: OnHandBoxes) -> dict[str, Any]:
        """Set a lot's on-hand box count (retailer of that location only); cannot go below boxes held by reservations."""
        _require_token(settings, "update_stock")
        return await _api_call(
            api.update_stock(
                _ensure_positive_int(lot_id, "lot_id"), _ensure_boxes(on_hand_boxes)
            )
        )

    @server.tool(annotations=_WRITE_IDEMPOTENT)
    async def mark_sold_out(lot_id: LotId) -> dict[str, Any]:
        """Mark a lot as sold out while keeping boxes held by active reservations."""
        _require_token(settings, "mark_sold_out")
        return await _api_call(api.mark_sold_out(_ensure_positive_int(lot_id, "lot_id")))

    @server.tool(annotations=_WRITE_MUTATE)
    async def confirm_sale(reference: Reference, pickup_code: PickupCode) -> dict[str, Any]:
        """Confirm a reserved sale for the retailer's location with the customer's pickup code; completes the reservation and deducts stock."""
        _require_token(settings, "confirm_sale")
        return await _api_call(
            api.confirm_sale(
                _normalize_reference(reference), _normalize_pickup_code(pickup_code)
            )
        )

    @server.tool(annotations=_WRITE_IDEMPOTENT)
    async def confirm_pickup(pickup_code: PickupCode) -> dict[str, Any]:
        """Confirm a pickup by customer pickup code for the retailer's location; completes the sale and deducts stock."""
        _require_token(settings, "confirm_pickup")
        return await _api_call(api.confirm_pickup(_normalize_pickup_code(pickup_code)))

    @server.tool(annotations=_WRITE_IDEMPOTENT)
    async def reset_demo() -> dict[str, Any]:
        """Reset FloorFinder demo data to its seeded state (admin only; destructive)."""
        _require_token(settings, "reset_demo")
        return await _api_call(api.reset_demo())


def create_server(
    settings: Settings | None = None,
    *,
    client: FloorFinderClient | None = None,
    transport: httpx.AsyncBaseTransport | None = None,
) -> MCPServer:
    """Create the FloorFinder MCP server.

    Read-only tools are always registered; write tools are registered only when
    ``settings.allow_writes`` is enabled. ``client`` or ``transport`` may be supplied for
    tests. When ``client`` is given the caller owns its lifecycle; otherwise the server
    closes the client it created when its lifespan ends.
    """
    resolved = settings or load_settings()
    owns_client = client is None
    api = client or FloorFinderClient(resolved, transport=transport)

    @asynccontextmanager
    async def lifespan(_: MCPServer) -> AsyncIterator[None]:
        try:
            yield
        finally:
            if owns_client:
                await api.aclose()

    write_state = (
        "Write tools are enabled for this server."
        if resolved.allow_writes
        else "This server is read-only; write tools are not registered."
    )
    server = MCPServer(
        name=SERVER_NAME,
        title="FloorFinder",
        description=(
            "FloorFinder flooring marketplace: offers, quotes, reservations, "
            "retailer inventory and admin reporting."
        ),
        instructions=(
            "Tools wrap the FloorFinder REST API. Start with get_meta() to learn the supported "
            "cities and flooring types, then use search_offers(...) and get_offer(...). "
            "Authenticated tools need FLOORFINDER_API_TOKEN; the API enforces role permissions. "
            f"{write_state}"
        ),
        version=__version__,
        lifespan=lifespan,
        log_level=None,
    )
    _register_read_tools(server, api, resolved)
    if resolved.allow_writes:
        _register_write_tools(server, api, resolved)
    return server


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="python -m floorfinder_mcp.server",
        description=(
            "Run the FloorFinder MCP server over stdio. Configure it with FLOORFINDER_API_URL, "
            "FLOORFINDER_API_TOKEN, FLOORFINDER_MCP_ALLOW_WRITES and optionally "
            "FLOORFINDER_MCP_TIMEOUT."
        ),
    )
    parser.add_argument(
        "--version", action="version", version=f"floorfinder-mcp {__version__}"
    )
    return parser


def main(argv: list[str] | None = None) -> int:
    """CLI entry point: parse arguments, load settings and serve MCP over stdio."""
    _build_parser().parse_args(argv)
    try:
        settings = load_settings()
    except ConfigError as exc:
        print(f"floorfinder-mcp: configuration error: {exc}", file=sys.stderr)
        return 2

    logging.basicConfig(
        level=logging.INFO,
        stream=sys.stderr,
        format="%(asctime)s %(levelname)s %(name)s: %(message)s",
    )
    logger.info("Starting FloorFinder MCP server over stdio: %s", settings.redacted())
    server = create_server(settings)
    try:
        server.run("stdio")
    except KeyboardInterrupt:  # pragma: no cover - interactive shutdown
        return 130
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
