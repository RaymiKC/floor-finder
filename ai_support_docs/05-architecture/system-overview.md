# System overview

## Stack (`verified` baseline unless marked)

| Layer | Technology | Notes |
| --- | --- | --- |
| Frontend | React 19, Vite 8, TypeScript 5.9, React Router 7, lucide-react, Fraunces and Manrope fonts | `frontend/`, build with `npm run build` |
| Backend | FastAPI 0.168, SQLAlchemy 2.0, psycopg 3.3, Pydantic settings, segno QR | `backend/app/`, run with uvicorn |
| Auth (`verified`) | PyJWT 2.15, pwdlib with Argon2, email-validator, python-multipart | `backend/app/security.py`, `auth_deps.py`, `rate_limit.py`, `routers/auth.py` |
| Database | PostgreSQL 17 alpine in Compose, seed on startup when `SEED_DEMO_DATA=true` | Tables in [data-model.md](data-model.md) |
| Dummy database (`verified`) | PostgreSQL 17 on localhost port 5434 | `floorfinder_dummy` and `floorfinder_dummy_test`; credentials via env vars only |
| MCP server (`verified`) | Separate workspace `mcp_server/`, stdio server with `mcp==2.4.1`, `httpx==0.29.0` | 135 tests and 19/19 live checks; design in [mcp-server.md](mcp-server.md) |
| Tests (`verified`) | pytest 9, httpx, TestClient, playwright-core 1.66 | 44 backend tests, 135 MCP tests, 19 live MCP checks, 64 Playwright checks |

## Runtime topology

```text
Browser (React SPA)
    |  /api  (Vite proxy in dev, nginx in Compose)
    v
FastAPI API (localhost:8000)
    |  Bearer JWT for protected routes
    v
PostgreSQL (Compose: 5432; dummy: 5434; tests: TEST_DATABASE_URL)

MCP client -> MCP server (bearer token) -> authenticated REST API -> PostgreSQL
```

- Compose services: `db` (5432), `api` (8000), `web` (8080), all bound to `127.0.0.1`. The API waits for a healthy database, creates tables, and seeds sample data when `SEED_DEMO_DATA=true`. Compose requires `JWT_SECRET_KEY` and trusts the Docker bridge network as a proxy for `X-Forwarded-For`.
- Nginx proxies `/api/` to the API, overwrites `X-Forwarded-For` with `$remote_addr`, adds a Content-Security-Policy, `nosniff`, frame denial, referrer and permissions policies, and HSTS on HTTPS.
- Local development: API on 8000, Vite on 5173 proxies `/api` to `http://127.0.0.1:8000`.
- API docs: `/docs`, `/redoc`, `/openapi.json` in development and test; disabled in production and staging. Health: `GET /api/health`.
- Frontend API base defaults to `/api`, or `VITE_API_BASE_URL` when set.

## Repository layout

```text
backend/
  app/
    main.py          FastAPI app, CORS, security headers, error handler, startup seed
    config.py        settings from env and .env
    database.py      engine, session, metadata, init_db
    models.py        StoreLocation, FlooringLot, Reservation, DemoSequence, User
    schemas.py       Pydantic request and response models
    seed_data.py     sample locations, lots, products, demo users
    services.py      quote math, search, reservations, stock, sales, admin, reset, seed
    security.py      password hashing, JWT create and decode
    auth_deps.py     current user and role dependencies
    rate_limit.py    atomic bounded in-memory attempt limiter for auth endpoints
    routers/         customer, retailer, admin, demo, auth
  scripts/
    setup_database.py  create and seed a target database from env URLs
  tests/             pytest suite (44 tests)
frontend/
  src/
    pages/           Search, Offers, OfferDetail, Reservation, Retailer, Admin, Login
    components/      AppShell, DemoGuide, Modal, Toast, StatusBadge, Logo, AsyncState, RequireRole
    lib/             api client, auth context, formatting, search params, outlet context
    styles.css       responsive design system
mcp_server/          MCP adapter workspace
  floorfinder_mcp/   config.py, client.py, server.py
  tests/             135 unit and stdio tests in 4 test files
  scripts/live_smoke.py  live MCP-to-API integration check
e2e/                 Playwright walkthrough (64 checks) and README
docs/                PROPOSAL.md, screenshots/
ai_support_docs/     this ICM tree
docker-compose.yml   PostgreSQL + API + web (loopback ports, required JWT secret)
.env.example         env variable names and placeholders
```

## Conventions

- Routers stay thin. Domain logic and transactions live in `backend/app/services.py`.
- Errors from `ServiceError` return `{"detail": ..., "code": ...}` with a matching status. Validation errors use FastAPI 422.
- Stock and reservation writes lock rows inside `_write_transaction(db)`; an auth dependency may already have opened the request transaction, so services avoid nested `db.begin()`.
- Frontend keeps API calls in `frontend/src/lib/api.ts` and shared types in `frontend/src/types.ts`. No global state library.
- UI states use `AsyncState` and `Toast`. Styles are centralized in `frontend/src/styles.css`.

## Environment variable names

Never write values or credentials into this repo's docs. Environment variable names:

| Name | Purpose | Status |
| --- | --- | --- |
| `DATABASE_URL` | API database connection | verified |
| `TEST_DATABASE_URL` | Test database for pytest | verified |
| `CORS_ORIGINS` | Comma-separated allowed origins | verified |
| `VITE_API_BASE_URL` | Optional frontend API base | verified |
| `TARGET_DATABASE_URL`, `ADMIN_DATABASE_URL` | Target and admin URLs for `setup_database.py` | verified |
| `ENVIRONMENT` | `development`, `test`, `production`, or `staging`; unknown values fail startup | verified |
| `SEED_DEMO_DATA` | Seeds sample data and demo accounts; must be `false` in production/staging | verified |
| `JWT_SECRET_KEY`, `JWT_ISSUER`, `ACCESS_TOKEN_EXPIRE_MINUTES` | Token signing and lifetime; secret required at least 32 characters | verified |
| `DEMO_USER_PASSWORD` | Seed password for demo accounts | public demo-only default in `README.md`, override via environment |
| `LOGIN_MAX_ATTEMPTS`, `LOGIN_IP_MAX_ATTEMPTS`, `LOGIN_WINDOW_SECONDS` | Login rate limits | verified |
| `REGISTER_MAX_ATTEMPTS`, `REGISTER_WINDOW_SECONDS` | Register rate limits | verified |
| `TRUSTED_PROXY_IPS` | IP/CIDR allowlist for trusted `X-Forwarded-For` peers; default loopback | verified |
| `FLOORFINDER_API_URL` | MCP API base URL, default `http://127.0.0.1:8000` with `/api` prefix normalized | verified |
| `FLOORFINDER_API_TOKEN` | MCP bearer token, supplied at runtime, never logged | verified |
| `FLOORFINDER_MCP_ALLOW_WRITES` | Enables MCP write tools; default read-only | verified |
| `FLOORFINDER_MCP_TIMEOUT` | MCP request timeout seconds, 1 to 120, default 10 | verified |

`backend/app/config.py` has no fallback for `JWT_SECRET_KEY`; startup validates it, the environment allowlist, and production/staging demo-seed rules. The demo-only seed password is public for this sample; never copy real secrets into docs, tests, reports, or handoffs. See [07-memory/known-issues.md](../07-memory/known-issues.md).

## Related facts

- Endpoints: [api-contract.md](api-contract.md). Data: [data-model.md](data-model.md). Security: [authentication-authorization.md](authentication-authorization.md) and [security-policy.md](../00-governance/security-policy.md).
- Decisions: [ADR-0001](decisions/ADR-0001-react-fastapi-postgres.md), [ADR-0002](decisions/ADR-0002-jwt-rbac-security.md), [ADR-0003](decisions/ADR-0003-mcp-over-rest.md), [ADR-0005](decisions/ADR-0005-dummy-database-environment.md).
