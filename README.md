# FloorFinder — authenticated clickable prototype

A presentation-ready prototype for **FloorFinder**, a marketplace that helps shoppers find clearance and in-stock flooring from local stores, compare whole-box pricing, reserve stock online with a 5% deposit, and pick up in store.

Built with a **React + Vite + TypeScript** frontend, a **Python + FastAPI** API, and **PostgreSQL**. The prototype now includes **JWT authentication and role-based access**, **Swagger UI**, an **MCP server** linked to the API, and an **automated Playwright walkthrough**.

> **Project site:** <https://raymikc.github.io/floor-finder/> — visual overview, screenshot gallery, architecture, security, and the [commercial proposal](https://raymikc.github.io/floor-finder/proposal.html).

> **Demo only.** Accounts, deposits, QR codes, and commissions are sample data. Do not reuse the demo password, database roles, or JWT secret in production. See [Production hardening](#production-hardening) before sharing or deploying.

## Preview

| Customer — search | Customer — compare offers |
| --- | --- |
| ![Customer search](docs/screenshots/01-customer-search.png) | ![Compare offers](docs/screenshots/02-customer-offers.png) |

| Login and role selection | Customer — reserve |
| --- | --- |
| ![Login](docs/screenshots/09-login.png) | ![Reserve flooring](docs/screenshots/03-customer-reserve.png) |

| Customer — pickup pass | Retailer — hold and stock |
| --- | --- |
| ![Pickup pass](docs/screenshots/04-customer-reservation.png) | ![Retailer inventory](docs/screenshots/05-retailer-hold.png) |

| Admin — referral earnings | Swagger with OAuth2 |
| --- | --- |
| ![Admin referrals](docs/screenshots/08-admin-referrals.png) | ![Swagger](docs/screenshots/12-swagger-authorized.png) |

All desktop and mobile captures are in [`docs/screenshots`](docs/screenshots), with the full Playwright run in [`ai_support_docs/09-artifacts/walkthrough`](ai_support_docs/09-artifacts/walkthrough).

## What is included

- **Customer flow**
  - Public search by pickup city, flooring type, project area, and waste allowance.
  - Compare only lots that can cover the full order from one store, with price per sq. ft., whole-box total, deposit, balance, and last stock check.
  - Sign in (or register a customer account) to reserve 22 boxes for the sample order, receive a pickup pass with a real QR code and reference `FF-10245`, and cancel to release the hold.
- **Retailer workspace**
  - Scoped to the retailer's assigned store (`Westside Floors — Mississauga` for the demo retailer).
  - See `on hand / held / available`; held boxes are protected from edits and "mark sold out".
  - Simulate scanning a pickup code, confirm the sale, release the hold, and see stock change from `30 / 22 / 8` to `8 / 0 / 8`.
- **Admin workspace**
  - Track reservations, completed sales, pending commission, and earned commission.
  - Commission is recorded **only once**, when the store confirms pickup; repeating the confirmation is idempotent.
  - Only admins can reset the demo data.
- **Authentication and security**
  - OAuth2 password flow issuing short-lived JWT bearer tokens; Argon2 password hashes.
  - Server-side role checks, reservation ownership, retailer store scoping, admin-only reset.
  - Login rate limiting, generic sign-in errors, strong password policy for registration, security headers, CORS allowlist, and guarded React routes.
- **Swagger UI**
  - Interactive docs at `/docs` with an **Authorize** button and usable protected endpoints.
- **MCP server**
  - Secure stdio MCP server that wraps the authenticated REST API with role-aware tools. Read-only by default; write tools are opt-in.
- **Presentation and validation**
  - Demo guide, admin-only reset, responsive desktop/mobile layouts.
  - Automated Playwright walkthrough covering pages, functions, registration, role guards, Swagger OAuth2, and mobile.

## Demo accounts

All demo accounts use the demo-only seed password **`FloorFinder!Demo2026`** unless you override `DEMO_USER_PASSWORD` before the first seed.

| Role | Email | Access |
| --- | --- | --- |
| Customer | `shopper@floorfinder.demo` | Public catalog, reserve/view/cancel own reservations |
| Retailer | `retailer@floorfinder.demo` | Assigned store only: Westside Floors — Mississauga |
| Admin | `admin@floorfinder.demo` | All referrals, commission metrics, admin-only demo reset |

On the login page, **Use email** fills a demo email so you only need to type the demo password. Self-registration on the login page creates a new **customer** account.

> These are intentionally public demo credentials for sample data. Remove or rotate them and set a unique `DEMO_USER_PASSWORD` before any shared or public deployment.

## Quick start

### Option 1 — Docker Compose

Requires Docker with the Compose plugin.

```powershell
$env:JWT_SECRET_KEY = 'replace-with-a-random-string-of-at-least-32-characters'
docker compose up --build
```

- Web app: <http://localhost:8080>
- API docs (Swagger): <http://localhost:8000/docs>
- API health: <http://localhost:8000/api/health>

Compose runs PostgreSQL 17, the API, and an Nginx-served production frontend. `JWT_SECRET_KEY` is required and has no fallback; the command stops with an error when it is missing or shorter than 32 characters. Compose binds the database, API, and web ports to `127.0.0.1` for local demo use. It also sets `ENVIRONMENT=development` and seeds the public demo accounts; see [Production hardening](#production-hardening) before any shared deployment.

### Option 2 — Local development

Requires Node.js 22+, Python 3.12+, and PostgreSQL 15+.

1. Install backend dependencies and create a local env file:

   ```powershell
   cd backend
   python -m venv .venv
   .\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
   Copy-Item ..\.env.example .env
   ```

   Edit `backend/.env` and replace the placeholders with your local database credentials and a random `JWT_SECRET_KEY` (at least 32 characters). `backend/.env` is gitignored; never commit it. Generate a secret with:

   ```powershell
   .\.venv\Scripts\python.exe -c "import secrets; print(secrets.token_urlsafe(48))"
   ```

2. Create and seed the dummy database (example uses local PostgreSQL on port 5434):

   ```powershell
   $env:ADMIN_DATABASE_URL = 'postgresql+psycopg://YOUR_ADMIN_USER:YOUR_PASSWORD@localhost:5434/postgres'
   $env:DATABASE_URL = 'postgresql+psycopg://YOUR_DB_USER:YOUR_PASSWORD@localhost:5434/floorfinder_dummy'
   .\.venv\Scripts\python.exe -m scripts.setup_database
   ```

   The script creates the database if missing, creates tables, and seeds 6 store locations, 12 lots, and 3 demo users. It never prints credentials. Use a separate target name such as `floorfinder_dummy_test` for tests.

3. Start the API from `backend` (it reads `backend/.env`):

   ```powershell
   .\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
   ```

4. Start the web app in another terminal:

   ```powershell
   cd frontend
   npm install
   npm run dev
   ```

   Open <http://localhost:5173>. Vite proxies `/api` to `http://127.0.0.1:8000`.

For the local dummy database used in verification, see [`ai_support_docs/09-artifacts/database/dummy-database-report.md`](ai_support_docs/09-artifacts/database/dummy-database-report.md). Credentials are not stored in the repository.

## Demo walkthrough

The sample order is **Natural Oak** at **Westside Floors — Mississauga**:

- 500 sq. ft. + 10% waste = 550 sq. ft. → `ceil(550 / 25)` = **22 boxes**
- 22 boxes × 25 sq. ft. × **$4.00** = **$2,200 CAD** before tax
- 5% deposit = **$110** → balance paid in store = **$2,090**
- Deposit becomes FloorFinder's commission when the sale is confirmed

1. **Customer — Search (public):** Defaults are Mississauga, Engineered hardwood, 500 sq. ft., 10% waste. Tap **Find flooring**.
2. **Customer — Compare offers (public):** Three lots cover 22 boxes. Open **Natural Oak** — the lowest whole-box total at **$2,200**. The reserve button asks a guest to sign in.
3. **Customer — Sign in and reserve:** Sign in with `shopper@floorfinder.demo` / demo password. Tap **Reserve 22 boxes for $110**. The pickup pass shows a QR code and **FF-10245**.
4. **Retailer — Stock and sales:** Choose **Continue as retailer** and sign in with `retailer@floorfinder.demo`. See **30 on hand / 22 held / 8 available**. Try **Edit quantity** (values below 22 are rejected) or **Mark sold out**. Click **Simulate QR scan**, then **Confirm sale** to see **8 / 0 / 8**.
5. **Admin — Referrals:** Choose **View commission** and sign in with `admin@floorfinder.demo`. FF-10245 moves to **Completed**: **$2,200** sale, **$110** commission earned once.
6. **Reset:** As Admin, open **Demo guide** and use **Reset demo**. Reset restores stock, clears reservations, and signs you out.

A page-by-page, function-by-function guide is in [`ai_support_docs/09-artifacts/walkthrough/walkthrough-guide.md`](ai_support_docs/09-artifacts/walkthrough/walkthrough-guide.md). The automated run is in [`e2e-report.md`](ai_support_docs/09-artifacts/walkthrough/e2e-report.md).

## Security and authentication

### API authentication

- `POST /api/auth/register` creates a customer account with a strong password (10–128 characters with uppercase, lowercase, a number, and a symbol) and returns a bearer token.
- `POST /api/auth/login` uses the OAuth2 password flow (`application/x-www-form-urlencoded`, fields `username` and `password`). Tokens are JWT bearer tokens signed with `JWT_SECRET_KEY`, issuer `JWT_ISSUER`, lifetime `ACCESS_TOKEN_EXPIRE_MINUTES` (default 60).
- `GET /api/auth/me` returns the signed-in user.

### Authorization model

| Capability | Public | Customer | Retailer | Admin |
| --- | --- | --- | --- | --- |
| Search / meta / offer quote | Yes | Yes | Yes | Yes |
| Create reservation | No | Yes | No | No |
| View reservation | No | Own only | Assigned store only | Any |
| Cancel reservation | No | Own only | No | No |
| View store inventory | No | No | Assigned store only | No |
| Edit stock / sold out / confirm sale | No | No | Assigned store only | No |
| Admin referral overview | No | No | No | Yes |
| Demo reset | No | No | No | Yes |

Ownership and store checks happen on the server. Hiding a button in the browser is never treated as authorization.

### Protections implemented

- Argon2 password hashing via `pwdlib`; dummy hash verification for unknown accounts to reduce timing differences.
- Generic login error (`Incorrect email or password.`) and inactive-account handling.
- Atomic in-memory sliding-window rate limits for login (per account and per IP) and registration. Attempts are reserved under one lock before password verification; successful sign-in releases only its own IP attempt and clears the account's failure history, never the shared IP bucket. The limiter bounds key count, evicts stale keys, and hashes account keys.
- Client IP resolution trusts `X-Forwarded-For` only from `TRUSTED_PROXY_IPS` and walks the header right-to-left so a client-supplied prefix cannot spoof the rate-limit key. Nginx overwrites `X-Forwarded-For` with `$remote_addr`.
- Security headers on API and web: `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, `Cache-Control: no-store`, HSTS when HTTPS is detected, and a Content-Security-Policy plus `server_tokens off` in Nginx.
- Explicit CORS allowlist and allowed methods/headers.
- JWT signature, issuer, expiry, and required-claim validation. `JWT_SECRET_KEY` is required in every environment with at least 32 characters; the `.env.example` placeholder and unknown `ENVIRONMENT` values fail startup. `production` and `staging` reject `SEED_DEMO_DATA=true` and disable `/docs`, `/redoc`, `/openapi.json`, and `/api/demo/reset`.
- The demo-only seed password is public for this sample and can be overridden with `DEMO_USER_PASSWORD`; the JWT secret and local database credentials are never committed.
- Frontend token is kept in `sessionStorage` and attached as `Authorization: Bearer`; protected routes redirect to `/login` and unauthorized roles get an access-restricted screen.
- MCP server uses the same bearer token and API RBAC; it never connects to the database directly and does not log tokens.

### Production hardening

Before a real deployment:

- Use HTTPS, terminate TLS at a trusted reverse proxy, and set `ENVIRONMENT=production` with `SEED_DEMO_DATA=false` and a unique random `JWT_SECRET_KEY` (at least 32 characters) from a secret manager. Staging follows the same rules.
- Provision production accounts separately; never seed demo accounts outside local demo use. API docs and demo reset are disabled automatically in production and staging.
- Use a managed PostgreSQL role with least privilege rather than the local `postgres` superuser, and do not publish database or API ports publicly.
- Move rate limiting to a shared store such as Redis, add audit logging and monitoring, and review the Nginx Content-Security-Policy for any third-party assets you add.
- Consider an httpOnly cookie plus CSRF protection as an alternative to `sessionStorage` tokens, and add automated dependency and container scanning. Registration currently returns `409` for an existing email; switch to a non-enumerating verification flow if that matters for launch.

## Swagger UI

Start the API in development or test mode and open <http://localhost:8000/docs> (ReDoc at `/redoc`). Swagger, ReDoc, and the OpenAPI schema are disabled when `ENVIRONMENT` is `production` or `staging`.

1. Click **Authorize**.
2. Enter a demo account email (for example `admin@floorfinder.demo`) and the demo password.
3. Click **Authorize**, then **Close**.
4. Expand an endpoint such as `GET /api/admin/overview`, click **Execute**, and inspect the `200` response.

All protected operations show a lock icon and use the OAuth2 password security scheme. Public catalog endpoints remain usable without authorizing.

## MCP server

The MCP server lives in [`mcp_server`](mcp_server) and wraps the live REST API over stdio. It is independent of the web frontend and never bypasses API authentication.

```powershell
cd mcp_server
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.\.venv\Scripts\python.exe -m pytest -q
```

Environment variables:

| Variable | Purpose |
| --- | --- |
| `FLOORFINDER_API_URL` | API origin or `/api` base, default `http://127.0.0.1:8000` |
| `FLOORFINDER_API_TOKEN` | Bearer token from `/api/auth/login`; required for authenticated tools |
| `FLOORFINDER_MCP_ALLOW_WRITES` | `0` (default, read-only) or `1` to register write tools |
| `FLOORFINDER_MCP_TIMEOUT` | Request timeout in seconds, default 10 |

- **Read-only tools (always available):** `get_meta`, `search_offers`, `get_offer`, `get_my_profile`, `get_reservation`, `get_retailer_locations`, `get_retailer_inventory`, `get_admin_overview`.
- **Write tools (only when `FLOORFINDER_MCP_ALLOW_WRITES=1`):** `create_reservation`, `cancel_reservation`, `update_stock`, `mark_sold_out`, `confirm_sale`, `reset_demo`.
- `.vscode/mcp.json` links the server to VS Code using `mcp_server/.venv/Scripts/python.exe` and prompts for a bearer token at runtime; no token is committed.

See [`mcp_server/README.md`](mcp_server/README.md) for setup details and tool schemas. A live integration smoke test (`mcp_server/scripts/live_smoke.py`) verifies guest, customer, retailer, and admin tool calls against the running API; its report is in [`mcp-integration-report.md`](ai_support_docs/09-artifacts/walkthrough/mcp-integration-report.md).

## Tests and validation

### Backend tests (PostgreSQL)

```powershell
cd backend
$env:TEST_DATABASE_URL = 'postgresql+psycopg://YOUR_USER:YOUR_PASSWORD@localhost:5434/floorfinder_dummy_test'
.\.venv\Scripts\python.exe -m pytest -q
```

**Verified:** 44 tests pass against PostgreSQL 17 and are safe to rerun against the same test database. The suite covers pricing and box math, search, reservation references, hold protection, stock edits, sold-out behavior, sale confirmation, cancellation, commission idempotency, admin totals, reset, and authentication/security (OAuth2 OpenAPI scheme, login/register/me, token expiry, RBAC, ownership, store scoping, cross-store confirmation, rate limiting under concurrency, proxy IP resolution, config fail-closed validation, security headers).

### Frontend build

```powershell
cd frontend
npm run build
```

**Verified:** TypeScript check and production Vite build pass.

### MCP tests and live smoke

```powershell
cd mcp_server
.\.venv\Scripts\python.exe -m pytest -q
# With the API running and mcp_server/.venv configured:
.\.venv\Scripts\python.exe scripts\live_smoke.py
```

**Verified:** 135 MCP unit/stdio tests pass; 19/19 live MCP-to-API checks pass.

### Playwright walkthrough

```powershell
cd e2e
npm install
npm run walkthrough
```

The script launches the API and Vite (when their ports are free), launches system Chrome via `playwright-core`, walks the sample flow page by page and function by function, covers Swagger OAuth2 execution, repeats the key flow at mobile width, and writes reports and screenshots to `ai_support_docs/09-artifacts/walkthrough/`.

**Verified:** 64/64 checks pass on desktop and mobile with no browser console errors. See [`e2e-report.md`](ai_support_docs/09-artifacts/walkthrough/e2e-report.md).

## Architecture

```text
Browser (React + Vite + TypeScript)
        │  /api (JWT bearer + OAuth2 login)
        ▼
FastAPI + SQLAlchemy  +  Swagger UI / OpenAPI
        │
        ├── PostgreSQL (users, store_locations, flooring_lots, reservations, demo_sequences)
        │
MCP client ──stdio──► mcp_server (FloorFinder MCP) ──HTTP + bearer──► FastAPI
```

### Project layout

```text
backend/
  app/
    main.py            FastAPI app, security headers, CORS, OpenAPI tags, lifespan
    config.py          settings (DATABASE_URL, JWT, CORS, demo password, limits)
    database.py        engine, session, metadata
    models.py          StoreLocation, FlooringLot, User, Reservation, DemoSequence
    schemas.py         Pydantic request/response models
    security.py        Argon2 hashing, JWT creation/decoding
    auth_deps.py       OAuth2 bearer scheme, current user, role guards
    rate_limit.py      sliding-window login/register limiter (in-memory)
    seed_data.py       sample stores, lots, prices, stock, demo account definitions
    services.py        search, reservations, stock, sales, admin, reset, seed
    routers/           auth, customer, retailer, admin, demo
  scripts/
    setup_database.py  create DB if missing, create tables, seed, print counts
  tests/               pytest suite (44 tests)
frontend/
  src/
    pages/             Search, Offers, OfferDetail, Reservation, Login, Retailer, Admin
    components/        AppShell, RequireRole, DemoGuide, Modal, Toast, StatusBadge, Logo
    lib/               api client, auth context, formatting, search params, outlet
    styles.css         responsive design system
  public/images/flooring/   sample flooring photos
mcp_server/
  floorfinder_mcp/     config, httpx API client, MCP stdio server
  tests/               135 unit and stdio tests
  scripts/live_smoke.py  live MCP-to-API integration check
  README.md
e2e/
  walkthrough.mjs      Playwright desktop + Swagger + mobile walkthrough
  README.md
ai_support_docs/       ICM governance, agents, workflows, memory, tasks, artifacts
.github/
  copilot-instructions.md   thin pointer to ICM entry point
  agents/              Overseer and subagent wrappers
AGENTS.md              repository entry point for all agents
docs/
  index.html           GitHub Pages project site
  proposal.html        rendered proposal page for the site
  PROPOSAL.md          commercial estimates for the client
  screenshots/         presentation captures
  assets/              site CSS, JavaScript, fonts, and favicon
  .nojekyll            disable Jekyll processing on GitHub Pages
docker-compose.yml     PostgreSQL + API + web
```

### API overview

| Method | Endpoint | Access | Purpose |
| --- | --- | --- | --- |
| `POST` | `/api/auth/register` | Public | Register a customer account; returns bearer token |
| `POST` | `/api/auth/login` | Public | OAuth2 password login; returns bearer token |
| `GET` | `/api/auth/me` | Authenticated | Current user profile and assigned location |
| `GET` | `/api/meta` | Public | Cities, flooring types, waste options, box size, deposit rate |
| `GET` | `/api/offers/search` | Public | Search lots by city/type/area/waste and sort |
| `GET` | `/api/offers/{id}` | Public | Quote one lot for a project |
| `POST` | `/api/reservations` | Customer | Reserve boxes; returns reference and QR code |
| `GET` | `/api/reservations/{reference}` | Owner / assigned retailer / Admin | Pickup pass and reservation status |
| `POST` | `/api/reservations/{reference}/cancel` | Customer owner | Cancel an active reservation |
| `GET` | `/api/retailer/locations` | Retailer | The assigned store location |
| `GET` | `/api/retailer/locations/{id}/inventory` | Retailer (assigned store) | Lots, stock counts, reservations for a branch |
| `PUT` | `/api/retailer/lots/{id}/stock` | Retailer (assigned store) | Edit boxes on hand (never below held) |
| `POST` | `/api/retailer/lots/{id}/sold-out` | Retailer (assigned store) | Drop available stock to zero while protecting holds |
| `POST` | `/api/retailer/reservations/{reference}/confirm` | Retailer (assigned store) | Complete sale (idempotent) and release hold |
| `GET` | `/api/admin/overview` | Admin | Metrics and referral ledger |
| `POST` | `/api/demo/reset` | Admin | Restore sample data and clear reservations (registered only when `SEED_DEMO_DATA=true`) |
| `GET` | `/api/health` | Public | Health check |

### Business rules

- Box coverage is **25 sq. ft. per box**; boxes needed = `ceil(area × (1 + waste/100) / 25)`.
- Whole-box total = boxes × 25 × price per sq. ft.; deposit = 5% (rounded half-up to cents); balance = total − deposit.
- Available = on hand − boxes held by `reserved` reservations.
- Search only returns lots with available ≥ boxes needed for the entire project.
- Retailer quantity updates are rejected if they would drop on hand below held boxes.
- Confirming a sale decrements on-hand stock, sets the reservation to `completed`, records the deposit as commission once, and is safe to call again. Cancelled reservations cannot be completed.
- Retailers can only read or mutate data for their assigned store. Customers can only view or cancel their own reservations.

## AI agent workflow (ICM)

This repository uses the Interpretable Context Methodology. Future agents should start at [`AGENTS.md`](AGENTS.md) or directly at [`ai_support_docs/AGENTS.md`](ai_support_docs/AGENTS.md), then route through [`ai_support_docs/INDEX.md`](ai_support_docs/INDEX.md).

- **Overseer agent:** [`.github/agents/overseer.agent.md`](.github/agents/overseer.agent.md) and [`ai_support_docs/02-agents/overseer.md`](ai_support_docs/02-agents/overseer.md)
- **Subagent definitions:** [`ai_support_docs/02-agents/roster.md`](ai_support_docs/02-agents/roster.md) and `.github/agents/`
- **Current verified state:** [`ai_support_docs/07-memory/current-state.md`](ai_support_docs/07-memory/current-state.md)
- **Task board and review log:** [`ai_support_docs/08-tasks/`](ai_support_docs/08-tasks)
- **Artifacts:** [`ai_support_docs/09-artifacts/README.md`](ai_support_docs/09-artifacts/README.md)

## Out of scope for this prototype

- Real payments, deposit capture, refunds, and retailer payouts.
- Real QR scanning at a store.
- Live store inventory or POS integrations.
- Email/SMS notifications, tax calculation, delivery, and returns.
- Production deployment hardening, managed secrets, observability, and database migrations. The schema is created from SQLAlchemy metadata; no Alembic migration history exists yet.
- Production-grade authentication lifecycle (email verification, password reset, refresh token rotation, MFA, shared rate-limit store, account lockout).

The commercial estimate for a production build is in [`docs/PROPOSAL.md`](docs/PROPOSAL.md).

## Notes

- Flooring photos were cropped from the client-provided `FloorFinder_Demo.html` and are used only for this demo. Replace them with licensed store photography before launch.
- Currency is CAD before tax; all figures in the UI and API are sample data.
- The local dummy database (`floorfinder_dummy`) and test database (`floorfinder_dummy_test`) live on the local PostgreSQL instance at port 5434. Credentials are supplied through gitignored environment files and are not documented in this repository.
