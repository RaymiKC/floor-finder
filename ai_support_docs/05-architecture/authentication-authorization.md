# Authentication and authorization

Current design and verified implementation of FloorFinder auth. Rules are owned by [security-policy.md](../00-governance/security-policy.md). Endpoint list is owned by [api-contract.md](api-contract.md).

## Status (`verified`, 2026-12-27 UTC)

- Backend auth modules: `security.py` (Argon2 hashing via pwdlib, JWT create and decode), `auth_deps.py` (current user and role dependencies), `auth_service.py` (refresh rotation, password reset, profile, bootstrap admin), `rate_limit.py`, `routers/auth.py`, and `payments.py` (Stripe signature verification). Production API additions are recorded in [production-api-additions.md](production-api-additions.md).
- Models and tables: `User`, `Reservation`, `RefreshToken`, and `PasswordResetToken` are implemented and covered by the Alembic baseline (`backend/alembic/versions/0001_initial_schema.py`).
- Tests: `backend/tests/` passes 106 tests against PostgreSQL 17, including `test_auth_and_security.py`, `test_auth_lifecycle.py` (refresh rotation, reuse rejection, logout, reset tokens, reset rate limits, profile), `test_rate_limit_and_ip.py`, `test_config_validation.py`, `test_payments.py`, `test_pickup.py`, `test_operations.py`, and `test_migrations.py`. The suite is re-runnable against the same test database because fixtures clean non-demo users and records.
- Frontend: `LoginPage.tsx` (login and register), `ForgotPasswordPage.tsx`, `ResetPasswordPage.tsx`, `AccountPage.tsx`, `ReservationPage.tsx` (manual/Stripe payment states, `payment=cancel`/`cancelled` return, late-payment refund states), `lib/auth.tsx`, `lib/api.ts`, and `RequireRole.tsx` pass the production build (`tsc --noEmit && vite build`). Production Playwright e2e PASSED 236/236 checks with 43 screenshots in [e2e-report.md](../09-artifacts/walkthrough/e2e-report.md). The prior phase recorded 64/64 checks in [overseer-evaluation.md](../09-artifacts/reviews/overseer-evaluation.md).
- Reviews: first security and code reviews were resolved. Production security review v2 final verdict is PASS (all six findings resolved: 3 medium, 3 low; 0 critical/high). Code review v2 final verdict is accept with follow-ups and no blockers (original: revise with 2 blockers, 12 should-fix, nits; R1-R4 fixed with 106 backend tests). Remaining accepted limitations and resolved items are tracked in [known-issues.md](../07-memory/known-issues.md) and [09-artifacts/README.md](../09-artifacts/README.md).
- Decisions: [ADR-0002](decisions/ADR-0002-jwt-rbac-security.md) (JWT, RBAC, hardening) and [ADR-0006](decisions/ADR-0006-production-hardening.md) (refresh sessions, payments, pickup codes, deployment).

## Password handling

- Hashing: pwdlib recommended configuration (Argon2). Hashes are stored in `User.hashed_password`. Plaintext is never stored or logged.
- Registration policy: valid email, full name 2 to 120 characters with normalized spacing, password 10 to 128 characters with uppercase, lowercase, a number, and a symbol. Registration creates role `customer` only. An existing email returns `409` (accepted limitation [KI-014](../07-memory/known-issues.md)).
- Login compares against a dummy hash when the email does not exist to reduce timing differences. Failure message is generic: "Incorrect email or password." Inactive users cannot sign in.
- Password reset: `POST /api/auth/forgot-password` always returns 202 with a generic message unless rate limited (429 with `Retry-After`). It is limited per IP and per hashed email (`PASSWORD_RESET_MAX_ATTEMPTS`, default 10, per `PASSWORD_RESET_WINDOW_SECONDS`, default 900). For an active account it marks prior unused reset tokens used and stores a new token as a SHA-256 hash with an expiry (`PASSWORD_RESET_EXPIRE_MINUTES`, default 60) and sends or logs a link built from `FRONTEND_URL`. `POST /api/auth/reset-password` validates the strong password policy, marks the token used, marks other unused tokens used, revokes all refresh tokens for the user, and is rate limited per IP.
- Admin account changes: creating accounts, changing passwords, changing roles, or deactivating accounts is admin-only. Password, role, or active-state changes revoke the target user's refresh tokens. Admins cannot deactivate or demote themselves and cannot remove the last active admin.

## Tokens and sessions

- Access token: signed JWT, HS256. Claims: `sub` (user id), `role`, `iat`, `exp`, `iss`. Issuer and lifetime come from settings (`JWT_ISSUER`, `ACCESS_TOKEN_EXPIRE_MINUTES`; default 15 minutes). Required claims on decode: `sub`, `iat`, `exp`, `iss`; token role must be `customer`, `retailer`, or `admin`.
- Refresh token: random URL-safe value (48 bytes) returned only in the `ff_refresh` cookie. Only a SHA-256 hash is stored in `refresh_tokens` with `user_id`, `family_id`, `expires_at` (`REFRESH_TOKEN_EXPIRE_DAYS`, default 14), and `revoked_at`.
- Cookie attributes: name `ff_refresh`, `HttpOnly`, `SameSite=Lax`, `Path=/api/auth`, `Secure` when `ENVIRONMENT` is production or staging or `COOKIE_SECURE=true`, `max_age` equal to the refresh lifetime.
- Rotation: `POST /api/auth/refresh` locks the matching token row, marks the old token revoked, and issues a new token in the same family. Presenting an already revoked token returns `401 refresh_token_reused` and revokes every active token in that family. Expired, unknown, inactive-user, or deleted-user tokens return `401 invalid_refresh_token`.
- Logout: `POST /api/auth/logout` revokes the presented refresh token and clears the cookie (`204`).
- Signing key: `JWT_SECRET_KEY` is required in every environment with at least 32 characters and has no source default; the example placeholder is rejected. Never copy key values into docs or reports.
- Protected requests re-read the user from the database and reject missing or inactive users; role checks use the current database role, so deactivation and role changes apply immediately. An access token issued before logout, password reset, or a role change remains valid until its short expiry (15 minutes default). Refresh tokens are revoked in those flows. This pre-expiry window is an accepted limitation ([KI-041](../07-memory/known-issues.md)); keep `ACCESS_TOKEN_EXPIRE_MINUTES` at 15 or less.
- Fail-closed startup (`validate_security_settings` in `backend/app/config.py`): `ENVIRONMENT` must be `development`, `test`, `production`, or `staging`. `PAYMENTS_PROVIDER` must be `manual` or `stripe`; when `stripe`, both `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` are required and values containing placeholder markers (`change_me`, `change-me`, `replace_me`, `replace-me`, `placeholder`, `your_`) are rejected. Production and staging additionally require `SEED_DEMO_DATA=false`, `PAYMENTS_PROVIDER=stripe`, an `https` `FRONTEND_URL`, explicit non-wildcard `CORS_ORIGINS`, and `SMTP_STARTTLS=true` when `SMTP_HOST` is set. In production and staging, demo data, demo reset, `/docs`, `/redoc`, `/openapi.json`, and `/api/ready` runtime detail are disabled, and cookies are `Secure` by default. When demo data is seeded outside production, `DEMO_USER_PASSWORD` must be at least 12 characters.

## Access matrix

| Resource or action | Public | Customer | Retailer | Admin |
| --- | --- | --- | --- | --- |
| Public pages, store directory and store detail, meta, search, offer quote | Yes | Yes | Yes | Yes |
| Register, login, refresh, logout, forgot/reset password | Yes | n/a | n/a | n/a |
| Current profile and profile update `/api/auth/me` | No | Own | Own | Own |
| Create reservation | No | Own | No | No |
| List reservations | No | Own only | No | No |
| View reservation | No | Own only | Assigned store only (pickup code and QR redacted) | Any |
| Pay reservation | No | Own only | No | No |
| Cancel reservation | No | Own active reservation | No | No |
| List retailer locations | No | No | Own store only | No |
| View store inventory | No | No | Own store only | No |
| Create, update, deactivate, import lots | No | No | Own store lots | No |
| Edit stock or mark sold out | No | No | Own store lots | No |
| Confirm pickup by code or sale by reference and code | No | No | Own store, reserved and paid or in-store deposit | No |
| Admin overview and referral ledger | No | No | No | Yes |
| Stores and accounts management, ledger export, refund | No | No | No | Yes |
| Demo reset | No | No | No | Yes, only when `SEED_DEMO_DATA=true` |

If an endpoint is not listed as public, deny by default. Hiding UI controls is never authorization.

## Store scoping

- A retailer user has `location_id` set. Missing assignment returns 403.
- Inventory reads require the `location_id` path to equal the user's assignment; mismatch returns 403.
- Lot create, update, deactivate, CSV import, stock updates, sold out, and sale confirmation pass the caller's location to service checks. A lot or reservation outside that location returns 404 `offer_not_found` or `reservation_not_found`, without confirming whether it exists.
- Pickup confirmation by code searches only reservations whose lot belongs to the retailer's store. A code that exists at another store returns 404.
- Retailer inventory and reservation views call `_reservation_out(include_pickup=False)`, omitting `pickup_code` and `qr_code_svg`. Customers and admins receive the pickup code and QR.

## Ownership

- Reservation creation stores `customer_user_id` from the authenticated user and snapshots the display name.
- Reservation reads for customers check owner equality. Non-owners receive 404 `reservation_not_found`, not 403, to avoid reference enumeration.
- Pay and cancel check owner equality and hide non-owned references with 404. Admin and retailer roles cannot cancel.
- Admin refunds are admin-only; completed sales cannot be refunded through the ledger endpoint.

## Payment and pickup security

- Stripe secret keys and webhook secrets are read from settings, sent only to the Stripe API over HTTPS (`STRIPE_API_BASE_URL`, default `https://api.stripe.com`), and never logged or returned. Provider errors return safe messages with the upstream status only. Checkout expiry is set to the hold window (minimum 30 minutes) plus a 60-second buffer so Stripe's 30-minute minimum is met even with latency.
- Webhook verification runs on the raw request body before JSON parsing. Signature header `Stripe-Signature` is parsed for `t` and `v1` values, compared with HMAC-SHA256 using constant-time comparison, and rejected when the timestamp is more than 300 seconds from now. Missing or invalid signatures return 400 `invalid_signature`; unknown event types return 200. Completion is accepted only when `payment_status` is `paid`, `amount_total` equals the reservation deposit in cents, and `currency` is `cad`. The browser `success_url` redirect is never treated as payment proof.
- `checkout.session.completed` for a `pending_payment` reservation moves it to `reserved` / `paid`. For an `expired` reservation whose payment is still `unpaid` or `failed`, the API rechecks available stock excluding the reservation; when stock is sufficient it becomes `reserved` / `paid`, otherwise it stays `expired` with `payment_status=paid` so the payment stays visible and refundable. For a `cancelled` reservation with `unpaid` or `failed` payment, the completed payment is recorded (`payment_status=paid`, `payment_reference`, `paid_at`) without holding stock; the customer can cancel again to refund or an admin can refund it from the ledger.
- `checkout.session.expired` applies only when the event session id equals the reservation's current `payment_reference`. A payment retry (`/pay`) expires the previous Checkout Session via Stripe before creating a new one, and stale expiry events for superseded sessions are ignored. Cancelling a `pending_payment` reservation does not call Stripe to expire the session upstream; a later payment is handled as above ([KI-042](../07-memory/known-issues.md)).
- Pickup codes: 8 characters from `ABCDEFGHJKLMNPQRSTUVWXYZ23456789` (no `I`, `O`, `0`, `1`), unique in the database, generated with `secrets.choice`. The QR payload is `floorfinder-pickup:{reference}:{pickup_code}`. Confirmation requires a `reserved` reservation with `payment_status` in `paid` or `not_required`, a matching pickup code, and the retailer's store. Wrong code by reference returns 403 `invalid_pickup_code`; pending payment returns 409 `payment_pending`; completed retry is idempotent and returns the completed sale without changing stock or commission again.
- Refunds: a failed refund on cancellation sets `payment_status=refund_pending`, keeps the reservation `reserved`, and returns 502 `payment_refund_failed`. Admin refunds are allowed for `paid` or `refund_pending` Stripe reservations (including cancelled or expired holds with a late payment) and cancel the reservation on success. Completed sales return 409 `completed_sale`.
- Notifications: pickup codes are included only in emails to the owning customer. SMTP STARTTLS uses `ssl.create_default_context()` to verify the relay certificate; SMTP login is refused without STARTTLS; production and staging require `SMTP_STARTTLS=true` when `SMTP_HOST` is set. The log fallback records event, masked recipient, subject, and sensitive flag, never the body, tokens, or secrets.

## Rate limiting

- In-memory limiter per API process, bounded to 50,000 keys with stale-key sweep and oldest-key eviction. Account keys are SHA-256 hashed, not raw emails.
- Login: counted per client IP and per account; default 5 attempts per account and 25 per IP in a 300 second window. `acquire` checks and records all keys atomically under one lock before password verification. On success, the attempt's own entry is released from the IP key and the account key is cleared; the shared IP bucket is never reset by a successful login.
- Register: counted per client IP; default 10 attempts per hour. Exceeding a limit returns 429 with `Retry-After`.
- Forgot-password: counted per client IP and per hashed email; default `PASSWORD_RESET_MAX_ATTEMPTS=10` per `PASSWORD_RESET_WINDOW_SECONDS=900`. Reset-password: counted per client IP with the same defaults. Exceeding either returns 429 with `Retry-After`.
- Not separately rate limited at present: refresh and retailer pickup confirmation. Pickup codes are 40-bit, store-scoped, and require a retailer token; reset tokens are 256-bit. Tracked in [known-issues.md](../07-memory/known-issues.md) KI-005.
- Client IP: `X-Forwarded-For` is trusted only when the socket peer is in `TRUSTED_PROXY_IPS` (default loopback; Compose adds the Docker bridge network). The resolver walks the header right-to-left and takes the first untrusted address. `frontend/nginx.conf` proxies `/api/` and appends with `$proxy_add_x_forwarded_for` (it does not overwrite the header).
- Limitation: in-memory counts reset on restart and are not shared across workers or instances. Accepted for a single-instance deployment; move to Redis for multi-instance ([known-issues.md](../07-memory/known-issues.md) KI-005).

## Transport, CORS, and headers

- Security headers on every API response: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, `Cross-Origin-Opener-Policy: same-origin`, `Cache-Control: no-store`, plus `Strict-Transport-Security` when the request is HTTPS or forwarded as HTTPS. Every response also carries `X-Request-ID`.
- CORS: explicit origin list from `CORS_ORIGINS`; credentials enabled for the refresh cookie; methods GET, POST, PUT, PATCH, DELETE, OPTIONS; headers `Authorization`, `Content-Type`, `X-Request-ID`; exposed header `X-Request-ID`.
- Web app headers in `frontend/nginx.conf`: `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Permissions-Policy`, `Content-Security-Policy` (`default-src 'self'`, `script-src 'self'`, `img-src 'self' data: https:`, `style-src 'self' 'unsafe-inline'`, `font-src 'self'`, `connect-src 'self'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`), `server_tokens off`, and a query-free access log format (`$request_method $uri $server_protocol`); static assets also send `nosniff` and `Referrer-Policy`.
- Local demo traffic is HTTP. HSTS is expected at the TLS edge proxy in production because web Nginx forwards `X-Forwarded-Proto: $scheme` (`http`). `/api/ready` returns only `status` in production and staging; reset tokens in query strings are logged only if an edge proxy logs queries (configure query-free logs there).
- CSV export neutralizes spreadsheet formula cells in customer, offer, store, and city fields.

## Frontend behavior (`verified` by build and production browser run)

- `LoginPage.tsx` provides login and register modes and links to forgot password. Demo account shortcuts, the demo role switcher, and the demo guide render only when `VITE_DEMO_MODE=true` (`lib/config.ts`). Vite development loads `frontend/.env.development` (`true`); the local Compose build passes `VITE_DEMO_MODE=true`; the default build and production Compose pass `false`. The demo-only seed password is documented in `README.md`, not shipped in the frontend bundle.
- `lib/api.ts` keeps the access token in a module-level variable only. No access token is written to `sessionStorage` or `localStorage`. Requests include `credentials: 'include'` so the refresh cookie is sent. On load, `lib/auth.tsx` calls `/api/auth/refresh`; on a 401, `api.ts` calls `refreshSession()` once, which uses a single-flight promise to avoid parallel rotation races, then retries the request.
- `RequireRole.tsx` redirects unauthenticated users to `/login` with a validated `next` path and blocks wrong roles with a clear message. Guards are UX only; the API enforces access.
- `App.tsx` exposes public routes (`/`, `/offers`, `/offers/:offerId`, `/stores`, `/stores/:slug`, `/how-it-works`, `/for-stores`, `/faq`, `/contact`, `/terms`, `/privacy`, `/login`, `/register`, `/forgot-password`, `/reset-password`) and guarded routes for `/account`, `/account/reservations`, `/reservation/:reference`, `/retailer`, and `/admin`.
- Navigation follows role: guests see Search, Stores, How it works, For stores; customers get a mobile bottom tab bar (Search, Stores, Reservations, Account); retailers get Pickups, Catalogue, Store profile tabs; admins get Overview, Stores, Accounts, Ledger tabs. `AppShell.tsx` includes a skip link, title updates, a mobile drawer with focus handling, and an account menu.
- Reservation page: treats `payment=cancel` and `payment=cancelled` as cancelled, shows paid/cancelled/expired refund states, and offers a refund action for cancelled or expired reservations that received a late payment. The demo guide copy describes pickup codes and manual/Stripe deposits and is gated by demo mode.
- Error handling: 401 clears the in-memory session and prompts sign in; 403 shows a not-allowed message; 409 shows the business conflict; 429 asks the user to wait. Never render, log, or persist tokens in artifacts or reports. Never display passwords in the UI.

## Demo accounts

Seed identities (email and role only; demo-only public seed password in `README.md`):

| Email | Role | Store scope |
| --- | --- | --- |
| `shopper@floorfinder.demo` | customer | Own reservations |
| `retailer@floorfinder.demo` | retailer | Westside Floors, Mississauga |
| `admin@floorfinder.demo` | admin | All stores |

Seed password comes from config or environment (`DEMO_USER_PASSWORD`) and is a public demo-only value documented in `README.md`. Real secrets are never documented. Seed data is created only when `SEED_DEMO_DATA=true`. See [demo-data.md](../04-project-context/demo-data.md).

## Verification and review evidence

- Backend: 106 passed with PostgreSQL 17. Covers OAuth2 login/register, refresh rotation and reuse rejection, logout, password reset tokens, password reset rate limits, profile PATCH, role boundaries, ownership, store scope, pickup-code and payment-method rules, webhook paid status/amount/currency, late-payment refundability, expired-hold stock recheck, superseded session expiry, admin self and last-admin guards, CSV formula neutralization, rate limiting, proxy IP resolution, config fail-closed validation including placeholder Stripe secrets and SMTP STARTTLS, security headers, readiness detail hiding, request IDs, and migrations. Verified by Overseer and independent rerun recorded on the task board.
- Frontend: `npm run build` (`tsc --noEmit && vite build`) passes. Production Playwright e2e PASSED 236/236 checks with 43 screenshots in [e2e-report.md](../09-artifacts/walkthrough/e2e-report.md); the prior phase recorded 64/64 checks.
- MCP: 136 unit/stdio tests passed. Production live smoke PASSED 19/19 checks in [mcp-integration-report.md](../09-artifacts/walkthrough/mcp-integration-report.md). See [mcp-server.md](mcp-server.md).
- Reviews: production security review v2 (W-06) final verdict PASS after remediation of all findings; code review v2 (W-07) final verdict accept with follow-ups and no blockers (R1-R4 fixed with 106 backend tests). Fixes verified: SMTP certificate validation and STARTTLS requirement, Stripe placeholder rejection, CSV formula neutralization, `/api/ready` detail hiding, password reset rate limits, webhook paid status/amount/currency and current-session expiry checks, late-payment recording/refunds, stock recheck, 60-second expiry buffer, loopback web port, image CSP, query-free web logs, checkout return handling, and demo guide copy. Remaining accepted limitations are in [known-issues.md](../07-memory/known-issues.md); reviews are [security-review-v2.md](../09-artifacts/reviews/security-review-v2.md) and [code-review-v2.md](../09-artifacts/reviews/code-review-v2.md).
- Deployment: [docs/DEPLOYMENT.md](../../docs/DEPLOYMENT.md) covers loopback web port, TLS/HSTS edge, secrets and placeholder rejection, SMTP TLS requirement, password reset limits, bootstrap admin, migrations, Stripe webhook behavior, backups, rollback, and accepted operating caveats.
