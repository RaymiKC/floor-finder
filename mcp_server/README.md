# FloorFinder MCP server

A Model Context Protocol (MCP) server that wraps the FloorFinder REST API for AI clients
(VS Code Copilot Chat / Agent mode, Claude Desktop, or any MCP-capable host).

- Built on the official Python MCP SDK (`mcp`, FastMCP lineage) and `httpx` (async).
- Speaks MCP over **stdio**; it never listens on a network port.
- **Read-only by default**: write tools are not even registered unless explicitly enabled.
- The FloorFinder API remains the single source of truth for authentication and role-based
  access control (RBAC). The MCP server never bypasses it and never decides permissions itself.

> **SDK note:** `mcp` 2.x renamed the `FastMCP` class to `MCPServer`
> (`from mcp.server.mcpserver import MCPServer`). The `mcp<2` name `mcp.server.fastmcp`
> now raises `ModuleNotFoundError` and points at the migration guide. This server pins
> `mcp==2.4.1` and uses `MCPServer`.

## Layout

```
mcp_server/
  floorfinder_mcp/
    __init__.py        # package version
    config.py          # environment variables, URL normalization and validation
    client.py          # async httpx client, bearer-token handling, error mapping
    server.py          # MCPServer tool registration and CLI entry point
  tests/
    conftest.py        # RecordingAPI (httpx.MockTransport) + settings factory
    test_config.py     # URL normalization/validation, token, booleans, timeout
    test_client.py     # header injection, endpoints, error status mapping, redaction
    test_server.py     # tool registration, auth, validation, annotations (MCP protocol)
    test_stdio.py      # real stdio subprocess smoke test + CLI
  requirements.txt
  requirements-dev.txt
  README.md
```

## Requirements

- Python 3.12
- A running FloorFinder backend (default `http://127.0.0.1:8000`)

## Setup

Create the server's virtual environment (do not install into `backend/.venv`) and install
the pinned dependencies:

```powershell
# from the repository root
& "C:\Users\carri\AppData\Local\Programs\Python\Python312\python.exe" -m venv mcp_server\.venv
& "mcp_server\.venv\Scripts\python.exe" -m pip install -r mcp_server\requirements-dev.txt
```

`requirements-dev.txt` installs `requirements.txt` plus `pytest` and `pytest-asyncio`.
For running the server only, `pip install -r mcp_server\requirements.txt` is enough.

## Running the server

The server is a **stdio** MCP server. It writes MCP messages to stdout, so nothing else
may print to stdout; logs go to stderr.

```powershell
# Option 1: run from the mcp_server directory
cd mcp_server
.\.venv\Scripts\python.exe -m floorfinder_mcp.server

# Option 2: from anywhere with PYTHONPATH pointing at mcp_server
$env:PYTHONPATH = "C:\My_PC\DEV\DANIELA-FloorFinder\mcp_server"
& "C:\My_PC\DEV\DANIELA-FloorFinder\mcp_server\.venv\Scripts\python.exe" -m floorfinder_mcp.server
```

CLI flags: `--help` (usage and environment variables), `--version`. Invalid environment
configuration exits with status `2` and a one-line message on stderr (no traceback).

## Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `FLOORFINDER_API_URL` | `http://127.0.0.1:8000` | Base URL of the FloorFinder API. With or without `/api` and with or without a trailing slash. |
| `FLOORFINDER_API_TOKEN` | *(unset)* | Bearer token for authenticated tools. Optional: public tools work without it. |
| `FLOORFINDER_MCP_ALLOW_WRITES` | `0` | Read-only unless set to a truthy value (`1`, `true`, `yes`, `on`). `0`/`false`/`no`/`off` keep writes disabled. |
| `FLOORFINDER_MCP_TIMEOUT` | `10` | Optional per-request timeout in seconds (1–120). |

### URL normalization and validation

`FLOORFINDER_API_URL` is validated at startup and normalized so every request hits
`/api/...`:

| Input | Normalized base |
| --- | --- |
| `http://127.0.0.1:8000` | `http://127.0.0.1:8000/api` |
| `http://127.0.0.1:8000/` | `http://127.0.0.1:8000/api` |
| `http://127.0.0.1:8000/api` | `http://127.0.0.1:8000/api` |
| `http://127.0.0.1:8000/api/` | `http://127.0.0.1:8000/api` |
| `https://example.com:443` | `https://example.com/api` |
| `https://example.com/backend/api/` | `https://example.com/backend/api` |

Rejected (startup error):

- anything that is not `http://` or `https://`
- URLs with embedded credentials (`user:pass@host`) — use `FLOORFINDER_API_TOKEN` instead
- query strings, fragments, whitespace, control characters or invalid ports
- paths that neither are empty nor end in `/api`

`FLOORFINDER_API_TOKEN` is trimmed of surrounding whitespace. Tokens containing embedded
whitespace or control characters (for example a pasted `\r\n` + header) are rejected, and
tokens longer than 8192 characters are refused. The token is never logged: startup logs
and `Settings.redacted()` only report `set`/`unset`.

## Getting a bearer token

The backend issues tokens from its login endpoint (the endpoint is part of the REST API;
see the backend docs for seeded accounts):

```bash
curl -s -X POST "http://127.0.0.1:8000/api/auth/login" \
  -H "Content-Type: application/x-www-form-urlencoded" \
  --data-urlencode "username=<account-email>" \
  --data-urlencode "password=<account-password>"
```

Copy the bearer token from the JSON response (for example the `access_token` field).
Never commit real credentials or tokens to the repository, `.env` files or
`.vscode/mcp.json`. Prefer supplying the token through the VS Code prompt input or a
session-scoped environment variable:

```powershell
# current PowerShell session only
$env:FLOORFINDER_API_TOKEN = "<paste-token-here>"
```

Tokens expire and roles (customer, retailer, admin) determine which authenticated tools
succeed. A token for a customer cannot use retailer tools and vice versa; the API returns
`403` and the MCP tool reports it as a clean error.

## Tools

### Read-only tools (always registered)

| Tool | Auth | API endpoint |
| --- | --- | --- |
| `get_meta()` | public | `GET /api/meta` |
| `search_offers(city, flooring_type, area_sqft=500, waste_percent=10, sort="price")` | public | `GET /api/offers/search` |
| `get_offer(offer_id, area_sqft=500, waste_percent=10)` | public | `GET /api/offers/{offer_id}` |
| `get_my_profile()` | bearer token | `GET /api/auth/me` |
| `get_reservation(reference)` | bearer token | `GET /api/reservations/{reference}` |
| `get_retailer_locations()` | retailer token | `GET /api/retailer/locations` (returns `{"locations": [...]}`) |
| `get_retailer_inventory(location_id)` | retailer token | `GET /api/retailer/locations/{location_id}/inventory` |
| `get_admin_overview()` | admin token | `GET /api/admin/overview` |

### Write tools (registered only when `FLOORFINDER_MCP_ALLOW_WRITES` is truthy)

| Tool | Role | API endpoint |
| --- | --- | --- |
| `create_reservation(offer_id, area_sqft, waste_percent)` | customer | `POST /api/reservations` |
| `cancel_reservation(reference)` | customer (owner) | `POST /api/reservations/{reference}/cancel` |
| `update_stock(lot_id, on_hand_boxes)` | retailer | `PUT /api/retailer/lots/{lot_id}/stock` |
| `mark_sold_out(lot_id)` | retailer | `POST /api/retailer/lots/{lot_id}/sold-out` |
| `confirm_sale(reference, pickup_code)` | retailer | `POST /api/retailer/reservations/{reference}/confirm` |
| `confirm_pickup(pickup_code)` | retailer | `POST /api/retailer/pickups/confirm` |
| `reset_demo()` | admin | `POST /api/demo/reset` |

When writes are disabled (the default) the seven write tools are **omitted** from
`tools/list`; calling them is reported as an unknown tool. Platform administrator settings
(`GET/PATCH /api/admin/platform-settings`) are intentionally not exposed as MCP tools; use
the admin UI or API with a platform-admin token.

### Argument validation

Bounds mirror the API contract and are enforced twice (JSON Schema constraints + checks in
the tool body); invalid arguments never reach the API:

| Argument | Rule |
| --- | --- |
| `offer_id`, `location_id`, `lot_id` | integer, `1 .. 2147483647` |
| `area_sqft` | `0 < area_sqft <= 100000` |
| `waste_percent` | `0 <= waste_percent <= 50` |
| `on_hand_boxes` | integer, `0 .. 100000` |
| `sort` | `"price"` or `"availability"` |
| `city`, `flooring_type` | non-blank, at most 100 characters, no control characters |
| `reference` | `^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$` (normalized to upper case, e.g. `FF-1001`) |
| `pickup_code` | `^[A-Za-z0-9]{6,16}$` (normalized to upper case, e.g. `ABCD2345`) |

## Error handling

Tool failures are returned as MCP tool results with `isError: true` and a concise message;
no stack traces and no secrets reach the client:

- **Missing token** (authenticated tool, `FLOORFINDER_API_TOKEN` unset):
  `Authentication required: FLOORFINDER_API_TOKEN is not set, so <tool> cannot run...`
  No HTTP request is made.
- **API error** (`401/403/404/409/422/429/5xx` with JSON `{"detail", "code"}`):
  `FloorFinder API error (HTTP 404, code=offer_not_found): That flooring lot could not be found.`
  `401`/`403` add a hint to check `FLOORFINDER_API_TOKEN` and the account role.
  FastAPI-style `422` detail lists are flattened (`area_sqft: Input should be greater than 0`).
- **Timeout**: `FloorFinder API timeout: GET /meta did not complete in time. Timed out after 10s.`
- **Connection failure**: `FloorFinder API connection failed: GET /meta could not reach the API. ConnectError.`
- **Non-JSON 2xx**: `FloorFinder API returned an invalid response: ...`

If the API echoes the token in an error body, it is replaced with `[redacted]`. Request
paths in errors never include the query string, and the API base URL is validated to have
no credentials.

## Read-only default and enabling writes

`FLOORFINDER_MCP_ALLOW_WRITES` defaults to `0` (read-only). To enable the write tools:

```powershell
$env:FLOORFINDER_MCP_ALLOW_WRITES = "1"
```

or set `"FLOORFINDER_MCP_ALLOW_WRITES": "1"` in the MCP server entry of your client.
Enabling writes does not grant extra privileges: every write is still authorized by the
API using the bearer token's role. Keep writes disabled for general-purpose chat sessions
and enable them only when you intend the assistant to create or modify reservations and
stock.

## VS Code integration

`.vscode/mcp.json` at the repository root registers the server `floorfinder` over stdio:

- command: `${workspaceFolder}/mcp_server/.venv/Scripts/python.exe`
- args: `["-m", "floorfinder_mcp.server"]`
- env: `PYTHONPATH=${workspaceFolder}/mcp_server`, `FLOORFINDER_API_URL=http://127.0.0.1:8000`,
  `FLOORFINDER_API_TOKEN=${input:floorfinderApiToken}`, `FLOORFINDER_MCP_ALLOW_WRITES=0`
- input `floorfinderApiToken` (`promptString`, `password: true`): VS Code asks for the token
  when the server starts; leave it empty to use only the public tools. No token is stored in
  the file.

**Interpreter prerequisite:** create `mcp_server/.venv` and install
`mcp_server/requirements.txt` (or `requirements-dev.txt` for tests) into it before starting
this server. The command path is `mcp_server/.venv/Scripts/python.exe` on Windows and
`mcp_server/.venv/bin/python` on macOS or Linux. Update `.vscode/mcp.json` if you use a
different virtual environment. Do not try to import the server venv's `site-packages` via
`PYTHONPATH`: on Windows the `mcp` SDK depends on `pywin32`, whose `.pth`-registered paths
are not loaded that way.

After updating `.vscode/mcp.json`, restart the MCP server from VS Code's MCP view
(`MCP: List Servers` → restart) and enable `floorfinder` in Copilot Chat's tools picker.

## Tests

Tests use `httpx.MockTransport`, so no live API or network access is required; the stdio
smoke test launches the real server as a subprocess and talks MCP to it.

```powershell
cd mcp_server
.\.venv\Scripts\python.exe -m pytest
```

Verified 2026-12-27 UTC: 136 tests pass. The production live smoke against the running API
PASSED 19/19 checks across guest, customer, retailer, and admin, including `confirm_pickup`
and `confirm_sale` with pickup codes; it accepts an API URL with or without the `/api`
suffix. The refreshed report is
`ai_support_docs/09-artifacts/walkthrough/mcp-integration-report.md` (generated
2026-12-27T01:33:55Z).

Coverage highlights:

- header injection: bearer header attached only to authenticated calls; public calls never
  carry `Authorization`; unsafe token values (whitespace/control characters) are rejected
- public tools work with no token; authenticated tools return a clean error without a token
- API error status mapping (`401/403/404/409/422/429/500`), FastAPI 422 detail lists,
  non-JSON bodies, timeouts, connection failures, token redaction
- write tools hidden by default and present (with annotations) when enabled, including
  pickup-code validation and confirmation tools `confirm_sale` and `confirm_pickup`
- URL normalization/validation, boolean and timeout parsing, `redacted()` never leaks tokens

## Security notes

- No secrets are hardcoded; configuration is environment-only.
- The `Authorization` header is only sent to authenticated endpoints; redirects are not
  followed, so the token cannot be forwarded to another host.
- Tokens are never logged; error details are sanitized and truncated.
- Path parameters are validated and percent-encoded before use.
- The server does not implement or bypass RBAC; the API authorizes every request.
- Platform settings, including encrypted write-only provider secrets, are not exposed through MCP tools.
- Write tools are opt-in via `FLOORFINDER_MCP_ALLOW_WRITES=1`.

## Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| `configuration error:` on startup | Invalid `FLOORFINDER_API_URL`, token, timeout or allow-writes value; the message names the variable. |
| `ModuleNotFoundError: No module named 'mcp'` | The interpreter running the server is not `mcp_server/.venv` and lacks the dependencies (see VS Code interpreter prerequisite). |
| `Authentication required: FLOORFINDER_API_TOKEN is not set` | The tool needs a token; set `FLOORFINDER_API_TOKEN` and restart the server. |
| `FloorFinder API error (HTTP 401 ...): Not authenticated ... Check FLOORFINDER_API_TOKEN` | Token is missing, expired, invalid, or the account lacks the required role. |
| `FloorFinder API connection failed` | Backend is not running at `FLOORFINDER_API_URL`. |
| `Unknown tool: reset_demo` | Write tools are disabled (`FLOORFINDER_MCP_ALLOW_WRITES=0`). |
