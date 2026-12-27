# FloorFinder - local flooring marketplace

FloorFinder is a marketplace web app that helps shoppers find clearance and in-stock flooring from local stores, compare whole-box pricing, reserve the exact quantity with a 5% deposit, and pick up in store with a one-time pickup code. Stores manage their own catalogue and confirm pickups. FloorFinder admins manage stores, retailer and admin accounts, the commission ledger, exports, and refunds.

Built with a **React + Vite + TypeScript** frontend, a **Python + FastAPI** API, **PostgreSQL 17**, **Alembic** migrations, **Docker Compose**, a **GitHub Actions CI workflow**, a **Swagger UI**, an **MCP server** over the authenticated REST API, and an **automated Playwright walkthrough**.

> **Project site:** <https://raymikc.github.io/floor-finder/> with a visual overview, refreshed production screenshot gallery, architecture, security, verified test evidence, and the [commercial proposal](https://raymikc.github.io/floor-finder/proposal.html). `docs/robots.txt` and `docs/sitemap.xml` are included.

> **Production status (verified 2026-12-27 UTC, final W-10 evidence):** the app includes real deposit payments through Stripe Checkout, rotating refresh sessions, pickup-code verification, retailer catalogue management, admin management tabs, a platform-administrator settings panel with encrypted write-only provider secrets and audit history, public store and trust pages, transactional email with a safe log fallback, Alembic migrations (`0001_initial_schema`, `0002_platform_settings`), fail-closed production config, structured logs, readiness checks, and a single-host production compose file. See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md). Final verified evidence: **112 backend tests**, **136 MCP tests**, passing frontend production build, **live MCP smoke PASSED 19/19**, and production Playwright e2e **PASSED 290/290 with 45 screenshots** (generated 2026-12-27T02:21:47.344Z, Chrome 159, 143.2 s, 0 unexpected console/page errors). Security review v2 final verdict is **PASS** and code review v2 is accepted with follow-ups; platform settings security review v3 final verdict is **PASS** (all 3 LOW findings addressed) and code review v3 is **accept with follow-ups** (SF1-SF4 fixed). Step-up re-authentication is an accepted follow-up ([KI-049](ai_support_docs/07-memory/known-issues.md)). Live Stripe and SMTP delivery require operator credentials and were not exercised in this workspace. Remaining accepted limitations are tracked in [Known issues](ai_support_docs/07-memory/known-issues.md).

> **Demo data is local only.** Sample accounts, stores, lots, prices, and the public demo password exist only when `SEED_DEMO_DATA=true` in development. Production and staging reject demo seeding. Never reuse the demo password, local database password, or placeholder JWT secret in a real deployment.

## Preview

| Customer - home and search | Customer - compare offers |
| --- | --- |
| ![Customer home](docs/screenshots/customer-home.png) | ![Compare offers](docs/screenshots/customer-offers.png) |

| Public store directory | Customer - pickup code and QR pass |
| --- | --- |
| ![Store directory](docs/screenshots/stores-directory.png) | ![Pickup pass](docs/screenshots/customer-reservation-pickup-code.png) |

| Customer - My reservations | Retailer - pickups |
| --- | --- |
| ![My reservations](docs/screenshots/customer-my-reservations.png) | ![Retailer pickups](docs/screenshots/retailer-pickups.png) |

| Retailer - catalogue | Retailer - pickup confirmed |
| --- | --- |
| ![Retailer catalogue](docs/screenshots/retailer-catalogue.png) | ![Pickup confirmed](docs/screenshots/retailer-pickup-confirmed.png) |

| Admin - overview | Admin - ledger |
| --- | --- |
| ![Admin overview](docs/screenshots/admin-overview.png) | ![Admin ledger](docs/screenshots/admin-ledger.png) |

| Customer - account | Forgot password |
| --- | --- |
| ![Customer account](docs/screenshots/customer-account.png) | ![Forgot password](docs/screenshots/forgot-password.png) |

| Admin - platform settings | Mobile - platform settings |
| --- | --- |
| ![Admin platform settings](docs/screenshots/platform-settings.png) | ![Mobile platform settings](docs/screenshots/mobile-platform-settings.png) |

The captures above come from the final production walkthrough. The site refresh includes 37 curated desktop and mobile screenshots in [`docs/screenshots`](docs/screenshots); the full 45-file set and reports are in [`ai_support_docs/09-artifacts/walkthrough`](ai_support_docs/09-artifacts/walkthrough).

## What is included

- **Shopper experience**
  - Public search by pickup city, flooring type, project area, and waste allowance.
  - Compare only lots that can cover the full order from one store, with price per sq. ft., whole-box total, deposit, balance, and last stock check.
  - Public store directory and store detail pages with address, phone, hours, description, and active lots.
  - Register or sign in, reserve the exact boxes, and see a pickup pass with an 8-character pickup code, a QR code, the reference, and payment state.
  - Pay the 5% deposit through Stripe Checkout when `PAYMENTS_PROVIDER=stripe`. Local and test runs use the manual provider and clearly label the deposit as due in store.
  - My reservations with All / Active / Past filters, payment retry, cancellation with refund states, and an account page for name and phone.
  - Forgot password and reset password pages, including single-use reset links.
  - Public pages for How it works, For stores, FAQ, Contact, Terms, and Privacy.
  - Mobile-first navigation with a drawer for guests, a bottom tab bar for customers, a skip link, focus handling, 44 px targets, and 16 px inputs.
- **Retailer workspace**
  - Scoped to the retailer's assigned store (`Westside Floors - Mississauga` for the demo retailer).
  - Tabs for Pickups, Catalogue, and Store profile.
  - Confirm a pickup by entering the customer's 8-character pickup code. Confirmation works only for a paid or in-store-deposit reservation at the retailer's store, is idempotent, and records commission once.
  - Add, edit, and deactivate lots; CSV-import lots (required headers: `name`, `flooring_type`, `price_per_sqft`, `sqft_per_box`, `on_hand_boxes`, `deal_tag`, `image_url`; optional: `description`, `sku`, `slug`; max 1 MB).
  - Stock edits and sold out never drop on hand below held boxes. Deactivation is blocked while active holds exist.
  - Retailer API responses omit pickup codes and QR data.
- **Admin workspace**
  - Tabs for Overview, Stores, Accounts, Ledger, plus a **Platform settings** tab visible only to platform administrators (`is_platform_admin=true`).
  - Metrics for reservations, active holds, completed sales, commission earned, and pending commission.
  - Ledger filters by status, payment status, and store, plus CSV export and deposit refunds.
  - Create and edit stores (including hours, description, and active state) and create or update retailer and admin accounts. The Accounts tab shows a Platform admin badge and, for platform admins, a platform-administrator checkbox with self-protection; regular admins cannot modify, reset, deactivate, or demote a platform-admin account (`403 platform_admin_protected`).
  - Platform settings controls payments provider, Stripe secret and webhook secrets (write-only), public web URL, reservation hold minutes (30-1440), SMTP host/port/username/password/from/STARTTLS, login/registration/password-reset rate limits (login 1-50 per account, 1-500 per IP, windows 60-86400 s, register/reset 1-100), and log level. Provider secrets are encrypted at rest, never returned by the API or echoed in validation errors, and never written to audit history; secrets can be cleared back to environment values. Setting a non-secret field back to its environment value clears the stored override (`cleared` audit action).
  - Platform settings saves are lock-serialized and validated with the same fail-closed security rules (including production/staging `frontend_url` matching an allowed `CORS_ORIGINS` origin), apply immediately in-process on the single API instance, re-validate after commit, and record audit rows with key, action, actor, and time only. If any stored row fails to decrypt or parse, all overrides fall back to environment defaults, GET reports `ignored_keys`, and PATCH returns `409 platform_settings_degraded` until every ignored key is repaired or cleared. Database URL, JWT secret, environment, seed flag, CORS origins, and trusted proxy IPs remain environment-managed. Step-up re-authentication for sensitive changes is an accepted follow-up (`KI-049`).
  - Self-deactivation, self-demotion, removing your own platform-admin flag, and removing the last active admin or last active platform admin are rejected. Password, role, or active-state changes revoke the user's refresh sessions.
- **Payments, notifications, and operations**
  - Stripe Checkout sessions created by direct `httpx` calls to the Stripe API, with a signed webhook at `POST /api/payments/stripe/webhook` using raw-body HMAC-SHA256 verification.
  - Reservation states `pending_payment`, `reserved`, `completed`, `cancelled`, and `expired`; payment states `unpaid`, `paid`, `refund_pending`, `refunded`, `not_required`, and `failed`.
  - Email notifications through SMTP when configured, otherwise structured log entries with masked recipient and no token or password values. Events: hold created (manual), deposit paid, cancellation, pickup confirmed, password reset.
  - Alembic migrations `0001_initial_schema` and `0002_platform_settings` (platform admin flag, settings store, audit table; active existing admins are promoted, inactive admins are not), fail-closed production config, structured JSON request logs with `X-Request-ID`, `/api/health` and `/api/ready`, and a one-time bootstrap admin script that creates a platform administrator.
- **Swagger UI**
  - Interactive docs at `/docs` (ReDoc at `/redoc`) in development and test, with an **Authorize** button and usable protected endpoints. All API docs are disabled when `ENVIRONMENT` is `production` or `staging`.
- **MCP server**
  - Secure stdio MCP server that wraps the authenticated REST API with role-aware tools. Read-only by default; write tools are opt-in. Platform settings endpoints are admin UI/API only and are not exposed as MCP tools.
- **Testing, CI, and deployment**
  - Backend pytest suite (112 tests), MCP pytest suite (136 tests), frontend production build, Playwright walkthrough (290/290 checks, 45 screenshots), live MCP smoke (19/19), GitHub Actions CI with PostgreSQL 17, and a production Compose runbook with healthchecks and log rotation.

## Demo accounts

All demo accounts use the demo-only seed password **`FloorFinder!Demo2026`** unless you override `DEMO_USER_PASSWORD` before the first seed.

| Role | Email | Access |
| --- | --- | --- |
| Customer | `shopper@floorfinder.demo` | Public pages, reserve/view/pay/cancel own reservations, My reservations, account profile |
| Retailer | `retailer@floorfinder.demo` | Assigned store only: Westside Floors - Mississauga; pickups, catalogue, store profile |
| Admin | `admin@floorfinder.demo` | All stores, accounts, ledger, refunds, metrics, platform settings (demo admin is a platform admin), demo reset (demo mode only) |

In demo mode, the sign-in page fills a demo email for you. Self-registration on the login or register page creates a new **customer** account. The demo role switcher, demo guide, and demo reset appear only when the frontend is built or served with `VITE_DEMO_MODE=true`.

> These are intentionally public demo credentials for local sample data. Production and staging reject `SEED_DEMO_DATA=true` and never seed these accounts. Provision real accounts with `python -m scripts.bootstrap_admin` and the admin screens.

## Quick start

### Option 1 - Local Docker Compose (demo)

Requires Docker with the Compose plugin.

```powershell
$env:JWT_SECRET_KEY = 'replace-with-a-random-string-of-at-least-32-characters'
docker compose up --build
```

- Web app: <http://localhost:8080>
- API docs (Swagger): <http://localhost:8000/docs>
- API health: <http://localhost:8000/api/health>
- API readiness: <http://localhost:8000/api/ready>

Compose runs PostgreSQL 17, the API, and an Nginx-served frontend. The backend image runs `alembic upgrade head` before uvicorn and seeds demo data because `ENVIRONMENT=development` and `SEED_DEMO_DATA=true`. `JWT_SECRET_KEY` is required and has no fallback; the command stops when it is missing or shorter than 32 characters. Compose binds the database, API, and web ports to `127.0.0.1`, uses `PAYMENTS_PROVIDER=manual` (deposit collected in store), builds the web app with `VITE_DEMO_MODE=true`, and trusts the Docker bridge network for forwarded client IPs. For any shared deployment use the production stack in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

### Option 2 - Local development

Requires Node.js 22+, Python 3.12+, and PostgreSQL 15+ (PostgreSQL 17 was used for verification).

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

2. Create and seed the local database (example uses local PostgreSQL on port 5434):

   ```powershell
   $env:ADMIN_DATABASE_URL = 'postgresql+psycopg://YOUR_ADMIN_USER:YOUR_PASSWORD@localhost:5434/postgres'
   $env:DATABASE_URL = 'postgresql+psycopg://YOUR_DB_USER:YOUR_PASSWORD@localhost:5434/floorfinder_dummy'
   .\.venv\Scripts\python.exe -m scripts.setup_database
   ```

   The script creates the database if missing, creates the schema, and seeds 6 store locations, 12 lots, and 3 demo users. It never prints credentials. Use a separate target name such as `floorfinder_dummy_test` for tests. To mirror production migrations on a fresh database, create the database first, run `.\.venv\Scripts\python.exe -m alembic upgrade head`, and then seed with `python -m scripts.setup_database --skip-create`.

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

   Open <http://localhost:5173>. Vite proxies `/api` to `http://127.0.0.1:8000`. Vite development reads `frontend/.env.development`, which sets `VITE_DEMO_MODE=true` so the demo switcher and demo guide are available. A plain `npm run build` defaults `VITE_DEMO_MODE` to `false`.

For the local dummy database used in verification, see [`ai_support_docs/09-artifacts/database/dummy-database-report.md`](ai_support_docs/09-artifacts/database/dummy-database-report.md). Credentials are not stored in the repository.

### Option 3 - Production deployment

Read the full runbook in [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md). In short, on a single Linux host behind an HTTPS reverse proxy:

1. Copy `.env.production.example` to `.env.production`, set permissions to `600`, and replace every `CHANGE_ME` placeholder. Production requires `ENVIRONMENT=production`, `SEED_DEMO_DATA=false`, `PAYMENTS_PROVIDER=stripe`, Stripe keys and webhook secret, an HTTPS `FRONTEND_URL`, explicit non-wildcard `CORS_ORIGINS`, and a strong `JWT_SECRET_KEY`.
2. Start `docker compose --env-file .env.production -f docker-compose.prod.yml up -d --build`. PostgreSQL and the API stay on the internal Compose network; only the web container publishes `WEB_PORT` (default `8080`) for the TLS proxy.
3. Create the first admin with `docker compose run --rm api python -m scripts.bootstrap_admin` using one-time `BOOTSTRAP_ADMIN_*` values passed inline. The bootstrap account is a platform administrator.
4. Register the Stripe webhook at `https://<your-domain>/api/payments/stripe/webhook` for `checkout.session.completed` and `checkout.session.expired`.
5. Configure SMTP if you want real email delivery; otherwise notifications are logged without secrets. Platform administrators can also review or override editable runtime settings in Admin > Platform settings; environment variables remain the source of defaults and manage database URL, JWT secret, environment, seed flag, CORS origins, and trusted proxy IPs.
6. Verify `/api/health` and `/api/ready`, then create stores and retailer accounts from the admin screens. Active existing admins become platform admins when migration `0002_platform_settings` runs (inactive admin rows are not promoted); regular admin accounts created later default to non-platform and only platform admins can grant the flag.

## Demo walkthrough

The sample order is **Natural Oak** at **Westside Floors - Mississauga**:

- 500 sq. ft. + 10% waste = 550 sq. ft. -> `ceil(550 / 25)` = **22 boxes**
- 22 boxes x 25 sq. ft. x **$4.00** = **$2,200 CAD** before tax
- 5% deposit = **$110** -> balance paid in store = **$2,090**
- Deposit becomes FloorFinder's commission when the sale is confirmed

1. **Shopper - Search (public):** Defaults are Mississauga, Engineered hardwood, 500 sq. ft., 10% waste. Tap **Find flooring**.
2. **Shopper - Compare offers (public):** Three lots cover 22 boxes. Open **Natural Oak**, the lowest whole-box total at **$2,200**. Reserving asks a guest to sign in. Public **Stores** and store pages are reachable from the header.
3. **Shopper - Sign in and reserve:** Sign in with `shopper@floorfinder.demo` and the demo password, then tap **Reserve 22 boxes for $110**. The pickup pass shows reference **FF-10245**, a random 8-character **pickup code**, and a QR code whose payload is `floorfinder-pickup:FF-10245:<pickup_code>`. In local manual-payment mode the reservation is **Reserved** with **deposit due in store** and the pickup code is available immediately. In Stripe mode the reservation starts **Pending payment** with an unpaid hold, redirects to Stripe Checkout, and the pickup code unlocks after the signed webhook confirms payment.
4. **Retailer - Pickups and stock:** Sign in with `retailer@floorfinder.demo`. On the **Pickups** tab enter the customer's 8-character pickup code and confirm the pickup. The sale completes, stock moves from **30 on hand / 22 held / 8 available** to **8 / 0 / 8**, and the commission is recorded once. Repeating the confirmation is idempotent. On the **Catalogue** tab you can add, edit, deactivate, or CSV-import lots; stock edits below the held boxes and deactivation with active holds are rejected. **Store profile** shows the public store page.
5. **Admin - Ledger and management:** Sign in with `admin@floorfinder.demo`. **Overview** shows metrics; **Ledger** shows FF-10245 as **Completed** with a **$2,200** sale and **$110** commission earned once, supports filters and CSV export, and can refund a paid reservation. **Stores** and **Accounts** tabs create and edit stores and retailer or admin accounts. The demo admin is a platform administrator, so the **Platform settings** tab is also visible for the audited runtime controls.
6. **Account and reservation history:** As the customer, open **My reservations** to filter All / Active / Past, retry a pending payment, view the pickup code, or cancel. In Stripe mode cancelling a paid hold refunds the deposit and shows `refunded` or `refund_pending`.
7. **Reset (demo mode only):** As Admin, open **Demo guide** and use **Reset demo**. Reset restores the seeded lot stock, clears reservations, resets the next reference to `FF-10245`, and signs you out. Production and staging do not register this route.

A page-by-page, function-by-function production-flow guide is in [`ai_support_docs/09-artifacts/walkthrough/walkthrough-guide.md`](ai_support_docs/09-artifacts/walkthrough/walkthrough-guide.md) and [`walkthrough-guide-admin-and-api.md`](ai_support_docs/09-artifacts/walkthrough/walkthrough-guide-admin-and-api.md). The production-flow browser report at [`e2e-report.md`](ai_support_docs/09-artifacts/walkthrough/e2e-report.md) recorded **PASSED 290/290** checks with 45 screenshots and 0 unexpected console/page errors, and live MCP smoke in [`mcp-integration-report.md`](ai_support_docs/09-artifacts/walkthrough/mcp-integration-report.md) recorded **PASSED 19/19**.

## Security and authentication

### Sessions and API authentication

- `POST /api/auth/register` creates a customer account with a strong password (10 to 128 characters with uppercase, lowercase, a number, and a symbol) and returns a short-lived access token plus sets the refresh cookie.
- `POST /api/auth/login` uses the OAuth2 password flow (`application/x-www-form-urlencoded`, fields `username` and `password`). It returns a JWT access token signed with `JWT_SECRET_KEY`, issuer `JWT_ISSUER`, lifetime `ACCESS_TOKEN_EXPIRE_MINUTES` (default **15 minutes**), and sets the refresh cookie.
- Refresh token: random value stored only as a SHA-256 hash in `refresh_tokens` with a family id, default lifetime `REFRESH_TOKEN_EXPIRE_DAYS` (14 days), delivered in the `ff_refresh` cookie (`HttpOnly`, `SameSite=Lax`, `Path=/api/auth`, `Secure` in production/staging or when `COOKIE_SECURE=true`).
- `POST /api/auth/refresh` rotates the refresh token, revokes the old one, and issues a new access token. Reusing a revoked token returns `401 refresh_token_reused` and revokes the whole token family.
- `POST /api/auth/logout` revokes the refresh token and clears the cookie (`204`).
- `POST /api/auth/forgot-password` always returns `202` with a generic message and, for an active account, creates a hashed single-use reset token (default 60 minutes) and emails a link or logs it when SMTP is not configured. It is rate limited per IP and per hashed email (`PASSWORD_RESET_MAX_ATTEMPTS`, default 10, per `PASSWORD_RESET_WINDOW_SECONDS`, default 900). `POST /api/auth/reset-password` validates a strong password, marks the token used, revokes existing refresh sessions, and is rate limited per IP.
- `GET /api/auth/me` returns the signed-in user (including `phone`); `PATCH /api/auth/me` updates full name and phone.
- The frontend keeps the access token in memory only, restores the session on load by calling `/api/auth/refresh` with credentials, and retries once after a 401 through a single-flight refresh. No access token is written to `sessionStorage` or `localStorage`.

### Authorization model

| Capability | Public | Customer | Retailer | Admin |
| --- | --- | --- | --- | --- |
| Public pages, stores, search, meta, offer quote | Yes | Yes | Yes | Yes |
| Register, login, refresh, logout, forgot/reset password | Yes | n/a | n/a | n/a |
| Current profile / update profile | No | Own | Own | Own |
| Create, list, pay, cancel reservations | No | Own only | No | No |
| View reservation | No | Own only | Assigned store only (pickup code and QR redacted) | Any |
| View store inventory, stock edits, sold out | No | No | Assigned store only | No |
| Add, edit, deactivate, CSV-import lots | No | No | Assigned store only | No |
| Confirm pickup or sale | No | No | Assigned store only, matching pickup code, paid or in-store deposit | No |
| Stores and accounts management | No | No | No | Yes; granting or changing platform-admin access requires a platform admin |
| Admin overview, ledger, CSV export, refund | No | No | No | Yes |
| Platform settings view/update (`GET/PATCH /api/admin/platform-settings`) | No | No | No | Only admin accounts with `is_platform_admin=true`; regular admins receive 403 |
| Demo reset | No | No | No | Yes (only when `SEED_DEMO_DATA=true`) |

Ownership, store scope, payment state, platform-admin, and pickup-code checks happen on the server. Hiding a button in the browser is never treated as authorization. Full rules: [`ai_support_docs/05-architecture/authentication-authorization.md`](ai_support_docs/05-architecture/authentication-authorization.md).

### Payments and pickup codes

- **Stripe provider:** `PAYMENTS_PROVIDER=stripe` creates a Checkout Session for the 5% deposit in CAD using direct `httpx` form calls to the Stripe API (no Stripe SDK), with success and cancel URLs on `FRONTEND_URL`, an `expires_at`, and the reservation reference in metadata and `client_reference_id`. An unpaid reservation is `pending_payment` / `unpaid` and holds stock until `expires_at`, set to `RESERVATION_HOLD_MINUTES` (default 30, minimum 30) plus a 60-second buffer so Stripe's minimum is met. A retried payment expires the previous Checkout Session.
- **Webhook:** `POST /api/payments/stripe/webhook` verifies `Stripe-Signature` over the raw request body with `STRIPE_WEBHOOK_SECRET`, HMAC-SHA256 and a 300-second timestamp tolerance. Invalid signatures return `400`; unknown event types return `200`. `checkout.session.completed` requires `payment_status=paid`, an `amount_total` equal to the deposit in cents, and `currency=cad`; it moves a pending reservation to `reserved` / `paid` and stores the payment intent. `checkout.session.expired` marks the reservation `expired` only when the event session id matches the reservation's current `payment_reference`. A completed payment for an expired hold is rechecked against available stock; if stock is short, the reservation stays `expired` with `payment_status=paid` so the deposit is refundable. A completed payment for a reservation cancelled while Checkout was open is recorded as `paid` on the cancelled reservation (no stock held) and remains refundable. The browser redirect is never treated as proof of payment.
- **Manual provider:** used for local and test runs. A reservation is created `reserved` / `not_required` and the deposit is collected in store, labelled in the UI.
- **Refunds:** cancelling a paid Stripe reservation triggers a refund. Success sets `cancelled` / `refunded`; failure sets `payment_status=refund_pending` and keeps the reservation `reserved`, returning `502 payment_refund_failed` so the customer can retry. Cancelling a `pending_payment` reservation does not expire the Checkout Session upstream, but a later payment is recorded as `paid` on the cancelled reservation and the customer can retry cancellation to refund it. Admins can refund `paid` or `refund_pending` Stripe reservations from the ledger, including cancelled or expired holds; completed sales are not refunded there.
- **Pickup codes:** every reservation gets a unique 8-character code from an unambiguous uppercase alphabet (letters and digits excluding `I`, `O`, `0`, `1`). The QR payload is `floorfinder-pickup:{reference}:{pickup_code}`. Confirmation is store-scoped and requires `reserved` plus `paid` or `not_required`. Confirming by reference with a wrong code returns `403 invalid_pickup_code`; an unknown code at the store returns `404`; a pending payment returns `409 payment_pending`; repeating a completed confirmation is idempotent. Retailer inventory and reservation views omit `pickup_code` and `qr_code_svg`.

### Protections implemented

- Argon2 password hashing via `pwdlib`; dummy hash verification for unknown accounts to reduce timing differences; generic login error and inactive-account handling.
- Atomic in-memory sliding-window rate limits for login (per account and per IP), registration (per IP), forgot-password (per IP and per hashed email), and reset-password (per IP). Attempts are reserved under one lock before password verification; successful sign-in releases only its own IP attempt and clears the account's failure history, never the shared IP bucket. The limiter bounds key count, evicts stale keys, and hashes account keys. Counters reset on restart and are per process; refresh and pickup-confirm are not separately rate limited.
- Client IP resolution trusts `X-Forwarded-For` only from `TRUSTED_PROXY_IPS` and walks the header right-to-left so a client-supplied prefix cannot spoof the rate-limit key. Nginx proxies `/api/` and appends with `$proxy_add_x_forwarded_for`; the backend resolves the first untrusted address. The web Nginx access log uses a query-free format so reset tokens in query strings are not logged there.
- Security headers on API and web: `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, `Cache-Control: no-store`, HSTS when HTTPS is detected, and a Content-Security-Policy (`img-src 'self' data: https:`) plus `server_tokens off` in Nginx. In production behind the TLS proxy, set HSTS at the edge proxy.
- Explicit CORS allowlist with credentials enabled for the refresh cookie, methods GET, POST, PUT, PATCH, DELETE, OPTIONS, and allowed headers `Authorization`, `Content-Type`, `X-Request-ID`.
- JWT signature, issuer, expiry, and required-claim validation. Protected requests re-read the user row, so deactivation and role changes apply immediately; an access token issued before logout or password reset stays valid only until its short expiry (15 minutes default). Fail-closed startup requires `JWT_SECRET_KEY` of at least 32 characters that is not the example placeholder in every environment. `ENVIRONMENT` must be `development`, `test`, `production`, or `staging`.
- `production` and `staging` fail startup unless: `SEED_DEMO_DATA=false`, `PAYMENTS_PROVIDER=stripe`, Stripe secret keys without placeholder markers (`change_me`, `replace_me`, `placeholder`, `your_`), HTTPS `FRONTEND_URL`, explicit non-wildcard `CORS_ORIGINS`, and `SMTP_STARTTLS=true` when `SMTP_HOST` is set. In those environments demo data, demo reset, `/docs`, `/redoc`, and `/openapi.json` are disabled, `/api/ready` returns only `status`, and cookies are `Secure` by default.
- Frontend production builds default `VITE_DEMO_MODE=false`, so the demo role switcher, demo guide, and demo copy are omitted. Vite development uses `frontend/.env.development` (`true`) and the local Compose build passes `VITE_DEMO_MODE=true`; the production Compose build passes `false`.
- Notifications use SMTP with STARTTLS when `SMTP_HOST` is set, verifying the relay certificate with `ssl.create_default_context()` and refusing SMTP login without STARTTLS; otherwise they write structured JSON logs with masked recipient, event, subject, and sensitive flag. Pickup codes appear in customer emails only and are never logged by the notification fallback. Stripe keys, SMTP passwords, and reset tokens are never logged.
- Admin ledger CSV export neutralizes spreadsheet formula cells (`=`, `+`, `-`, `@`, tab, CR). The MCP server uses the same bearer token and API RBAC; it never connects to the database directly and does not log tokens or pickup codes.
- Platform settings (`GET/PATCH /api/admin/platform-settings`) require `role=admin` plus `is_platform_admin=true` through `require_platform_admin`; regular admins receive 403. Provider secrets are write-only, encrypted at rest with a Fernet key derived from `JWT_SECRET_KEY` using domain-separated SHA-256, and never returned by the API, echoed in validation errors (global validation errors strip `input`), or stored in audit rows. GET returns effective non-secret values, `configured`/`overridden` secret status, applied `overridden_keys`, `ignored_keys`, and the last 50 audit entries (key, action, actor email, time). PATCH uses `extra="forbid"`, validates the candidate configuration with `validate_security_settings` (production/staging `frontend_url` updates must match an allowed `CORS_ORIGINS` origin), rejects conflicting update/clear requests (`422 conflicting_update`), writes one audit row per changed key, applies runtime overrides immediately in the API process under a settings-cache lock, and re-validates after commit. Setting a non-secret field to its environment default clears the stored override. Clearing a secret removes the stored override so the environment value applies again. If any stored row fails to decrypt or parse (for example after rotating `JWT_SECRET_KEY`), all stored overrides fall back to environment defaults, `ignored_keys` lists the failing keys, the UI warns, and PATCH returns `409 platform_settings_degraded` until every ignored key is repaired or cleared.

### Production hardening

Before a real deployment:

- Follow [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md): HTTPS reverse proxy on the same host, `.env.production` with permissions `600`, a secret manager where available, `ENVIRONMENT=production`, `SEED_DEMO_DATA=false`, `PAYMENTS_PROVIDER=stripe`, strong `JWT_SECRET_KEY`, real Stripe keys and webhook secret (placeholders are rejected), `SMTP_STARTTLS=true` when SMTP is configured, `COOKIE_SECURE=true`, and `FRONTEND_URL` / `CORS_ORIGINS` set to the HTTPS origin.
- Run `docker compose --env-file .env.production -f docker-compose.prod.yml up -d --build`. PostgreSQL and the API are internal to Compose; the web container publishes `127.0.0.1:${WEB_PORT:-8080}:80` on loopback only for the TLS proxy. The API runs `alembic upgrade head` before starting.
- Create the first admin once with `python -m scripts.bootstrap_admin` and pass `BOOTSTRAP_ADMIN_*` inline; do not keep the bootstrap password in `.env.production`. The bootstrap account and any existing admin upgraded by migration `0002_platform_settings` are platform administrators. Create stores and retailer accounts from the admin screens; regular admins do not get platform settings access unless a platform admin grants it. Manage editable runtime configuration from Admin > Platform settings; database URL, JWT secret, environment, seed flag, CORS origins, and trusted proxy IPs remain `.env.production` settings. Runtime overrides apply immediately in-process on one API instance; restart or roll out other instances if you scale out.
- Register the Stripe webhook endpoint for `checkout.session.completed` and `checkout.session.expired`, test one reservation end to end in Stripe test mode, and monitor webhook deliveries.
- Configure SMTP for transactional email and configure the TLS proxy to set HSTS and use query-free access logs. Backups and restore are documented in the runbook; schedule `pg_dump` off-host and test restores.
- Known production limitations: in-memory rate limiting is per API process (run one API instance or move to Redis); unpaid hold expiry is evaluated lazily on request paths, not by a background scheduler; Stripe calls run inside database transactions and SMTP delivery runs synchronously with 10-second timeouts; cancelling a `pending_payment` reservation does not expire its Stripe Checkout Session upstream, though a later payment is recorded and refundable; access tokens stay valid until their short expiry after logout or reset; platform setting overrides are stored in PostgreSQL but loaded into process memory and apply immediately only on the single API instance (multi-instance needs restart/rollout or a future shared reload), any stored row that fails to decrypt/parse causes whole-set environment fallback with `ignored_keys` and a degraded state until repaired/cleared, platform settings are not cleared by demo reset, audit history covers platform settings only (last 50 returned; UI shows recent 20) rather than a general admin audit log, and step-up re-authentication for sensitive changes is not implemented (KI-049); there is no object-storage upload; registration returns `409` for an existing email; the deploy topology is single-host with the web container running a root Nginx master and HSTS at the edge. Tracked in [`ai_support_docs/07-memory/known-issues.md`](ai_support_docs/07-memory/known-issues.md).

## Swagger UI

Start the API in development or test mode and open <http://localhost:8000/docs> (ReDoc at `/redoc`).

1. Click **Authorize**.
2. Enter a demo account email (for example `admin@floorfinder.demo`) and the demo password.
3. Click **Authorize**, then **Close**.
4. Expand an endpoint such as `GET /api/admin/overview`, click **Execute**, and inspect the `200` response.

All protected operations show a lock icon and use the OAuth2 password security scheme. Public catalog and store endpoints remain usable without authorizing. `/docs`, `/redoc`, and `/openapi.json` are disabled when `ENVIRONMENT` is `production` or `staging`.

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
| `FLOORFINDER_API_TOKEN` | Bearer access token from `/api/auth/login`; required for authenticated tools |
| `FLOORFINDER_MCP_ALLOW_WRITES` | `0` (default, read-only) or `1` to register write tools |
| `FLOORFINDER_MCP_TIMEOUT` | Request timeout in seconds, default 10 |

- **Read-only tools (always available):** `get_meta`, `search_offers`, `get_offer`, `get_my_profile`, `get_reservation`, `get_retailer_locations`, `get_retailer_inventory`, `get_admin_overview`.
- **Write tools (only when `FLOORFINDER_MCP_ALLOW_WRITES=1`):** `create_reservation`, `cancel_reservation`, `update_stock`, `mark_sold_out`, `confirm_sale(reference, pickup_code)`, `confirm_pickup(pickup_code)`, `reset_demo`.
- `.vscode/mcp.json` links the server to VS Code using `mcp_server/.venv/Scripts/python.exe` and prompts for a bearer token at runtime; no token is committed.

See [`mcp_server/README.md`](mcp_server/README.md) for setup details and tool schemas. A live integration smoke test (`mcp_server/scripts/live_smoke.py`) verifies guest, customer, retailer, and admin tool calls against the running API. The production-flow live report is [`mcp-integration-report.md`](ai_support_docs/09-artifacts/walkthrough/mcp-integration-report.md) and records **PASSED 19/19** checks (refreshed 2026-12-27T01:33:55Z), including pickup-code confirmation.

## Tests and validation

### Backend tests (PostgreSQL)

```powershell
cd backend
$env:TEST_DATABASE_URL = 'postgresql+psycopg://YOUR_USER:YOUR_PASSWORD@localhost:5434/floorfinder_dummy_test'
$env:DATABASE_URL = $env:TEST_DATABASE_URL
.\.venv\Scripts\python.exe -m pytest -q
```

**Verified:** 112 tests pass against PostgreSQL 17 and are safe to rerun against the same test database. The suite covers pricing and box math, search, reservation references, payments (manual provider, mocked Stripe checkout and refunds, webhook signature and paid status/amount/currency validation, late payments after cancel or expiry, superseded session expiry, stock recheck), pickup codes and store-scoped confirmation, cancellation and refund states, commission idempotency, retailer catalogue CRUD and CSV import, admin store and account management, platform administrator settings (RBAC, write-only encrypted secrets, clear overrides, clear-on-env, validation, reload, audit, self/last-platform-admin guards, corrupt-row fallback/degraded `ignored_keys`, `platform_settings_degraded`, `conflicting_update`, production CORS-origin rule, lock/post-commit validation, validation-error input stripping, self/last-platform-admin and `platform_admin_protected` guards), ledger filters and formula-safe CSV export, password reset and refresh-token rotation with reuse detection, password reset rate limits, profile updates, notifications with the log fallback and SMTP transport, health/readiness, request IDs and structured logs, bootstrap admin, config fail-closed validation (including placeholder Stripe secrets and SMTP STARTTLS), migration upgrade/downgrade (including `0002_platform_settings` active-admin backfill), rate limiting under concurrency, proxy IP resolution, RBAC, ownership, store scoping, and security headers.

Local dummy database verification (2026-12-27, final W-10): `floorfinder_dummy` was reset clean and migrated through `0002_platform_settings`, with 6 locations, 12 lots, 3 demo users, 0 reservations, 0 `platform_settings` rows, 0 `platform_setting_audit` rows, and the demo admin flagged as platform admin.

### Frontend build

```powershell
cd frontend
npm run build
```

**Verified:** `tsc --noEmit && vite build` passes. The production build defaults `VITE_DEMO_MODE=false`.

### MCP tests and live smoke

```powershell
cd mcp_server
.\.venv\Scripts\python.exe -m pytest -q
# With the API running and mcp_server/.venv configured:
.\.venv\Scripts\python.exe scripts\live_smoke.py
```

**Verified:** 136 MCP unit/stdio tests pass. The production live MCP-to-API smoke against the running API recorded **19/19** checks in [`mcp-integration-report.md`](ai_support_docs/09-artifacts/walkthrough/mcp-integration-report.md), including `confirm_sale` and `confirm_pickup` with pickup codes.

### Playwright walkthrough

```powershell
cd e2e
npm install
npm run walkthrough
```

The script launches the API and Vite (when their ports are free), launches system Chrome via `playwright-core`, walks the app page by page and function by function, covers Swagger OAuth2, repeats key flows at mobile width, and writes reports and screenshots to `ai_support_docs/09-artifacts/walkthrough/`.

**Status:** production Playwright e2e **PASSED 290/290** checks with 0 unexpected console/page errors and 45 screenshots in [`e2e-report.md`](ai_support_docs/09-artifacts/walkthrough/e2e-report.md) (generated 2026-12-27T02:21:47.344Z, Chrome 159, duration 143.2 s), covering the production UI (`VITE_DEMO_MODE=false`) and demo mode (`VITE_DEMO_MODE=true`), desktop and mobile, payments, pickup codes, catalogue/CSV, admin tabs, platform settings panel/RBAC/degraded-safe UI, account pages, and zero unexpected console errors. Live MCP smoke **PASSED 19/19** in [`mcp-integration-report.md`](ai_support_docs/09-artifacts/walkthrough/mcp-integration-report.md). The prior phase recorded 64/64 checks in [`overseer-evaluation.md`](ai_support_docs/09-artifacts/reviews/overseer-evaluation.md) and the archived phase record; those do not cover production flows.

### Continuous integration

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs on pushes to `main`, pull requests, and manual dispatch:

- Backend pytest against a PostgreSQL 17 service, after applying Alembic migrations to the test database.
- MCP pytest suite.
- Frontend `npm ci` and production build.
- `docker compose config --quiet` validation for `docker-compose.prod.yml` with `.env.production.example` and for `docker-compose.yml` with `.env.example`.

## Architecture

```text
Browser (React + Vite + TypeScript)
  access token in memory + HttpOnly ff_refresh cookie
        |  /api  (Vite proxy in dev, nginx in Compose)
        v
FastAPI + SQLAlchemy + Alembic   +  Swagger / OpenAPI (dev and test)
        |
        +-- PostgreSQL 17 (users, store_locations, flooring_lots, reservations,
        |                  refresh_tokens, password_reset_tokens, demo_sequences)
        +-- Stripe Checkout API (outbound HTTPS) + signed webhook /api/payments/stripe/webhook
        +-- SMTP (optional) or structured log notifications
MCP client --stdio--> mcp_server --HTTP + bearer access token--> FastAPI
```

### Project layout

```text
backend/
  app/
    main.py            FastAPI app, lifespan, CORS, security headers, request IDs, logging, health/ready
    config.py          settings and fail-closed validation
    database.py        engine, session, metadata, local init_db helper
    models.py          StoreLocation, FlooringLot, User, Reservation, RefreshToken, PasswordResetToken, DemoSequence, PlatformSetting, PlatformSettingAudit
    schemas.py         Pydantic request/response models and validators
    security.py        Argon2 hashing, JWT creation/decoding
    auth_deps.py       OAuth2 bearer scheme, current user, role guards, require_platform_admin
    auth_service.py    refresh token rotation, password reset, profile, bootstrap admin (platform admin)
    services.py        quote math, search, reservations, payments lifecycle, pickup confirmation, admin metrics, seed, reset
    payments.py        manual and Stripe providers (httpx), webhook signature verification
    notifications.py   SMTP delivery and structured log fallback
    catalogue_service.py  retailer lot CRUD and CSV import
    admin_service.py   admin store and account management, platform-admin guards
    platform_settings_service.py  encrypted runtime overrides, validation, audit history
    logging_config.py  JSON log formatter
    rate_limit.py      sliding-window login/register limiter (in-memory)
    seed_data.py       sample stores, lots, prices, stock, demo account definitions
    routers/           auth, customer, retailer, admin, payments, demo
  alembic/
    versions/0001_initial_schema.py   baseline schema
    versions/0002_platform_settings.py  platform-admin flag, settings, audit table
  scripts/
    setup_database.py  create local DB if missing, create schema, seed, print counts
    bootstrap_admin.py one-time production admin creation from BOOTSTRAP_ADMIN_* (platform admin)
  tests/               112 pytest tests
  Dockerfile           multi-stage, non-root, runs alembic upgrade head then uvicorn
frontend/
  src/
    pages/             Search, Offers, OfferDetail, Reservation, Account, Login, ForgotPassword, ResetPassword,
                       Stores, Store, HowItWorks, ForStores, Faq, Contact, LegalPages, Retailer, Admin
    components/        AppShell, RequireRole, DemoGuide, Modal, Toast, StatusBadge, Logo, AsyncState, PasswordChecklist, PlatformSettingsPanel
    lib/               api client (memory token, single-flight refresh), auth context, config (demo mode), formatting, search, clipboard, outlet
    styles.css         responsive design system
  .env.development     VITE_DEMO_MODE=true for Vite development
  public/images/flooring/   sample flooring photos
  public/robots.txt    crawl rules
  nginx.conf           SPA fallback, /api proxy with $proxy_add_x_forwarded_for, CSP (img-src https:), security headers, query-free access log
  Dockerfile           build arg VITE_DEMO_MODE (default false), Nginx runtime
mcp_server/
  floorfinder_mcp/     config, httpx API client, MCP stdio server
  tests/               136 unit and stdio tests
  scripts/live_smoke.py  live MCP-to-API integration check
  README.md
e2e/
  walkthrough.mjs      Playwright desktop + Swagger + mobile walkthrough
  README.md
ai_support_docs/       ICM governance, agents, workflows, memory, tasks, artifacts
.github/
  copilot-instructions.md   thin pointer to ICM entry point
  agents/              Overseer and subagent wrappers
  workflows/           ci.yml, pages.yml
AGENTS.md              repository entry point for all agents
docs/
  DEPLOYMENT.md        production runbook (loopback web port, TLS/HSTS edge, secrets, SMTP TLS, Stripe webhook, migrations, backup, rollback, caveats)
  index.html           GitHub Pages project site
  proposal.html        rendered proposal page for the site
  PROPOSAL.md          commercial estimates
  screenshots/         presentation captures
  assets/              site CSS, JavaScript, fonts, and favicon
docker-compose.yml     local demo: PostgreSQL + API + web (loopback ports)
docker-compose.prod.yml  single-host production: internal db/api, web on 127.0.0.1:${WEB_PORT:-8080}, healthchecks, log rotation
.env.example           local backend env template
.env.production.example  production env template with CHANGE_ME placeholders
.vscode/mcp.json       VS Code MCP server registration with token prompt
```

### API overview

**Public**

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Liveness check |
| `GET` | `/api/ready` | Database connectivity status; version, environment, and payments provider only in development/test |
| `GET` | `/api/meta` | Cities, flooring types, waste options, box size, deposit rate, stores |
| `GET` | `/api/stores`, `/api/stores/{slug}` | Active store directory and store detail with active lots |
| `GET` | `/api/offers/search`, `/api/offers/{id}` | Search and quote lots for a project |
| `POST` | `/api/auth/register`, `/api/auth/login` | Create customer account or sign in; sets refresh cookie |
| `POST` | `/api/auth/refresh`, `/api/auth/logout` | Rotate refresh session or revoke it |
| `POST` | `/api/auth/forgot-password`, `/api/auth/reset-password` | Request and complete password reset (rate limited) |
| `POST` | `/api/payments/stripe/webhook` | Stripe webhook with signature verification |

**Signed-in, customer, and retailer**

| Method | Endpoint | Access | Purpose |
| --- | --- | --- | --- |
| `GET`, `PATCH` | `/api/auth/me` | Any signed-in | Current profile and profile update |
| `GET`, `POST` | `/api/reservations` | Customer | List own reservations or create one |
| `GET` | `/api/reservations/{reference}` | Owner, store retailer, admin | Pickup pass and status (retailer view redacts pickup code and QR) |
| `POST` | `/api/reservations/{reference}/pay` | Owning customer | Start or retry Stripe deposit payment |
| `POST` | `/api/reservations/{reference}/cancel` | Owning customer | Cancel and refund when paid by Stripe |
| `GET` | `/api/retailer/locations` | Retailer | Assigned store only |
| `GET` | `/api/retailer/locations/{id}/inventory` | Retailer | Assigned store inventory and reservations |
| `POST` | `/api/retailer/locations/{id}/lots` | Retailer | Create a lot |
| `POST` | `/api/retailer/locations/{id}/lots/import` | Retailer | CSV import lots (max 1 MB) |
| `PUT`, `DELETE` | `/api/retailer/lots/{id}` | Retailer | Update or deactivate a lot (active holds block deactivation) |
| `PUT` | `/api/retailer/lots/{id}/stock` | Retailer | Edit on hand (never below held) |
| `POST` | `/api/retailer/lots/{id}/sold-out` | Retailer | Drop available to zero while protecting holds |
| `POST` | `/api/retailer/pickups/confirm` | Retailer | Confirm pickup by `{pickup_code}` at own store |
| `POST` | `/api/retailer/reservations/{reference}/confirm` | Retailer | Confirm sale with `{pickup_code}` (idempotent) |

**Admin**

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/admin/overview` | Metrics and commission referrals |
| `GET`, `POST` | `/api/admin/stores` | List and create stores |
| `PATCH` | `/api/admin/stores/{store_id}` | Update store profile and active state |
| `GET`, `POST` | `/api/admin/users` | List and create retailer or admin accounts |
| `PATCH` | `/api/admin/users/{user_id}` | Update account, role, store, active state, password, or platform-admin flag (flag changes require a platform admin) |
| `GET`, `PATCH` | `/api/admin/platform-settings` | Platform admins only: view/update runtime settings, write-only secrets, audit history |
| `GET` | `/api/admin/reservations` | Ledger with status, payment status, and store filters |
| `GET` | `/api/admin/reservations/export` | Filtered ledger CSV download |
| `POST` | `/api/admin/reservations/{reference}/refund` | Refund a paid or `refund_pending` reservation and cancel it |
| `POST` | `/api/demo/reset` | Restore sample data (registered only when `SEED_DEMO_DATA=true`) |

Full contract: [`ai_support_docs/05-architecture/api-contract.md`](ai_support_docs/05-architecture/api-contract.md) and the companion [`production-api-additions.md`](ai_support_docs/05-architecture/production-api-additions.md).

### Business rules

- Box coverage is **25 sq. ft. per box**; boxes needed = `ceil(area x (1 + waste/100) / 25)`.
- Whole-box total = boxes x 25 x price per sq. ft.; deposit = 5% (rounded half-up to cents); balance = total - deposit.
- Active holds are `pending_payment` reservations whose hold has not expired plus `reserved` reservations. `expired`, `cancelled`, and `completed` reservations do not hold stock. Available = on hand - held, floored at 0.
- Search and public store pages return only active lots from active stores with available >= boxes needed for the entire project.
- Retailer stock updates and lot changes are rejected if they would drop on hand below held boxes; deactivation is rejected while active holds exist.
- Manual payments create `reserved` / `not_required` reservations. Stripe reservations start `pending_payment` / `unpaid`, hold stock until expiry, and become `reserved` / `paid` only on the signed webhook when status, exact deposit cents, and CAD currency match. Late payments for cancelled or expired holds record `paid` without holding stock and remain refundable.
- Pickup confirmation requires `reserved` plus `paid` or `not_required`, a matching pickup code, and the retailer's assigned store. It decrements on-hand stock, sets `completed`, records commission once, and is idempotent on repeat.
- Commission is earned once when a sale completes. Pending holds show pending commission; cancelled and expired reservations earn nothing.
- Retailers act only on their assigned store. Customers own their reservations. Admins manage stores, accounts, ledger, exports, and refunds. Demo reset is admin-only and disabled outside demo-seeded environments.

Canonical rules: [`ai_support_docs/04-project-context/business-rules.md`](ai_support_docs/04-project-context/business-rules.md).

## AI agent workflow (ICM)

This repository uses the Interpretable Context Methodology. Future agents should start at [`AGENTS.md`](AGENTS.md) or directly at [`ai_support_docs/AGENTS.md`](ai_support_docs/AGENTS.md), then route through [`ai_support_docs/INDEX.md`](ai_support_docs/INDEX.md).

- **Overseer agent:** [`.github/agents/overseer.agent.md`](.github/agents/overseer.agent.md) and [`ai_support_docs/02-agents/overseer.md`](ai_support_docs/02-agents/overseer.md)
- **Subagent definitions:** [`ai_support_docs/02-agents/roster.md`](ai_support_docs/02-agents/roster.md) and `.github/agents/`
- **Current verified state:** [`ai_support_docs/07-memory/current-state.md`](ai_support_docs/07-memory/current-state.md)
- **Task board and review log:** [`ai_support_docs/08-tasks/`](ai_support_docs/08-tasks)
- **Production readiness review:** [`ai_support_docs/09-artifacts/reviews/production-readiness-review.md`](ai_support_docs/09-artifacts/reviews/production-readiness-review.md)
- **Artifacts:** [`ai_support_docs/09-artifacts/README.md`](ai_support_docs/09-artifacts/README.md)
- **Decision records:** [`ai_support_docs/05-architecture/decisions/CONTEXT.md`](ai_support_docs/05-architecture/decisions/CONTEXT.md), including [ADR-0006](ai_support_docs/05-architecture/decisions/ADR-0006-production-hardening.md) and [ADR-0007](ai_support_docs/05-architecture/decisions/ADR-0007-platform-settings.md)

## Limitations and known gaps

- **Review status and fixes:** production baseline security review v2 closed with final verdict **PASS** (all six findings resolved: 3 medium, 3 low; 0 critical/high); code review v2 is accepted with follow-ups and no blockers (R1-R4 fixed). Platform settings security review v3 final verdict is **PASS** (all 3 LOW findings addressed: lock/post-commit validation, 422 input stripping, tightened bounds + production CORS-origin rule); code review v3 is **accept with follow-ups** (0 blockers; SF1-SF4 fixed: whole-set fallback/degraded `ignored_keys`, lock-protected settings cache, input normalization/clear-on-env/degraded UI, contract/runbook/ADR sync). Step-up re-authentication for sensitive platform setting changes remains an accepted follow-up ([KI-049](ai_support_docs/07-memory/known-issues.md)). Full detail is in [`known-issues.md`](ai_support_docs/07-memory/known-issues.md), [`security-review-v3-platform-settings.md`](ai_support_docs/09-artifacts/reviews/security-review-v3-platform-settings.md), [`code-review-v3-platform-settings.md`](ai_support_docs/09-artifacts/reviews/code-review-v3-platform-settings.md), and [`platform-settings-remediation.md`](ai_support_docs/09-artifacts/reviews/platform-settings-remediation.md).
- **Payments:** Stripe Checkout, webhook verification, and refunds are implemented and tested with mocked Stripe responses; live Stripe test-mode and production runs require operator keys and are not verified in this workspace. Local and test runs use the manual provider. Platform admins can update Stripe and SMTP credentials in the settings panel (write-only, encrypted at rest) or keep them in environment variables; if any stored row fails to decrypt/parse (including after rotating `JWT_SECRET_KEY`), all overrides fall back to environment defaults with `ignored_keys` and the panel degraded warning until repaired/cleared. Cancelling a `pending_payment` reservation does not expire the Checkout Session upstream, although a later payment is recorded as `paid` on the cancelled reservation and remains refundable. Completed webhook events do not check `livemode` or session id match (signed secret plus paid status, exact deposit cents, and CAD currency are validated).
- **Email:** SMTP delivery requires operator credentials and a certificate-validating relay on STARTTLS; without SMTP, notifications go to structured logs (masked recipient, no body, tokens, or passwords) and local forgot-password links appear only in logs. SMTP delivery is synchronous with a 10-second timeout.
- **Expiry:** unpaid hold expiry runs lazily on reservation, store, inventory, and admin request paths. There is no background scheduler or reminder job yet.
- **Rate limiting:** in-memory and per API process; restarts reset counters and multi-instance deployments need a shared store such as Redis. Login, registration, forgot-password, and reset-password are limited; refresh and pickup confirmation are not separately limited.
- **Session lifetime:** logout, password reset, and account changes revoke refresh sessions, but an already-issued access token remains valid until its short expiry (15 minutes default). Protected requests re-read the user row, so deactivation and role changes apply immediately.
- **Operations:** Stripe checkout/refund calls and SMTP delivery run synchronously inside row-locked transactions or request handlers with 10-second timeouts, so a slow provider or relay can hold locks or delay webhook replies. The web Nginx image runs a root master with no Compose healthcheck; HSTS is expected at the edge proxy; `TRUSTED_PROXY_IPS` trusts the Docker bridge range by default.
- **Storage and audit:** store and lot photos are URLs; there is no object-storage upload. Platform setting changes are audited (`platform_setting_audit`, key/action/actor/time only, last 50 returned and recent 20 shown in the UI), but there is no general admin/retailer audit log. The Nginx CSP allows `img-src 'self' data: https:`.
- **Deployment:** the production topology is single-host Compose with no high availability or automatic failover; backups are documented but not scheduled. API docs, `/api/ready` runtime details, and demo reset are disabled in production and staging. The web port binds to loopback for the TLS proxy.
- **Review and test status:** backend tests 112 passed, MCP tests 136 passed, frontend production build passes, live MCP smoke PASSED 19/19, and production Playwright e2e PASSED 290/290 checks with 45 screenshots (generated 2026-12-27T02:21:47.344Z, Chrome 159, 143.2 s, 0 unexpected console/page errors), including platform settings desktop and mobile coverage. The local dummy database was reset clean through migration `0002_platform_settings` (6 locations, 12 lots, 3 demo users, 0 reservations, 0 platform settings rows, 0 audit rows). See [`e2e-report.md`](ai_support_docs/09-artifacts/walkthrough/e2e-report.md) and [`mcp-integration-report.md`](ai_support_docs/09-artifacts/walkthrough/mcp-integration-report.md).
- **Discovery:** `docs/robots.txt` and `docs/sitemap.xml` are included for the GitHub Pages canonical URL `https://raymikc.github.io/floor-finder/`; update the sitemap when the final production domain is chosen. The GitHub Pages site and curated production screenshots are refreshed.
- **Database:** PostgreSQL only. SQLite is not supported because the code relies on PostgreSQL types, constraints, and row locks.
- **Registration:** returns `409` for an existing email, which confirms account existence. Switch to a non-enumerating verification flow before launch if that matters.
- **Assets:** flooring photos were cropped from the client-provided `FloorFinder_Demo.html` and are sample data. Replace them with licensed store photography before launch.
- **Demo data:** the public demo password is for local sample data only. Production and staging reject `SEED_DEMO_DATA=true` and require a bootstrap admin.

The commercial proposal in [`docs/PROPOSAL.md`](docs/PROPOSAL.md) and [`docs/proposal.html`](docs/proposal.html) reflects the delivered production-ready build and the remaining launch and scale scope.

## Notes

- Currency is CAD before tax; all figures in the UI and API are sample data unless a real store enters them.
- The local dummy database (`floorfinder_dummy`) and test database (`floorfinder_dummy_test`) live on the local PostgreSQL instance at port 5434. Credentials are supplied through gitignored environment files and are not documented in this repository.
- Never commit `.env`, `.env.production`, real Stripe or SMTP credentials, tokens, or admin passwords.
