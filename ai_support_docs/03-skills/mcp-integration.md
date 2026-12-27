# Skill: MCP integration

## When to load

- Building, changing, or reviewing the FloorFinder MCP server.
- Exposing REST operations as MCP tools or resources.
- Configuring the bearer token or API base URL for MCP.
- Checking that MCP cannot exceed the calling user's role or store scope.

## Status

- `verified` 2026-12-26: MCP server under `mcp_server/floorfinder_mcp/` (`config.py`, `client.py`, `server.py`) with 136 passing unit/stdio tests in `mcp_server/tests/`. It is a stdio server linked to the authenticated REST API through a bearer access token. `.vscode/mcp.json` uses `mcp_server/.venv` and a password prompt; no token is committed.
- Live smoke: production live MCP-to-API smoke PASSED 19/19 checks in [mcp-integration-report.md](../09-artifacts/walkthrough/mcp-integration-report.md) (refreshed 2026-12-27T01:33:55Z), including `confirm_pickup` and `confirm_sale` with pickup codes.
- Security review v2 verified the MCP pickup-code tools and authorization paths (final verdict PASS); the code review v2 README nit (six vs seven write tools) was fixed and code review v2 is accepted with follow-ups and no blockers. See [mcp-server.md](../05-architecture/mcp-server.md).

## Design rules

- The MCP server is a thin adapter over the FloorFinder REST API. It does not connect to PostgreSQL and does not duplicate business logic.
- It calls the API with `Authorization: Bearer <access_token>`. The token represents a real FloorFinder identity and passes the same auth, role, store-scope, payment, and pickup-code checks as any other client. Access tokens default to 15 minutes, so clients re-authenticate when expired.
- No bypass tokens, admin master keys, or direct database access in the MCP server.
- Tools. Read-only, always registered: `get_meta` (includes active stores), `search_offers`, `get_offer`, `get_my_profile`, `get_reservation`, `get_retailer_locations`, `get_retailer_inventory`, `get_admin_overview`. Write tools, registered only when `FLOORFINDER_MCP_ALLOW_WRITES` is truthy (seven tools): `create_reservation`, `cancel_reservation`, `update_stock`, `mark_sold_out`, `confirm_sale(reference, pickup_code)`, `confirm_pickup(pickup_code)`, `reset_demo`. Login, register, and platform settings (including encrypted provider secrets) are not exposed.
- Pickup codes: validated with `^[A-Za-z0-9]{6,16}$` and normalized to upper case; passed only in confirmation request bodies; never logged. Retailer read tools return reservations with pickup code and QR redacted by the API.
- Input schemas mirror API contracts with validation. Outputs return structured, minimal fields and safe errors. Any token echoed by the API is redacted from errors; do not echo tokens, pickup codes, or internal stack traces.
- Read-only is the default. Write tools including destructive `reset_demo` require `FLOORFINDER_MCP_ALLOW_WRITES` to be enabled, and the API still enforces roles (for example admin for reset, customer owner for cancel, assigned store for retailer tools).
- Environment variable names only: `FLOORFINDER_API_URL`, `FLOORFINDER_API_TOKEN`, `FLOORFINDER_MCP_ALLOW_WRITES`, `FLOORFINDER_MCP_TIMEOUT`. Never store token values in config files, docs, or logs.
- Logging: log tool name, status code, and request id if available. Never log authorization headers, passwords, tokens, or pickup codes. Redirects are not followed so tokens are not forwarded to another host.
- Rate limiting and error handling of the API apply to MCP calls. The MCP server surfaces 401, 403, 409, and validation errors clearly.
- Keep the OpenAPI schema accurate; it is the contract MCP tools are built from. API docs are disabled in production and staging, so MCP clients develop against development or test.

## Checklist

- [x] Every tool maps to a documented API endpoint and role requirement in [mcp-server.md](../05-architecture/mcp-server.md).
- [x] Protected tools require a bearer token and fail closed without one.
- [x] Role, store scope, and pickup-code checks are enforced by the API, verified by tests and earlier live calls.
- [x] Write tools disabled unless explicitly enabled; `reset_demo` stays restricted.
- [x] Pickup-code tools `confirm_sale` and `confirm_pickup` implemented and covered by unit/stdio tests.
- [x] No direct database connection or credential in the MCP server.
- [x] Inputs validated; outputs minimal; errors safe and token-redacted.
- [x] `mcp_server/tests/` run and result recorded (136 passed).
- [x] Production live smoke PASSED 19/19 and recorded in [mcp-integration-report.md](../09-artifacts/walkthrough/mcp-integration-report.md).
- [x] No token or secret in logs, transcripts, examples, or artifacts.
- [x] Local run instructions name variables, not values (`python -m floorfinder_mcp.server`).

## Key files

- Facts and tool map: [05-architecture/mcp-server.md](../05-architecture/mcp-server.md), [05-architecture/api-contract.md](../05-architecture/api-contract.md), [ADR-0003](../05-architecture/decisions/ADR-0003-mcp-over-rest.md).
- Security rules and reviews: [00-governance/security-policy.md](../00-governance/security-policy.md), [security-review-v2.md](../09-artifacts/reviews/security-review-v2.md), [security-review-v3-platform-settings.md](../09-artifacts/reviews/security-review-v3-platform-settings.md), [code-review-v3-platform-settings.md](../09-artifacts/reviews/code-review-v3-platform-settings.md). Platform settings endpoints are not exposed as MCP tools.
- MCP workspace: `mcp_server/floorfinder_mcp/`, `mcp_server/tests/`, `mcp_server/README.md`, `mcp_server/scripts/live_smoke.py`.
- API surface: `backend/app/routers/`, `backend/app/main.py`, OpenAPI at `/docs` and `/openapi.json` in development and test.
