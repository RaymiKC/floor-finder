# MCP server

Design and implementation record for the FloorFinder MCP adapter. Status: `verified` on 2026-12-26. Source lives under `mcp_server/floorfinder_mcp/` (`config.py`, `client.py`, `server.py`) with tests under `mcp_server/tests/` (`test_client.py`, `test_config.py`, `test_server.py`, `test_stdio.py`) and dependencies `mcp==2.4.1` and `httpx==0.29.0`. Verified by 135 passing MCP tests and 19/19 live MCP-to-API checks; see [mcp-integration-report.md](../09-artifacts/walkthrough/mcp-integration-report.md). Decision record: [ADR-0003](decisions/ADR-0003-mcp-over-rest.md). Implementation skill: [mcp-integration.md](../03-skills/mcp-integration.md).

## Architecture

```text
MCP client (agent or IDE)
    |  tool call
    v
FloorFinder MCP server
    |  HTTPS/HTTP + Authorization: Bearer <user token>
    v
FloorFinder REST API (/api)  ->  role, store, and ownership checks  ->  PostgreSQL
```

- The MCP server is a thin protocol adapter. It translates MCP tool calls into REST calls and shapes responses for the model.
- It never connects to PostgreSQL, never imports backend services, and never holds a bypass credential.
- Authorization is identical to a normal API client: the bearer token identifies a real user, and the API enforces role, store scope, and ownership.
- No server-side business logic is duplicated. Quote math, stock protection, and commission rules stay in the API.

## Configuration (names only)

| Variable | Purpose | Status |
| --- | --- | --- |
| `FLOORFINDER_API_URL` | API base URL, default `http://127.0.0.1:8000`; accepts an origin or `/api` base and normalizes the `/api` prefix | verified |
| `FLOORFINDER_API_TOKEN` | Bearer token for API calls, supplied at runtime; never logged and redacted from output | verified |
| `FLOORFINDER_MCP_ALLOW_WRITES` | `1` (or other truthy value) enables write tools. Default `0` is read-only | verified |
| `FLOORFINDER_MCP_TIMEOUT` | Request timeout in seconds, range 1 to 120, default 10 | verified |

The server runs over stdio with `python -m floorfinder_mcp.server`. Never store token values in files, examples, logs, or artifacts. `.vscode/mcp.json` uses `${workspaceFolder}/mcp_server/.venv/Scripts/python.exe`, sets writes to `"0"`, and supplies the token through a password prompt input.

## Tool map (verified)

Read tools are registered always. Write tools are registered only when `FLOORFINDER_MCP_ALLOW_WRITES` is enabled. Public tools never send an Authorization header. Authenticated tools fail before any network call when no token is configured.

| Tool | REST call | Role needed | Class | Notes |
| --- | --- | --- | --- | --- |
| `get_meta` | `GET /api/meta` | Public | read | Cities, types, waste options, rates |
| `search_offers` | `GET /api/offers/search` | Public | read | City, type, area, waste, sort |
| `get_offer` | `GET /api/offers/{offer_id}` | Public | read | Quote for area and waste |
| `get_my_profile` | `GET /api/auth/me` | Any signed-in | read | Profile, role, store |
| `get_reservation` | `GET /api/reservations/{reference}` | Owner, store retailer, admin | read | Pickup pass, reference percent-encoded in path |
| `get_retailer_locations` | `GET /api/retailer/locations` | Retailer | read | Own store only |
| `get_retailer_inventory` | `GET /api/retailer/locations/{location_id}/inventory` | Retailer | read | Own store only |
| `get_admin_overview` | `GET /api/admin/overview` | Admin | read | Metrics and referrals |
| `create_reservation` | `POST /api/reservations` | Customer | write | Caller becomes owner |
| `cancel_reservation` | `POST /api/reservations/{reference}/cancel` | Owning customer | write | Releases hold |
| `update_stock` | `PUT /api/retailer/lots/{lot_id}/stock` | Retailer | write | Own store only |
| `mark_sold_out` | `POST /api/retailer/lots/{lot_id}/sold-out` | Retailer | write | Own store only |
| `confirm_sale` | `POST /api/retailer/reservations/{reference}/confirm` | Retailer | write | Own store only, idempotent |
| `reset_demo` | `POST /api/demo/reset` | Admin | write | Destructive; only registered with writes enabled |

Login and registration are not MCP tools in this snapshot. Clients obtain a token from `/api/auth/login` outside MCP. Client errors map to structured API errors, and any token echoed back by the API is redacted.

## Tool design rules

- Input schemas mirror API query and body contracts with validation and clear descriptions.
- Outputs return the API response, trimmed of fields that are not useful to the model. Never return authorization headers or internal traces.
- Errors include status and safe API detail. Map 401 to "token invalid or expired", 403 to "not allowed for this role or store", 409 to the business conflict message.
- Read-only tools are safe to retry. Write tools document idempotency: confirm sale and cancel are idempotent; stock update is not.
- Respect API rate limits. Back off on 429 using `Retry-After`.
- Log tool name, endpoint, status, and duration. Never log tokens, passwords, or full authorization headers.

## Implementation checklist

- [x] Tool list and names recorded in this file.
- [x] Bearer token read from environment at runtime, never hardcoded.
- [x] No database driver or credential in the MCP server package (REST client only).
- [x] Tests pass: 135 passed (`test_client.py`, `test_config.py`, `test_server.py`, `test_stdio.py`).
- [x] Tool calls verified against the running API for guest, customer, retailer, and admin (19/19 live checks).
- [x] Safe error mapping and token redaction confirmed by unit tests and live smoke; `live_smoke.py` uses normalized `/api` base and looks up Coastal Oak instead of a hard-coded lot id.
- [x] Local run instructions use variable names only; `mcp_server/README.md` uses a form-encoded login example.
- [x] Recorded call evidence filed under `09-artifacts/walkthrough/` (`mcp-integration-report.md` and `.json`).
- [x] Security review completed; findings addressed or carried as accepted risks in [known-issues.md](../07-memory/known-issues.md).

## Evidence and links

- API contract: [api-contract.md](api-contract.md).
- Auth model: [authentication-authorization.md](authentication-authorization.md).
- Security rules: [security-policy.md](../00-governance/security-policy.md).
- Live report: [mcp-integration-report.md](../09-artifacts/walkthrough/mcp-integration-report.md).
- Workspace: `mcp_server/` (`floorfinder_mcp/`, `tests/`, `scripts/live_smoke.py`). API surface: `backend/app/routers/`.
