"""Live integration smoke test: MCP stdio server -> authenticated FloorFinder API.

Run from ``mcp_server`` with its virtualenv while the API is running:

    .venv\\Scripts\\python.exe scripts\\live_smoke.py

No credentials or tokens are written to the report.
"""

from __future__ import annotations

import asyncio
import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import httpx
from mcp import Client as MCPClient
from mcp.client.stdio import StdioServerParameters

MCP_SERVER_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(MCP_SERVER_DIR))

from floorfinder_mcp.config import normalize_api_base_url  # noqa: E402

ROOT_DIR = Path(__file__).resolve().parents[2]
ARTIFACT_DIR = ROOT_DIR / "ai_support_docs" / "09-artifacts" / "walkthrough"
API_ORIGIN = os.environ.get("FLOORFINDER_API_URL", "http://127.0.0.1:8000").rstrip("/")
API = normalize_api_base_url(API_ORIGIN)
DEMO_PASSWORD = os.environ.get("FLOORFINDER_DEMO_PASSWORD", "FloorFinder!Demo2026")

checks: list[dict[str, Any]] = []


def check(condition: bool, step: str, name: str, detail: str = "") -> None:
    checks.append({"step": step, "name": name, "passed": bool(condition), "detail": detail})
    if not condition:
        raise AssertionError(f"{step}: {name}{f' ({detail})' if detail else ''}")
    print(f"  ok - {name}")


def login(email: str, password: str) -> str:
    response = httpx.post(
        f"{API}/auth/login",
        data={"username": email, "password": password},
        timeout=10,
    )
    response.raise_for_status()
    return response.json()["access_token"]


def server_params(token: str | None, *, allow_writes: bool) -> StdioServerParameters:
    env = {
        "PYTHONPATH": str(MCP_SERVER_DIR),
        "FLOORFINDER_API_URL": API_ORIGIN,
        "FLOORFINDER_API_TOKEN": token or "",
        "FLOORFINDER_MCP_ALLOW_WRITES": "1" if allow_writes else "0",
        "FLOORFINDER_MCP_TIMEOUT": "10",
    }
    return StdioServerParameters(
        command=sys.executable,
        args=["-m", "floorfinder_mcp.server"],
        env=env,
        cwd=str(MCP_SERVER_DIR),
    )


def parse_result(result: Any) -> Any:
    text = "\n".join(
        block.text for block in result.content if getattr(block, "text", None)
    )
    try:
        return json.loads(text)
    except ValueError:
        return text


async def call(client: MCPClient, name: str, arguments: dict[str, Any] | None = None) -> Any:
    return parse_result(await client.call_tool(name, arguments or {}))


async def run() -> None:
    admin_token = login("admin@floorfinder.demo", DEMO_PASSWORD)
    customer_token = login("shopper@floorfinder.demo", DEMO_PASSWORD)
    retailer_token = login("retailer@floorfinder.demo", DEMO_PASSWORD)

    reset = httpx.post(
        f"{API}/demo/reset",
        headers={"Authorization": f"Bearer {admin_token}"},
        timeout=10,
    )
    reset.raise_for_status()

    print("\n[MCP guest - read-only]")
    async with MCPClient(server_params(None, allow_writes=False)) as client:
        tools = {tool.name for tool in (await client.list_tools()).tools}
        check(
            {"get_meta", "search_offers", "get_offer", "get_my_profile"} <= tools,
            "guest",
            "read tools are registered",
        )
        check(
            "create_reservation" not in tools and "reset_demo" not in tools,
            "guest",
            "write tools are hidden by default",
        )
        meta = await call(client, "get_meta")
        check(
            meta["cities"] == ["Mississauga", "Brampton"] and meta["box_coverage_sqft"] == 25,
            "guest",
            "get_meta returns demo metadata",
        )
        search = await call(
            client,
            "search_offers",
            {
                "city": "Mississauga",
                "flooring_type": "Engineered hardwood",
                "area_sqft": 500,
                "waste_percent": 10,
            },
        )
        natural = search["offers"][0]
        check(
            search["result_count"] == 3
            and natural["name"] == "Natural Oak"
            and natural["project_total"] == 2200.0
            and natural["deposit_amount"] == 110.0,
            "guest",
            "search_offers returns the three sample offers and $2,200 / $110 quote",
        )
        offer = await call(client, "get_offer", {"offer_id": natural["id"], "area_sqft": 500, "waste_percent": 10})
        check(offer["required_boxes"] == 22 and offer["balance_amount"] == 2090.0, "guest", "get_offer returns 22 boxes and $2,090 balance")
        denied = await client.call_tool("get_my_profile", {})
        check(
            denied.is_error and "authentication required" in parse_result(denied).lower(),
            "guest",
            "authenticated tool without token returns a safe error",
        )

    print("\n[MCP customer - reservation flow]")
    async with MCPClient(server_params(customer_token, allow_writes=True)) as client:
        tools = {tool.name for tool in (await client.list_tools()).tools}
        check(
            {"create_reservation", "cancel_reservation", "update_stock", "reset_demo"} <= tools,
            "customer",
            "write tools are registered when explicitly enabled",
        )
        profile = await call(client, "get_my_profile")
        check(profile["role"] == "customer" and profile["email"] == "shopper@floorfinder.demo", "customer", "get_my_profile returns the customer")
        reservation = await call(
            client,
            "create_reservation",
            {"offer_id": natural["id"], "area_sqft": 500, "waste_percent": 10},
        )
        pickup_code = reservation.get("pickup_code") or ""
        check(
            reservation["reference"] == "FF-10245"
            and reservation["status"] == "reserved"
            and reservation["quantity_boxes"] == 22
            and reservation["project_total"] == 2200.0
            and reservation["qr_code_svg"].startswith("data:image/svg+xml")
            and len(pickup_code) == 8,
            "customer",
            "create_reservation creates FF-10245 with QR pass and pickup code",
        )
        fetched = await call(client, "get_reservation", {"reference": "FF-10245"})
        check(fetched["reference"] == "FF-10245" and fetched["status"] == "reserved", "customer", "get_reservation returns the owned hold")
        rbac_probe = await client.call_tool("get_retailer_inventory", {"location_id": 1})
        check(rbac_probe.is_error, "customer", "customer token cannot use retailer inventory tool")

    print("\n[MCP retailer - inventory and confirmation]")
    async with MCPClient(server_params(retailer_token, allow_writes=True)) as client:
        locations = await call(client, "get_retailer_locations")
        check(
            locations["locations"][0]["store_name"] == "Westside Floors"
            and len(locations["locations"]) == 1,
            "retailer",
            "retailer only sees the assigned store",
        )
        location_id = locations["locations"][0]["id"]
        inventory = await call(client, "get_retailer_inventory", {"location_id": location_id})
        natural_lot = next(lot for lot in inventory["lots"] if lot["name"] == "Natural Oak")
        check(
            (natural_lot["on_hand_boxes"], natural_lot["held_boxes"], natural_lot["available_boxes"])
            == (30, 22, 8),
            "retailer",
            "inventory shows 30 on hand / 22 held / 8 available",
        )
        updated = await call(client, "update_stock", {"lot_id": natural_lot["id"], "on_hand_boxes": 30})
        check(updated["on_hand_boxes"] == 30 and updated["available_boxes"] == 8, "retailer", "update_stock keeps valid counts")
        coastal_lot = next(lot for lot in inventory["lots"] if lot["name"] == "Coastal Oak")
        sold_out = await call(client, "mark_sold_out", {"lot_id": coastal_lot["id"]})
        check(sold_out["on_hand_boxes"] == 0 and sold_out["available_boxes"] == 0, "retailer", "mark_sold_out zeroes an unheld lot")
        confirmed = await call(
            client, "confirm_sale", {"reference": "FF-10245", "pickup_code": pickup_code}
        )
        check(
            confirmed["reservation"]["status"] == "completed"
            and (confirmed["lot"]["on_hand_boxes"], confirmed["lot"]["held_boxes"], confirmed["lot"]["available_boxes"])
            == (8, 0, 8),
            "retailer",
            "confirm_sale completes FF-10245 and leaves 8 / 0 / 8",
        )

    print("\n[MCP admin - reporting and reset]")
    async with MCPClient(server_params(admin_token, allow_writes=True)) as client:
        overview = await call(client, "get_admin_overview")
        referral = overview["referrals"][0]
        check(
            overview["metrics"]["completed_sales_total"] == 2200.0
            and overview["metrics"]["commission_earned"] == 110.0
            and referral["reference"] == "FF-10245"
            and referral["status"] == "completed"
            and referral["commission_state"] == "earned",
            "admin",
            "get_admin_overview shows $2,200 sale and $110 commission earned once",
        )
        reset = await call(client, "reset_demo")
        check(reset == {"ok": True}, "admin", "reset_demo succeeds for admin")
        after_reset = await call(client, "search_offers", {"city": "Mississauga", "flooring_type": "Engineered hardwood", "area_sqft": 500, "waste_percent": 10})
        natural_after = next(offer for offer in after_reset["offers"] if offer["name"] == "Natural Oak")
        check(
            natural_after["on_hand_boxes"] == 30 and natural_after["available_boxes"] == 30,
            "admin",
            "reset restores Natural Oak to 30 available",
        )


def write_report(status: str, error: str | None, started_at: datetime) -> None:
    ARTIFACT_DIR.mkdir(parents=True, exist_ok=True)
    finished_at = datetime.now(timezone.utc)
    report = {
        "generatedAt": finished_at.isoformat(),
        "status": status,
        "error": error,
        "apiOrigin": API_ORIGIN,
        "durationSeconds": round((finished_at - started_at).total_seconds(), 2),
        "totals": {
            "checks": len(checks),
            "passed": sum(1 for c in checks if c["passed"]),
        },
        "checks": checks,
    }
    (ARTIFACT_DIR / "mcp-integration-report.json").write_text(
        json.dumps(report, indent=2) + "\n", encoding="utf-8"
    )
    lines = [
        "# FloorFinder MCP live integration report",
        "",
        f"- **Generated:** {report['generatedAt']}",
        f"- **Status:** {'PASSED' if status == 'passed' else 'FAILED'}",
        f"- **API:** {API_ORIGIN}",
        f"- **Checks:** {report['totals']['passed']}/{report['totals']['checks']} passed",
        "- **Transport:** MCP stdio server (`python -m floorfinder_mcp.server`) calling the live REST API",
        "- **Note:** tokens are supplied through environment variables and are not recorded here.",
        "",
    ]
    if error:
        lines.extend(["## Failure", "", "```text", error, "```", ""])
    lines.extend(
        [
            "## Checks",
            "",
            "| # | Step | Check | Result |",
            "| --- | --- | --- | --- |",
            *[
                f"| {i + 1} | {c['step']} | {c['name'].replace('|', '/')} | {'PASS' if c['passed'] else 'FAIL'} |"
                for i, c in enumerate(checks)
            ],
            "",
        ]
    )
    (ARTIFACT_DIR / "mcp-integration-report.md").write_text("\n".join(lines), encoding="utf-8")


def main() -> int:
    started_at = datetime.now(timezone.utc)
    status = "passed"
    error = None
    try:
        asyncio.run(run())
    except Exception as exc:  # noqa: BLE001
        status = "failed"
        error = f"{type(exc).__name__}: {exc}"
        print(f"\nMCP LIVE SMOKE FAILED: {error}", file=sys.stderr)
        try:
            admin_token = login("admin@floorfinder.demo", DEMO_PASSWORD)
            httpx.post(
                f"{API}/demo/reset",
                headers={"Authorization": f"Bearer {admin_token}"},
                timeout=10,
            )
        except Exception:  # noqa: BLE001
            pass
    write_report(status, error, started_at)
    print(
        f"\nChecks: {sum(1 for c in checks if c['passed'])}/{len(checks)} passed. "
        f"Report: {ARTIFACT_DIR / 'mcp-integration-report.md'}"
    )
    return 0 if status == "passed" else 1


if __name__ == "__main__":
    raise SystemExit(main())
