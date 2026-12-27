# Skill: MCP integration

## When to load

- Building, changing, or reviewing the FloorFinder MCP server.
- Exposing REST operations as MCP tools or resources.
- Configuring the bearer token or API base URL for MCP.
- Checking that MCP cannot exceed the calling user's role or store scope.

## Status

- `verified` 2026-12-26: MCP server under `mcp_server/floorfinder_mcp/` (`config.py`, `client.py`, `server.py`) with 135 passing unit/stdio tests in `mcp_server/tests/` and 19/19 live MCP-to-API checks in `mcp_server/scripts/live_smoke.py`. It is a stdio server linked to the authenticated REST API through a bearer token. `.vscode/mcp.json` uses `mcp_server/.venv` and a password prompt; reports are in `09-artifacts/walkthrough/mcp-integration-report.md`.

## Design rules

- The MCP server is a thin adapter over the FloorFinder REST API. It does not connect to PostgreSQL and does not duplicate business logic.
- It calls the API with `Authorization: Bearer <token>`. The token represents a real FloorFinder identity and must pass the same auth, role, and store-scope checks as any other client.
- No bypass tokens, admin master keys, or direct database access in the MCP server.
- Snapshot tools. Read-only, always registered: `get_meta`, `search_offers`, `get_offer`, `get_my_profile`, `get_reservation`, `get_retailer_locations`, `get_retailer_inventory`, `get_admin_overview`. Write tools, registered only when writes are allowed: `create_reservation`, `cancel_reservation`, `update_stock`, `mark_sold_out`, `confirm_sale`, `reset_demo`. Login and register are not exposed. See [mcp-server.md](../05-architecture/mcp-server.md).
- Input schemas mirror API contracts with validation. Outputs return structured, minimal fields and safe errors. Any token echoed by the API is redacted from errors; do not echo tokens or internal stack traces.
- Read-only is the default. Write tools including destructive `reset_demo` require `FLOORFINDER_MCP_ALLOW_WRITES` to be enabled, and the API still enforces admin role for reset.
- Environment variable names only: `FLOORFINDER_API_URL`, `FLOORFINDER_API_TOKEN`, `FLOORFINDER_MCP_ALLOW_WRITES`, `FLOORFINDER_MCP_TIMEOUT`. Never store token values in config files, docs, or logs.
- Logging: log tool name, status code, and request id if available. Never log authorization headers, passwords, or tokens.
- Rate limiting and error handling of the API apply to MCP calls. The MCP server surfaces 401, 403, and validation errors clearly.
- Keep the OpenAPI schema accurate; it is the contract MCP tools are built from.

## Checklist

- [x] Every tool maps to a documented API endpoint and role requirement in `05-architecture/mcp-server.md`.
- [x] Protected tools require a bearer token and fail closed without one.
- [x] Role and store scope enforced by the API, verified by tests and live calls.
- [x] Write tools disabled unless explicitly enabled; `reset_demo` stays restricted.
- [x] No direct database connection or credential in the MCP server.
- [x] Inputs validated; outputs minimal; errors safe and token-redacted.
- [x] `mcp_server/tests/` run and result recorded (135 passed).
- [x] No token or secret in logs, transcripts, examples, or artifacts.
- [x] Local run instructions name variables, not values (`python -m floorfinder_mcp.server`).

## Key files

- Facts and tool map: [05-architecture/mcp-server.md](../05-architecture/mcp-server.md), [05-architecture/api-contract.md](../05-architecture/api-contract.md), [ADR-0003-mcp-over-rest.md](../05-architecture/decisions/ADR-0003-mcp-over-rest.md).
- Security rules: [00-governance/security-policy.md](../00-governance/security-policy.md).
- MCP workspace: `mcp_server/floorfinder_mcp/` and `mcp_server/tests/`.
- API surface: `backend/app/routers/`, `backend/app/main.py`, OpenAPI at `/docs` and `/openapi.json`.
