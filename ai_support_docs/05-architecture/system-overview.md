# System overview

## Stack (`verified` unless marked)

| Layer | Technology | Notes |
| --- | --- | --- |
| Frontend | React 19, Vite 8, TypeScript 5.9, React Router 7, lucide-react, Fraunces and Manrope fonts | `frontend/`, build with `npm run build` (`tsc --noEmit && vite build`) |
| Backend | FastAPI 0.168.5, SQLAlchemy 2.0, psycopg 3.3, Pydantic settings, segno QR, Alembic 1.18.5, httpx 0.29.0, cryptography 46.0.3 | `backend/app/`, run with uvicorn |
| Auth | PyJWT 2.15.1, pwdlib with Argon2, email-validator, python-multipart | `security.py`, `auth_deps.py`, `auth_service.py`, `rate_limit.py`, `routers/auth.py` |
| Payments | Stripe Checkout via direct `httpx` form calls and signed webhook; manual provider for local and test | `backend/app/payments.py`, `routers/payments.py` |
| Notifications | SMTP with STARTTLS when `SMTP_HOST` is set; structured log fallback | `backend/app/notifications.py` |
| Database | PostgreSQL 17; Alembic revisions `0001_initial_schema` and `0002_platform_settings`; demo seed only when `SEED_DEMO_DATA=true` | Tables in [data-model.md](data-model.md) |
| Dummy database (`verified`) | PostgreSQL 17 on localhost port 5434 | `floorfinder_dummy` was cleanly reset, migrated through `0002_platform_settings`, and reseeded with 6 locations, 12 lots, 3 demo users, 0 reservations, 0 platform settings rows, and 0 audit rows; demo admin is platform admin; `floorfinder_dummy_test` backs tests; credentials via env vars only |
| MCP server (`verified`) | Separate workspace `mcp_server/`, stdio server with `mcp==2.4.1`, `httpx==0.29.0` | 136 tests passed; production live smoke PASSED 19/19 in [mcp-integration-report.md](../09-artifacts/walkthrough/mcp-integration-report.md); platform settings are not exposed as MCP tools; design in [mcp-server.md](mcp-server.md) |
| Tests (`verified`) | pytest 9, httpx, TestClient, playwright-core 1.66 | 112 backend tests (including platform settings corrupt-row fallback/degraded and conflicting_update cases), 136 MCP tests, frontend production build, production Playwright e2e PASSED 290/290 with 45 screenshots in [e2e-report.md](../09-artifacts/walkthrough/e2e-report.md) (generated 2026-12-27T02:21:47.344Z, Chrome 159, 143.2 s), live MCP smoke PASSED 19/19; prior phase 64/64 in [overseer-evaluation.md](../09-artifacts/reviews/overseer-evaluation.md) |

## Runtime topology

```text
Browser (React SPA)
    |  /api (Vite proxy in dev, nginx in Compose); in-memory access token + HttpOnly ff_refresh cookie
    v
FastAPI API (port 8000)
    |  Bearer JWT for protected routes; rows locked in PostgreSQL
    v
PostgreSQL 17 (Compose: 5432 internal; dummy: 5434; tests: TEST_DATABASE_URL)

FastAPI -> Stripe Checkout API (outbound HTTPS) -> signed webhook -> FastAPI
FastAPI -> SMTP (optional) or JSON log notifications

Platform admin -> Admin > Platform settings -> FastAPI (require_platform_admin)
    -> platform_settings + platform_setting_audit in PostgreSQL -> in-process runtime overrides

MCP client -> MCP server (bearer access token) -> authenticated REST API -> PostgreSQL
```

- **Local demo Compose (`docker-compose.yml`):** services `db` (5432), `api` (8000), `web` (8080), all bound to `127.0.0.1`. The API waits for a healthy database, runs `alembic upgrade head`, seeds sample data when `SEED_DEMO_DATA=true`, and uses `PAYMENTS_PROVIDER=manual`. The web build uses `VITE_DEMO_MODE=true`. Compose requires `JWT_SECRET_KEY` and adds the Docker bridge network to `TRUSTED_PROXY_IPS`.
- **Production Compose (`docker-compose.prod.yml`):** single host. `db` and `api` have no published ports and use an internal bridge network; `web` publishes `127.0.0.1:${WEB_PORT:-8080}:80` on loopback for a same-host TLS reverse proxy. `api` starts after `db` is healthy, runs `alembic upgrade head` before uvicorn, and is healthchecked on `/api/ready`. `web` is built with `VITE_DEMO_MODE=false` and has no Compose healthcheck. All services use JSON log rotation (10 MB, 5 files). See [docs/DEPLOYMENT.md](../../docs/DEPLOYMENT.md).
- **Nginx (`frontend/nginx.conf`):** serves the SPA with history fallback, proxies `/api/` to the API, appends `X-Forwarded-For` with `$proxy_add_x_forwarded_for` plus `X-Forwarded-Proto: $scheme`, adds a Content-Security-Policy (`img-src 'self' data: https:`), `nosniff`, frame denial, referrer and permissions policies, `server_tokens off`, and a query-free access log format (`$request_method $uri $server_protocol`). The backend resolves the client IP right-to-left only for peers in `TRUSTED_PROXY_IPS`. HSTS is expected at the TLS edge proxy.
- **Local development:** API on 8000, Vite on 5173 proxies `/api` to `http://127.0.0.1:8000`; `frontend/.env.development` sets `VITE_DEMO_MODE=true` (this file must be tracked in git for that default).
- **Docs and health:** `/docs`, `/redoc`, `/openapi.json` in development and test; disabled in production and staging. `GET /api/health` is liveness. `GET /api/ready` checks the database and returns only `{"status": "ok"}` (or 503 `{"status": "unavailable"}`) in production/staging; development/test also return version, environment, and payments provider. Every response carries `X-Request-ID`; structured JSON logs record request id, method, path, status, and duration (`LOG_LEVEL`).
- **Frontend API base:** defaults to `/api`, or `VITE_API_BASE_URL` when set. Access tokens are kept in memory; `/api/auth/refresh` restores the session through the `ff_refresh` cookie with a single-flight prompt. No access token is stored in `localStorage` or `sessionStorage`.
- **Platform settings:** `platform_settings_service.load_runtime_overrides` runs at API startup and loads stored overrides into process-wide effective settings; `GET/PATCH /api/admin/platform-settings` require `role=admin` plus `is_platform_admin=true` (migration `0002_platform_settings` promotes active existing admins only). PATCH is serialized with an update lock, validates the candidate config with `validate_security_settings` (production/staging `frontend_url` must match a `CORS_ORIGINS` origin), encrypts write-only secrets with Fernet derived from `JWT_SECRET_KEY`, writes audit rows with key/action/actor/time only, applies overrides immediately in process under a lock-protected cache, updates logging, and re-validates after commit. Setting a non-secret back to its environment default clears the stored override; if any stored row fails to decrypt or parse, all overrides fall back to environment values and `ignored_keys` is reported until repaired/cleared (`409 platform_settings_degraded` on PATCH). Validation errors strip submitted `input` values. Overrides are in-process on the single API instance; multi-instance deployments need restart/rollout. `DATABASE_URL`, `JWT_SECRET_KEY`, `ENVIRONMENT`, `SEED_DEMO_DATA`, `CORS_ORIGINS`, and `TRUSTED_PROXY_IPS` remain environment-managed. Step-up re-auth is accepted follow-up KI-049.
- **Bootstrap admin:** `python -m scripts.bootstrap_admin` reads `BOOTSTRAP_ADMIN_EMAIL`, `BOOTSTRAP_ADMIN_PASSWORD`, and `BOOTSTRAP_ADMIN_NAME`, is idempotent, never prints the password, and creates or promotes an active admin with `is_platform_admin=true`.

## Repository layout

```text
backend/
  app/
    main.py          FastAPI app, lifespan, CORS, security headers, request id middleware, health/ready
    config.py        settings and fail-closed validation
    database.py      engine, session, metadata, init_db for local/test
    models.py        StoreLocation, FlooringLot, User, Reservation, RefreshToken, PasswordResetToken, DemoSequence, PlatformSetting, PlatformSettingAudit
    schemas.py       Pydantic request and response models and validators
    seed_data.py     sample locations, lots, products, demo users (demo admin is platform admin)
    services.py      quote math, search, reservations, payments lifecycle, pickup, admin metrics, seed, reset
    payments.py      manual and Stripe providers, webhook signature verification
    notifications.py SMTP delivery and log fallback
    auth_service.py  refresh rotation, password reset, profile, bootstrap admin (platform admin)
    catalogue_service.py  retailer lot CRUD and CSV import
    admin_service.py admin stores and accounts, platform-admin guards
    platform_settings_service.py  encrypted runtime overrides, validation, audit
    security.py      password hashing, JWT create and decode
    auth_deps.py     current user, role dependencies, require_platform_admin
    rate_limit.py    atomic bounded in-memory attempt limiter for login and register
    logging_config.py JSON log formatter
    routers/         auth, customer, retailer, admin, payments, demo
  alembic/           env.py, versions/0001_initial_schema.py, versions/0002_platform_settings.py
  scripts/           setup_database.py, bootstrap_admin.py
  tests/             112 pytest tests
  Dockerfile         multi-stage, non-root, alembic upgrade head then uvicorn
frontend/
  src/
    pages/           Search, Offers, OfferDetail, Reservation, Account, Login, ForgotPassword, ResetPassword,
                     Stores, Store, HowItWorks, ForStores, Faq, Contact, LegalPages, Retailer, Admin
    components/      AppShell, DemoGuide, Modal, Toast, StatusBadge, Logo, AsyncState, RequireRole, PasswordChecklist, PlatformSettingsPanel
    lib/             api client, auth context, config (demo mode), formatting, search params, clipboard, outlet context
    styles.css       responsive design system
  public/images/flooring/  sample flooring photos
  public/robots.txt  crawl rules
  nginx.conf         SPA fallback, /api proxy with $proxy_add_x_forwarded_for, CSP (img-src https:), security headers, query-free access log
  .env.development   VITE_DEMO_MODE=true for Vite development (must be tracked in git)
mcp_server/          MCP adapter workspace
  floorfinder_mcp/   config.py, client.py, server.py
  tests/             136 unit and stdio tests in 4 test files
  scripts/live_smoke.py  live MCP-to-API integration check
e2e/                 Playwright walkthrough and README
docs/                DEPLOYMENT.md, PROPOSAL.md, index.html, proposal.html, screenshots/, assets/
ai_support_docs/     this ICM tree
.github/             copilot-instructions.md, agents/, workflows/ci.yml, workflows/pages.yml
docker-compose.yml   local demo: PostgreSQL + API + web (loopback ports)
docker-compose.prod.yml  production: internal db/api, web on 127.0.0.1:${WEB_PORT:-8080}
.env.example         local env variable names and placeholders
.env.production.example  production env template with CHANGE_ME placeholders
```

## Conventions

- Routers stay thin. Domain logic and transactions live in `services.py`, `catalogue_service.py`, `admin_service.py`, `auth_service.py`, `payments.py`, and `notifications.py`.
- Errors from `ServiceError` return `{"detail": ..., "code": ...}` with a matching status. Validation errors use FastAPI 422.
- Stock and reservation writes lock rows inside `_write_transaction(db)`; an auth dependency may already have opened the request transaction, so services avoid nested `db.begin()`.
- Checkout completion is driven only by the signed webhook, never by the browser redirect, and requires `payment_status=paid`, exact deposit cents, and `cad` currency. Expiry applies only to the current session; late payments for cancelled or expired holds stay recorded as paid and refundable. Pickup confirmation requires the reservation's pickup code, the store scope, and a paid or in-store-deposit state.
- Frontend keeps API calls in `frontend/src/lib/api.ts` and shared types in `frontend/src/types.ts`. No global state library. UI states use `AsyncState` and `Toast`. Styles are centralized in `frontend/src/styles.css`.
- Demo-only UI (role switcher, demo guide, demo copy) is gated by `VITE_DEMO_MODE`, which is set at build time. Production builds default it to `false`.
- Admin CSV export neutralizes spreadsheet formula cells. SMTP STARTTLS verifies the relay certificate and refuses login without STARTTLS; production and staging require `SMTP_STARTTLS=true` when `SMTP_HOST` is set. Stripe placeholder secret markers are rejected at startup.

## Environment variable names

Never write values or credentials into this repo's docs. Environment variable names:

| Name | Purpose | Status |
| --- | --- | --- |
| `DATABASE_URL` | API database connection | verified |
| `TEST_DATABASE_URL` | Test database for pytest | verified |
| `CORS_ORIGINS` | Comma-separated allowed origins, no wildcard in production | verified |
| `VITE_API_BASE_URL` | Optional frontend API base | verified |
| `VITE_DEMO_MODE` | Build-time frontend demo mode; default false in builds, true in `frontend/.env.development` and local Compose | verified |
| `TARGET_DATABASE_URL`, `ADMIN_DATABASE_URL` | Target and admin URLs for `setup_database.py` | verified |
| `ENVIRONMENT` | `development`, `test`, `production`, or `staging`; unknown values fail startup | verified |
| `SEED_DEMO_DATA` | Seeds sample data and demo accounts; must be `false` in production/staging | verified |
| `JWT_SECRET_KEY`, `JWT_ISSUER` | Token signing and issuer; secret required at least 32 characters, placeholder rejected | verified |
| `ACCESS_TOKEN_EXPIRE_MINUTES`, `REFRESH_TOKEN_EXPIRE_DAYS`, `PASSWORD_RESET_EXPIRE_MINUTES` | Access, refresh, and reset lifetimes; defaults 15, 14, 60 | verified |
| `COOKIE_SECURE` | Optional override for the refresh cookie; secure by default in production/staging | verified |
| `PAYMENTS_PROVIDER` | `manual` for local/test, `stripe` required in production/staging | verified |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_API_BASE_URL` | Stripe server key, webhook signing secret, optional API base override | verified |
| `FRONTEND_URL` | Public web origin for checkout redirects, reset links, and email links; must be https in production/staging | verified |
| `RESERVATION_HOLD_MINUTES` | Unpaid hold lifetime, default 30, clamped to at least 30 | verified |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_FROM`, `SMTP_STARTTLS` | Optional email delivery; empty host logs notifications without secrets; STARTTLS verifies the certificate and production/staging require `SMTP_STARTTLS=true` when host is set | verified |
| `BOOTSTRAP_ADMIN_EMAIL`, `BOOTSTRAP_ADMIN_PASSWORD`, `BOOTSTRAP_ADMIN_NAME` | One-time bootstrap admin command inputs | verified |
| `DEMO_USER_PASSWORD` | Seed password for demo accounts | public demo-only default in `README.md`, override via environment |
| `LOGIN_MAX_ATTEMPTS`, `LOGIN_IP_MAX_ATTEMPTS`, `LOGIN_WINDOW_SECONDS` | Login rate limits | verified |
| `REGISTER_MAX_ATTEMPTS`, `REGISTER_WINDOW_SECONDS` | Register rate limits | verified |
| `PASSWORD_RESET_MAX_ATTEMPTS`, `PASSWORD_RESET_WINDOW_SECONDS` | Forgot-password (IP and hashed email) and reset-password (IP) rate limits; defaults 10 per 900 seconds | verified |
| `TRUSTED_PROXY_IPS` | IP/CIDR allowlist for trusted `X-Forwarded-For` peers; default loopback; Compose adds the Docker bridge | verified |
| `LOG_LEVEL` | JSON log level: DEBUG, INFO, WARNING, ERROR | verified |
| `FLOORFINDER_API_URL` | MCP API base URL, default `http://127.0.0.1:8000` with `/api` prefix normalized | verified |
| `FLOORFINDER_API_TOKEN` | MCP bearer access token, supplied at runtime, never logged | verified |
| `FLOORFINDER_MCP_ALLOW_WRITES` | Enables MCP write tools; default read-only | verified |
| `FLOORFINDER_MCP_TIMEOUT` | MCP request timeout seconds, 1 to 120, default 10 | verified |

`backend/app/config.py` validates secrets, the environment allowlist, Stripe placeholder markers, SMTP STARTTLS, payments configuration, and production/staging rules at startup. Accepted limitations include in-memory rate limits, synchronous Stripe/SMTP calls, lazy expiry, and short-lived access tokens that stay valid until expiry. See [07-memory/known-issues.md](../07-memory/known-issues.md) and [docs/DEPLOYMENT.md](../../docs/DEPLOYMENT.md).

## Related facts

- Endpoints: [api-contract.md](api-contract.md) and [production-api-additions.md](production-api-additions.md). Data: [data-model.md](data-model.md). Security: [authentication-authorization.md](authentication-authorization.md) and [security-policy.md](../00-governance/security-policy.md). Rules: [business-rules.md](../04-project-context/business-rules.md).
- Decisions: [ADR-0001](decisions/ADR-0001-react-fastapi-postgres.md), [ADR-0002](decisions/ADR-0002-jwt-rbac-security.md), [ADR-0003](decisions/ADR-0003-mcp-over-rest.md), [ADR-0005](decisions/ADR-0005-dummy-database-environment.md), [ADR-0006](decisions/ADR-0006-production-hardening.md), [ADR-0007](decisions/ADR-0007-platform-settings.md).
- Production status and evidence: [production-readiness-review.md](../09-artifacts/reviews/production-readiness-review.md), [security-review-v2.md](../09-artifacts/reviews/security-review-v2.md), [code-review-v2.md](../09-artifacts/reviews/code-review-v2.md), [security-review-v3-platform-settings.md](../09-artifacts/reviews/security-review-v3-platform-settings.md), [code-review-v3-platform-settings.md](../09-artifacts/reviews/code-review-v3-platform-settings.md), [platform-settings-remediation.md](../09-artifacts/reviews/platform-settings-remediation.md), [known-issues.md](../07-memory/known-issues.md), [current-state.md](../07-memory/current-state.md).
