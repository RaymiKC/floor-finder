# 05 Architecture (L1 context)

How FloorFinder is built and how its parts connect. Open the specific file for the task; decision history is under `decisions/`.

## Files

- [system-overview.md](system-overview.md): components, runtime topology, repository layout, env var names.
- [data-model.md](data-model.md): tables, fields, constraints, state machine, derived values.
- [api-contract.md](api-contract.md): canonical endpoint list, roles, request and response shapes, errors.
- [authentication-authorization.md](authentication-authorization.md): JWT model, password handling, access matrix, scoping, rate limits, headers.
- [mcp-server.md](mcp-server.md): verified MCP adapter design, tool map, auth, configuration.
- [decisions/CONTEXT.md](decisions/CONTEXT.md): ADR index and status.

## Load when

| Task | Read |
| --- | --- |
| Understand the stack or start services | `system-overview.md` |
| Change schema, seed, or stock logic | `data-model.md` and [business-rules.md](../04-project-context/business-rules.md) |
| Add or change an endpoint or client call | `api-contract.md` |
| Touch login, roles, tokens, scoping | `authentication-authorization.md` and [security-policy.md](../00-governance/security-policy.md) |
| Build or review MCP | `mcp-server.md` |
| Record or revisit a decision | `decisions/CONTEXT.md` |

## Status (verified 2026-12-26)

- `verified`: React, FastAPI, SQLAlchemy, PostgreSQL baseline from the prototype.
- `verified`: auth modules in `backend/app` (`security.py`, `auth_deps.py`, `rate_limit.py`, `routers/auth.py`), `User` model, demo users seed, backend tests (44), frontend login and guards (64/64 Playwright checks), MCP server (135 tests, 19/19 live), and dummy database provisioning on port 5434.
- `verified`: fail-closed config (required JWT secret, environment allowlist, production/staging no demo seeding and no API docs), trusted proxy handling, atomic rate limiter, CSP in Nginx, and loopback Compose ports.
- `planned`: production deployment hardening tracked in `07-memory/known-issues.md` and the backlog.

## Boundaries

- Code is the final authority for implementation detail. These files summarize contracts and point to source paths.
- Environment variable names are documented; values and credentials never are.
- Decisions are recorded as ADRs. Do not bury a decision inside this router.
