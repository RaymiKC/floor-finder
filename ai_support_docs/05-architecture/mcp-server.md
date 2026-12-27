# MCP server

Design and implementation record for the FloorFinder MCP adapter. Status: `verified` on 2026-12-27 UTC for the MCP test suite and production live smoke. Source lives under `mcp_server/floorfinder_mcp/` (`config.py`, `client.py`, `server.py`) with tests under `mcp_server/tests/` (`test_client.py`, `test_config.py`, `test_server.py`, `test_stdio.py`) and dependencies `mcp==2.4.1` and `httpx==0.29.0`. Verified by 136 passing MCP tests and production live smoke PASSED 19/19 against the running API, including pickup-code tools, recorded in [mcp-integration-report.md](../09-artifacts/walkthrough/mcp-integration-report.md) (refreshed 2026-12-27T01:33:55Z). Security review v2 final verdict is PASS and verified the pickup-code tools and API authorization paths; code review v2 is accepted with follow-ups and no blockers after the README count nit (six vs seven write tools) was fixed. Decision records: [ADR-0003](decisions/ADR-0003-mcp-over-rest.md), extended by [ADR-0006](decisions/ADR-0006-production-hardening.md) for the pickup-code tools. Implementation skill: [mcp-integration.md](../03-skills/mcp-integration.md).

## Architecture

```text
MCP client (agent or IDE)
    |  tool call
    v
FloorFinder MCP server
    |  HTTPS/HTTP + Authorization: Bearer <access token>
    v
FloorFinder REST API (/api)  ->  role, store, ownership, payment, and pickup-code checks  ->  PostgreSQL
```

- The MCP server is a thin protocol adapter. It translates MCP tool calls into REST calls and shapes responses for the model.
- It never connects to PostgreSQL, never imports backend services, and never holds a bypass credential.
- Authorization is identical to a normal API client: the bearer token identifies a real user, and the API enforces role, store scope, ownership, and pickup-code rules.
- No server-side business logic is duplicated. Quote math, stock protection, pickup confirmation, and commission rules stay in the API.

## Configuration (names only)

| Variable | Purpose | Status |
| --- | --- | --- |
| `FLOORFINDER_API_URL` | API base URL, default `http://127.0.0.1:8000`; accepts an origin or `/api` base and normalizes the `/api` prefix | verified |
| `FLOORFINDER_API_TOKEN` | Bearer access token for API calls, supplied at runtime; never logged and redacted from output. Tokens default to 15 minutes, so clients log in again when expired | verified |
| `FLOORFINDER_MCP_ALLOW_WRITES` | `1` (or other truthy value) enables write tools. Default `0` is read-only | verified |
| `FLOORFINDER_MCP_TIMEOUT` | Request timeout in seconds, range 1 to 120, default 10 | verified |

The server runs over stdio with `python -m floorfinder_mcp.server`. Never store token values in files, examples, logs, or artifacts. `.vscode/mcp.json` uses `${workspaceFolder}/mcp_server/.venv/Scripts/python.exe`, sets writes to `"0"`, and supplies the token through a password prompt input.

## Tool map (verified)

Read tools are registered always. Write tools are registered only when `FLOORFINDER_MCP_ALLOW_WRITES` is enabled; the seven write tools are omitted from `tools/list` when writes are disabled. Public tools never send an Authorization header. Authenticated tools fail before any network call when no token is configured.

| Tool | REST call | Role needed | Class | Notes |
| --- | --- | --- | --- | --- |
| `get_meta` | `GET /api/meta` | Public | read | Cities, types, waste options, rates, stores |
| `search_offers` | `GET /api/offers/search` | Public | read | City, type, area, waste, sort |
| `get_offer` | `GET /api/offers/{offer_id}` | Public | read | Quote for area and waste |
| `get_my_profile` | `GET /api/auth/me` | Any signed-in | read | Profile, role, store, phone |
| `get_reservation` | `GET /api/reservations/{reference}` | Owner, store retailer, admin | read | Pickup pass, reference percent-encoded in path; retailer view omits pickup code and QR |
| `get_retailer_locations` | `GET /api/retailer/locations` | Retailer | read | Own store only |
| `get_retailer_inventory` | `GET /api/retailer/locations/{location_id}/inventory` | Retailer | read | Own store only; pickup codes redacted |
| `get_admin_overview` | `GET /api/admin/overview` | Admin | read | Metrics and referrals |
| `create_reservation` | `POST /api/reservations` | Customer | write | Caller becomes owner; manual mode returns pickup code, Stripe mode returns `checkout_url` |
| `cancel_reservation` | `POST /api/reservations/{reference}/cancel` | Owning customer | write | Releases hold; paid Stripe holds trigger refund |
| `update_stock` | `PUT /api/retailer/lots/{lot_id}/stock` | Retailer | write | Own store only; cannot drop below held |
| `mark_sold_out` | `POST /api/retailer/lots/{lot_id}/sold-out` | Retailer | write | Own store only |
| `confirm_sale` | `POST /api/retailer/reservations/{reference}/confirm` | Retailer | write | Body `{pickup_code}`; own store only; idempotent on completed |
| `confirm_pickup` | `POST /api/retailer/pickups/confirm` | Retailer | write | Body `{pickup_code}`; store-scoped lookup; idempotent on completed |
| `reset_demo` | `POST /api/demo/reset` | Admin | write | Destructive; only registered with writes enabled and only exists when `SEED_DEMO_DATA=true` |

Login and registration are not MCP tools in this snapshot. Clients obtain a token from `/api/auth/login` outside MCP. Confirmation tools accept a customer pickup code, which the API matches case-insensitively after uppercase normalization. Pickup codes are sent only in the request body to the confirm endpoints and are never logged by the MCP server. Client errors map to structured API errors, and any token echoed back by the API is redacted.

## Tool design rules

- Input schemas mirror API query and body contracts with validation and clear descriptions.
- Outputs return the API response, trimmed of fields that are not useful to the model. Never return authorization headers or internal traces.
- Errors include status and safe API detail. Map 401 to "token invalid or expired", 403 to "not allowed for this role or store", 409 to the business conflict message, and 404 to not found or hidden from the caller.
- Read-only tools are safe to retry. Write tools document idempotency: confirm sale, confirm pickup, and cancel are idempotent on repeat; stock update is not.
- Respect API rate limits. Back off on 429 using `Retry-After`.
- Log tool name, endpoint, status, and duration. Never log tokens, passwords, pickup codes, or full authorization headers.

## Argument validation

| Argument | Rule |
| --- | --- |
| `offer_id`, `location_id`, `lot_id` | integer, `1 .. 2147483647` |
| `area_sqft` | `0 < area_sqft <= 100000` |
| `waste_percent` | `0 <= waste_percent <= 50` |
| `on_hand_boxes` | integer, `0 .. 100000` |
| `sort` | `"price"` or `"availability"` |
| `city`, `flooring_type` | non-blank, at most 100 characters, no control characters |
| `reference` | `^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$`, normalized to upper case, e.g. `FF-1001` |
| `pickup_code` | `^[A-Za-z0-9]{6,16}$`, normalized to upper case, e.g. `ABCD2345` |

## Implementation checklist

- [x] Tool list and names recorded in this file.
- [x] Bearer token read from environment at runtime, never hardcoded.
- [x] No database driver or credential in the MCP server package (REST client only).
- [x] Tests pass: 136 passed (`test_client.py`, `test_config.py`, `test_server.py`, `test_stdio.py`).
- [x] Pickup-code tools (`confirm_sale`, `confirm_pickup`) implemented and covered by unit/stdio tests; security review v2 verified them.
- [x] Production live tool calls PASSED 19/19 against the running API for guest, customer, retailer, and admin, including pickup codes (`confirm_sale` and `confirm_pickup`).
- [x] Safe error mapping and token redaction confirmed by unit tests and the production live smoke; `live_smoke.py` uses a normalized `/api` base and looks up Coastal Oak instead of a hard-coded lot id.
- [x] Local run instructions use variable names only; `mcp_server/README.md` uses a form-encoded login example.
- [x] Recorded call evidence filed under `09-artifacts/walkthrough/` (`mcp-integration-report.md` and `.json`), refreshed 2026-12-27T01:33:55Z with PASSED 19/19.
- [x] Security review completed for the adapter; production security review v2 verified MCP pickup-code tools and authorization. Remaining accepted limitations are tracked in [known-issues.md](../07-memory/known-issues.md).
- [x] Platform settings endpoints (`GET/PATCH /api/admin/platform-settings`) are not exposed as MCP tools; provider secrets and audit access remain admin UI/API only ([ADR-0007](decisions/ADR-0007-platform-settings.md)).

## Evidence and links

- API contract: [api-contract.md](api-contract.md).
- Auth model: [authentication-authorization.md](authentication-authorization.md).
- Security rules: [security-policy.md](../00-governance/security-policy.md).
- Live report: [mcp-integration-report.md](../09-artifacts/walkthrough/mcp-integration-report.md).
- Workspace: `mcp_server/` (`floorfinder_mcp/`, `tests/`, `scripts/live_smoke.py`). API surface: `backend/app/routers/`.
