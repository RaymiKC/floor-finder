# Known issues

Open defects, accepted risks, and production follow-ups. Snapshot date: 2026-12-26. Update status with evidence; never paste secret values.

## Issue list

| Id | Severity | Area | Status | Summary | Owner |
| --- | --- | --- | --- | --- | --- |
| KI-001 | High | Security config | fixed | Removed source fallback JWT secret; `JWT_SECRET_KEY` of at least 32 characters is required in every environment; `ENVIRONMENT` is allowlisted; production and staging require `SEED_DEMO_DATA=false` and fail otherwise. Compose requires `JWT_SECRET_KEY` and binds ports to loopback. Tests: `test_config_validation.py` | Builder, Security specialist |
| KI-002 | High | Tests | fixed | Backend suite passes 44 tests against PostgreSQL 17 and is re-runnable on the same test DB; fixtures clean non-demo users. Covers auth, RBAC, ownership, store scope, cross-store confirm 404, inactive login, register rate limit, proxy IP, atomic limiter, and security headers | Tester, Builder |
| KI-003 | Medium | Frontend auth | fixed | Playwright walkthrough 64/64 checks covers login, wrong password, role switch, registration, sign-out, route guards, wrong-role screen, session handling, role-specific pickup-pass actions, Swagger OAuth2, and mobile; build passes | Builder, UI/UX designer |
| KI-004 | Medium | Public docs | fixed | `README.md`, `.env.example`, `docker-compose.yml`, `mcp_server/README.md`, `e2e/README.md`, and `docs/PROPOSAL.md` note synced with verified auth, security, MCP, and dummy database behavior | Documentation specialist, parent |
| KI-005 | Medium | Rate limiting | accepted risk | In-memory limiter resets on restart and is per process. Acquire is atomic, keys are hashed and bounded, stale keys are evicted, successful login does not reset the IP bucket, and proxy IP resolution is trusted-only. Still needs a shared store such as Redis before production | Architect, Builder |
| KI-006 | Medium | Dummy database | fixed | PostgreSQL 17.7 on `localhost:5434`; `floorfinder_dummy` has 6 locations, 12 lots, 3 users, 0 reservations; `floorfinder_dummy_test` backs tests; credentials only in local gitignored env. Report: `09-artifacts/database/dummy-database-report.md` | Builder |
| KI-007 | Medium | MCP server | fixed | 135 MCP tests pass and 19/19 live MCP-to-API checks pass across guest, customer, retailer, admin. Read-only by default, write tools opt-in, token redaction verified. Report: `09-artifacts/walkthrough/mcp-integration-report.md` | Builder, Security specialist |
| KI-008 | Medium | Walkthrough | fixed | Playwright walkthrough produces 64/64 checks, reports, and 26 screenshots; guide updated. Report: `09-artifacts/walkthrough/e2e-report.md` | Tester |
| KI-009 | Low | Data model | accepted risk | `Reservation.customer_user_id` is nullable for legacy rows and on user delete (set null). New reservations set it; access checks treat null owner as non-matching for customers | Architect, Builder |
| KI-010 | Low | Database | accepted risk | No migration framework in the prototype. Schema creation on startup works for fresh databases; existing databases need manual reset for new tables or columns | Architect |
| KI-011 | Low | Tooling | fixed | `setup_database.py` renders the target URL internally for SQLAlchemy but prints counts only; outputs, reports, and artifacts were scanned and contain no connection strings or passwords | Builder, Security specialist |
| KI-012 | Low | Demo docs | fixed | `README.md` now documents authentication, demo accounts, admin-only reset, security controls, production hardening, and test commands | Documentation specialist, parent |
| KI-013 | Medium | Frontend security | accepted risk | Auth token is stored in browser `sessionStorage` under `ff_access_token`. Nginx now sends a CSP and `security-review` found no XSS sinks, but any same-origin script can read it. Acceptable for local demo; production should prefer httpOnly cookies with CSRF protection or memory-only tokens with refresh rotation | Security specialist, Builder |
| KI-014 | Low | Registration | accepted risk | `POST /api/auth/register` returns `409` for an existing email, confirming account existence. Accepted for local demo UX; production should use a non-enumerating verification flow | Security specialist, Builder |
| KI-015 | Low | API docs | accepted risk | Swagger persists authorization in browser storage in development and test for usability. `/docs`, `/redoc`, and `/openapi.json` are disabled when `ENVIRONMENT` is production or staging | Security specialist, Builder |
| KI-016 | Low | Demo credentials | accepted risk | Local development and loopback Compose seed demo accounts with the public demo password documented in `README.md`. Production and staging reject `SEED_DEMO_DATA=true`; provision real accounts separately before any shared deployment | Security specialist, Builder |
| KI-017 | Low | Local Compose | accepted risk | Compose uses a documented local database password and plain HTTP on loopback ports for the demo. Do not expose it beyond localhost; use managed secrets, least-privilege DB role, and HTTPS before deployment | Architect, Security specialist |

## Production follow-ups

- Shared rate-limit store, token revocation/refresh rotation, password reset, email verification, MFA, account lockout, audit logging.
- Non-enumerating registration, httpOnly cookie or memory-token design, Swagger gating if docs are needed in production.
- Secret manager, HTTPS/HSTS at the edge, least-privilege database role, migration framework (Alembic), dependency and container scanning.
- See [backlog/post-prototype-production.md](../08-tasks/backlog/post-prototype-production.md) and [security-review.md](../09-artifacts/reviews/security-review.md).

## Review resolution notes

- Security review completed 2026-12-26: 0 critical, 2 high fixed, 1 medium fixed, 3 low fixed or accepted with rationale. See `09-artifacts/reviews/security-review.md`.
- Code review completed 2026-12-26: all 9 findings fixed or documented as accepted risk. See `09-artifacts/reviews/code-review.md`.

## Workflow

- New issue: add a row with id, severity, area, status, summary, owner. Add detail below if reproduction steps are needed.
- Fix: change status to `fixed` with evidence path, or remove after verification and note it in the task board review log.
- Accepted risk: set status `accepted risk` and record why in the row.
- Do not duplicate the same issue under two ids.
