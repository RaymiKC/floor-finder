# 05 Architecture (L1 context)

How FloorFinder is built and how its parts connect. Open the specific file for the task; decision history is under `decisions/`.

## Files

- [system-overview.md](system-overview.md): components, runtime topology, repository layout, env var names.
- [data-model.md](data-model.md): tables, fields, constraints, state machine, derived values.
- [api-contract.md](api-contract.md): canonical endpoint list, roles, request and response shapes, errors.
- [authentication-authorization.md](authentication-authorization.md): JWT and refresh-session model, password reset, access matrix, scoping, rate limits, headers.
- [production-api-additions.md](production-api-additions.md): companion production contract for config, payments, pickup verification, catalogue, admin management, notifications, and operations.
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

## Status (verified 2026-12-27 UTC)

- `verified`: React, FastAPI, SQLAlchemy, PostgreSQL 17, Alembic baseline, and production feature modules in `backend/app` (payments, auth service, catalogue service, admin service, notifications, logging).
- `verified`: backend tests (106), MCP tests (136), frontend production build, production Playwright e2e PASSED 236/236 with 43 screenshots, live MCP smoke PASSED 19/19, local dummy database migrated with the Alembic baseline and reseeded, local and production Compose config validated with placeholder env.
- `verified`: fail-closed production config (including Stripe placeholder rejection and SMTP STARTTLS requirement), signed Stripe webhook handling with paid status/amount/currency and current-session expiry checks, late-payment recording and refunds, pickup-code confirmation, rotating refresh sessions in an `HttpOnly` cookie with in-memory access token, password reset rate limits, formula-safe CSV export, retailer catalogue CRUD/CSV, admin management, public store and trust pages, structured logs, query-free web access logs, health and readiness, bootstrap admin.
- `verified` reviews: security review v2 final verdict PASS (all findings resolved); code review v2 accepted with follow-ups and no blockers (R1-R4 fixed with 106 backend tests). Remaining accepted limitations are in `07-memory/known-issues.md`.
- `verified` docs/site: GitHub Pages refresh, `docs/robots.txt`, `docs/sitemap.xml`, `docs/DEPLOYMENT.md`, source docs, ICM docs, and 35 curated production screenshots.
- `pending` / `planned`: live Stripe and SMTP verification against operator credentials, shared rate-limit store, audit log and object storage, background expiry worker, moving Stripe/SMTP calls outside locks and request threads, final production domain. See `07-memory/known-issues.md`, [ADR-0006](decisions/ADR-0006-production-hardening.md), [security-review-v2.md](../09-artifacts/reviews/security-review-v2.md), and the active task board.

## Boundaries

- Code is the final authority for implementation detail. These files summarize contracts and point to source paths.
- Environment variable names are documented; values and credentials never are.
- Decisions are recorded as ADRs. Do not bury a decision inside this router.
