# Current state

Snapshot date: 2026-12-26. Labels: `verified`, `in progress`, `planned`. Update this file with evidence only.

## Summary

The FloorFinder prototype now includes authentication and RBAC, a local dummy PostgreSQL database, an MCP server linked to the authenticated REST API, an ICM documentation layer with an Overseer and subagent roles, and a Playwright page-by-page walkthrough. All phase workstreams are verified on 2026-12-26. Production deployment hardening remains planned and tracked in [known-issues.md](known-issues.md) and the backlog.

## Verified delivery

- **Prototype flows:** customer search, offer comparison, reservation with QR pickup pass `FF-10245`, retailer hold protection and idempotent sale confirmation, admin referral ledger with one-time $110 commission, and admin-only demo reset. Sample data: 6 store locations, 12 lots, 3 demo users.
- **Authentication and security:** OAuth2 password flow issuing HS256 JWT bearer tokens, Argon2 hashes, `/api/auth/register`, `/api/auth/login`, `/api/auth/me`, server-side role dependencies, reservation ownership, store-scoped retailer access, admin-only reset, generic login errors with dummy hash, login/register rate limits, security headers, CORS allowlist, and guarded React routes. Swagger UI at `/docs` uses the OAuth2 scheme.
- **Fail-closed configuration:** `JWT_SECRET_KEY` is required (at least 32 characters) with no source fallback; `ENVIRONMENT` must be `development`, `test`, `production`, or `staging`; production and staging require `SEED_DEMO_DATA=false` and disable `/docs`, `/redoc`, `/openapi.json`, and `/api/demo/reset`.
- **Rate limiting:** atomic acquire before verification, hashed account keys, stale-key sweep and key-count bound, successful sign-in releases only its own IP attempt and clears account history, and trusted-proxy IP resolution via `TRUSTED_PROXY_IPS` with Nginx overwriting `X-Forwarded-For`.
- **Dummy database:** PostgreSQL 17.7 on `localhost:5434`; `floorfinder_dummy` has 6 locations, 12 lots, 3 users, 0 reservations, sequence at 10245; `floorfinder_dummy_test` backs pytest. Credentials only in local gitignored `.env` and shell variables, never in docs or artifacts.
- **MCP server:** stdio MCP adapter over the authenticated REST API, read-only by default, write tools opt-in with `FLOORFINDER_MCP_ALLOW_WRITES=1`, no database access, token redaction, redirects disabled. `.vscode/mcp.json` uses `mcp_server/.venv` and a password prompt input.
- **Playwright walkthrough:** `e2e/walkthrough.mjs` launches API and Vite when ports are free, drives system Chrome, covers desktop, Swagger OAuth2, role-specific pickup-pass actions, registration, role guards, and mobile, and writes reports and 26 screenshots.
- **ICM docs:** `ai_support_docs/` with L0 `AGENTS.md`, L1 `INDEX.md`, numbered folders `00` through `11`, Overseer and subagent roles, task board, memory, templates, and artifacts; `.github/agents/` wrappers and `.github/copilot-instructions.md` point to the canonical files.
- **Public docs:** `README.md`, `.env.example`, `docker-compose.yml`, `docs/PROPOSAL.md` addendum, `mcp_server/README.md`, `e2e/README.md`, and refreshed 19 screenshots in `docs/screenshots/`.
- **Public GitHub repository and project site:** <https://github.com/RaymiKC/floor-finder> is public; the static project site at <https://raymikc.github.io/floor-finder/> includes a screenshot gallery, architecture, security overview, test evidence, and `<https://raymikc.github.io/floor-finder/proposal.html>`. It deploys from `docs/` with `.github/workflows/pages.yml`.

## Evidence (verified 2026-12-26)

| Check | Result | Evidence |
| --- | --- | --- |
| Backend pytest against PostgreSQL 17 | 44 passed, re-runnable on same test DB | `backend/tests/`; [task board](../11-archive/2026-12-26-auth-mcp-icm-walkthrough.md) |
| MCP unit and stdio tests | 135 passed | `mcp_server/tests/` |
| MCP live smoke against running API | 19/19 passed | [mcp-integration-report.md](../09-artifacts/walkthrough/mcp-integration-report.md) |
| Playwright walkthrough | 64/64 passed, no console errors | [e2e-report.md](../09-artifacts/walkthrough/e2e-report.md) |
| Frontend production build | `tsc --noEmit` and Vite build pass | `frontend/` build output |
| Docker Compose config | valid with `JWT_SECRET_KEY` set; ports bound to loopback | `docker compose config --quiet` |
| Dummy database seed | 6 locations, 12 lots, 3 users, 0 reservations | [dummy-database-report.md](../09-artifacts/database/dummy-database-report.md) |
| Walkthrough guide | page-by-page and function-by-function | [walkthrough-guide.md](../09-artifacts/walkthrough/walkthrough-guide.md), [walkthrough-guide-admin-and-api.md](../09-artifacts/walkthrough/walkthrough-guide-admin-and-api.md) |
| Security and code reviews | findings fixed or accepted with rationale | [security-review.md](../09-artifacts/reviews/security-review.md), [code-review.md](../09-artifacts/reviews/code-review.md), [overseer-evaluation.md](../09-artifacts/reviews/overseer-evaluation.md) |

## Environment snapshot

- Services and ports: API 8000, Vite 5173, Compose web 8080, Compose db 5432, dummy db 5434. Compose ports bind to `127.0.0.1`.
- API docs: `/docs`, `/redoc`, `/openapi.json` in development and test; disabled in production and staging.
- Demo account emails: `shopper@floorfinder.demo` (customer), `retailer@floorfinder.demo` (retailer, Westside Mississauga), `admin@floorfinder.demo` (admin). The demo-only seed password is public in `README.md` and overridable with `DEMO_USER_PASSWORD`; real secrets are never stored in docs.
- Dummy database names: `floorfinder_dummy` and `floorfinder_dummy_test`. Connection strings and passwords are not recorded here.
- Runtime processes from verification are stopped; ports 8000 and 5173 are free. Local PostgreSQL on 5434 is a system service.
- Repository: <https://github.com/RaymiKC/floor-finder> (public). Project site: <https://raymikc.github.io/floor-finder/> (GitHub Pages, Actions workflow `.github/workflows/pages.yml`, source folder `docs/`). Live site verification on 2026-12-26: 1440 px and 390 px widths have no horizontal overflow, 24 images load, gallery lightbox and filters work, proposal page has 7 sections and 2 tables, and there are no console errors.

## Known limitations and accepted local-demo risks

- No migration framework; schema is created from SQLAlchemy metadata on startup (KI-010).
- Rate limiting is in-memory per process and resets on restart; move to Redis before production (KI-005).
- Frontend stores the bearer token in `sessionStorage`; CSP is present and no XSS sinks were found, but use httpOnly cookies plus CSRF protection for production (KI-013).
- Swagger persists authorization in browser storage in development and test; docs are disabled in production and staging.
- Registration returns `409` when an email already exists; switch to a non-enumerating verification flow before launch if needed.
- Stateless JWTs have no refresh, revocation, password reset, email verification, MFA, or account lockout.
- Demo accounts use a public password in local development; production and staging reject demo seeding. Provision production accounts separately.
- Open issues and production follow-ups: [known-issues.md](known-issues.md) and [backlog](../08-tasks/backlog/post-prototype-production.md).

## Next steps

1. Review the Overseer evaluation and decide which production backlog items enter the pilot scope.
2. Before any shared deployment: configure secret management, HTTPS, a least-privilege database role, shared rate limiting, audit logging, and non-enumerating registration.
3. Present the prototype and walkthrough guide to participating stores; capture feedback as a new task board entry.
