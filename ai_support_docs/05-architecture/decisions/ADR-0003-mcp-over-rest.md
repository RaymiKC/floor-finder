# ADR-0003: MCP server as a bearer-authenticated adapter over REST

- Status: accepted, implemented and verified on 2026-12-26
- Date: 2026-12-26
- Owners: Architect, Builder, Security specialist
- Related: [mcp-server.md](../mcp-server.md), [api-contract.md](../api-contract.md), [mcp-integration.md](../../03-skills/mcp-integration.md)

## Context

Agents and IDE clients should be able to call FloorFinder operations through the Model Context Protocol. FloorFinder now has an authenticated REST API and a clear business service layer. The integration must not create a second path to data or weaken role and store scoping.

## Decision

Build the MCP server as a thin adapter that calls the authenticated REST API using a bearer token:

- One MCP tool per useful API operation, mapped in [mcp-server.md](../mcp-server.md).
- Token supplied at runtime through `FLOORFINDER_API_TOKEN`. API base URL through `FLOORFINDER_API_URL`. Server is stdio and read-only by default; write tools require `FLOORFINDER_MCP_ALLOW_WRITES`.
- No database driver, no direct service import, and no privileged bypass token in the MCP server.
- Role, store scope, and ownership checks remain in the API. MCP surfaces 401, 403, and business errors safely and redacts echoed tokens.
- `reset_demo` is destructive and admin-only; it is a write tool and is not registered in the default read-only mode.

## Consequences

- Positive: one authorization model, one business rules implementation, easy to test against the API, MCP tools stay aligned with OpenAPI.
- Tradeoffs: extra HTTP hop. Token lifecycle for MCP clients must be handled outside the server or by the client. Tool schemas must be maintained when the API changes.
- Security obligations: never log tokens or auth headers, validate inputs, map errors without leaking internals, and run a security review before accepting the adapter. All verified by tests and the live smoke.
- Decisions resolved: stdio transport; tool names and roles in [mcp-server.md](../mcp-server.md); read-only by default with write tools behind `FLOORFINDER_MCP_ALLOW_WRITES=1`; clients obtain a token from `POST /api/auth/login` outside MCP; `.vscode/mcp.json` prompts for the token and uses `mcp_server/.venv`.

## Alternatives considered

- MCP server with direct database access: rejected, duplicates business rules and bypasses API authorization.
- MCP server with a shared admin secret: rejected, breaks user identity and least privilege.
- Exposing OpenAPI only: simpler but does not provide MCP tool semantics for agent clients.

## Status notes

Implemented and verified on 2026-12-26. MCP unit/stdio suite: 135 passed (`test_client.py`, `test_config.py`, `test_server.py`, `test_stdio.py`). Live MCP-to-API smoke: 19/19 passed across guest, customer, retailer, and admin; the script normalizes `FLOORFINDER_API_URL` when it already ends in `/api` and looks up the Coastal Oak lot instead of using a hard-coded id. Security review confirmed read-only defaults, token redaction, redirects disabled, and no database access. Reports: [mcp-integration-report.md](../../09-artifacts/walkthrough/mcp-integration-report.md). See [mcp-server.md](../mcp-server.md) and the task board.
