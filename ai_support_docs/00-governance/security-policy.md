# Security policy

Canonical security rules for FloorFinder and its agent support layer. This file is the single source of truth for security non-negotiables. Architecture detail lives in [05-architecture/authentication-authorization.md](../05-architecture/authentication-authorization.md) and the production contract in [05-architecture/production-api-additions.md](../05-architecture/production-api-additions.md).

## 1. Secrets

- Never write passwords, database credentials, JWT signing keys, bearer tokens, API keys, webhook secrets, or private URLs into any file in this repo, including docs, tests, fixtures, logs, screenshots, and commit messages.
- Never copy real credentials from `.env`, `.env.production`, Docker Compose, CI settings, or shell history into a document. Document the environment variable name and its purpose only.
- Allowed secret inputs are environment variables: `DATABASE_URL`, `TEST_DATABASE_URL`, `TARGET_DATABASE_URL`, `ADMIN_DATABASE_URL`, `JWT_SECRET_KEY`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `SMTP_PASSWORD`, `SMTP_USERNAME`, `BOOTSTRAP_ADMIN_PASSWORD`, `DEMO_USER_PASSWORD`, and `FLOORFINDER_API_TOKEN`. Non-secret configuration names include `CORS_ORIGINS`, `ENVIRONMENT`, `JWT_ISSUER`, `ACCESS_TOKEN_EXPIRE_MINUTES`, `REFRESH_TOKEN_EXPIRE_DAYS`, `PASSWORD_RESET_EXPIRE_MINUTES`, `COOKIE_SECURE`, `SEED_DEMO_DATA`, `PAYMENTS_PROVIDER`, `STRIPE_API_BASE_URL`, `FRONTEND_URL`, `RESERVATION_HOLD_MINUTES`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM`, `SMTP_STARTTLS`, `BOOTSTRAP_ADMIN_EMAIL`, `BOOTSTRAP_ADMIN_NAME`, `TRUSTED_PROXY_IPS`, `LOG_LEVEL`, `LOGIN_*`, `REGISTER_*`, `PASSWORD_RESET_*`, `VITE_API_BASE_URL`, `VITE_DEMO_MODE`, and the remaining `FLOORFINDER_*` MCP variables.
- `JWT_SECRET_KEY` is required with at least 32 characters, has no source fallback, and rejects the example placeholder. When `PAYMENTS_PROVIDER=stripe`, Stripe keys and webhook secrets are required and values containing placeholder markers (`change_me`, `change-me`, `replace_me`, `replace-me`, `placeholder`, `your_`) are rejected. Never paste real keys into docs, tests, or review artifacts.
- `.env` and `.env.production` files are ignored by git. Example files carry placeholder values, never live ones. `frontend/.env.development` contains only `VITE_DEMO_MODE=true` and is allowed to be tracked; it is not a secret.
- Demo login accounts are listed by email and role. The demo-only seed password is intentionally public in `README.md` for sample data and can be overridden with `DEMO_USER_PASSWORD`; real secrets, tokens, and database credentials are never documented or committed.

## 2. Authentication and sessions

- Implemented: OAuth2 password flow issuing short-lived HS256 JWT access tokens (15 minutes default) plus rotating refresh tokens. Endpoints: `POST /api/auth/login`, `POST /api/auth/register`, `POST /api/auth/refresh`, `POST /api/auth/logout`, `POST /api/auth/forgot-password`, `POST /api/auth/reset-password`, `GET /api/auth/me`, and `PATCH /api/auth/me`.
- Refresh token: random value stored only as a SHA-256 hash with a family id, delivered in the `ff_refresh` cookie (`HttpOnly`, `SameSite=Lax`, `Path=/api/auth`, `Secure` in production/staging or when `COOKIE_SECURE=true`). Rotation revokes the old token; reuse of a revoked token returns 401 and revokes the family. Logout revokes and clears the cookie.
- Access tokens are kept in browser memory only, not in `sessionStorage` or `localStorage`. The frontend refreshes on load through the cookie and shares one refresh request across parallel 401s.
- Passwords are hashed with Argon2. Plaintext or reversible storage is forbidden. Password reset tokens are random, stored as SHA-256 hashes, single-use, time-limited (60 minutes default), and revoke existing refresh sessions on reset.
- Access tokens travel in `Authorization: Bearer <token>` and are validated on every protected request. Never accept identity from request bodies or query strings. Protected requests re-read the user row, so inactive accounts and role changes take effect immediately. An access token issued before logout or password reset remains valid until its short expiry; keep access token lifetimes at 15 minutes or less.
- Login failures return generic messages. Do not reveal whether an email exists. Forgot-password always returns a generic `202` response and is rate limited per IP and per hashed email; reset-password is rate limited per IP.
- Never log passwords, tokens, authorization headers, reset tokens, pickup codes, or full request bodies containing them. The web Nginx access log format omits query strings; edge proxies should do the same or skip `/reset-password`.

## 3. Authorization

- Server-side role checks are mandatory. Roles: `customer`, `retailer`, `admin`.
- Retailer access is store-scoped. A retailer reads and writes only lots, inventory, catalogue imports, and reservations for its own location, and confirms pickups only for its store with the customer's pickup code. Retailer responses omit `pickup_code` and `qr_code_svg`.
- Customers own their reservations. Reads, payment, cancellation, and listing are limited to the owner; payment requires the reservation owner. Admin and retailer roles cannot cancel a customer reservation.
- Demo reset and admin overview, stores, accounts, ledger, export, and refund are admin-only. Demo reset is registered only when `SEED_DEMO_DATA=true`; production and staging reject demo seeding.
- Pickup confirmation requires `reserved` plus `paid` or `not_required`, a matching pickup code, and the retailer's store. Wrong codes by reference return 403; unknown codes at the store return 404; completed retries are idempotent.
- Hiding a button or route in the frontend is not authorization. Every protected endpoint enforces access again.
- Deny by default. New endpoints start protected unless explicitly classed as public in [05-architecture/api-contract.md](../05-architecture/api-contract.md).

## 4. Payments

- Stripe secrets are server-side only and sent only to the configured Stripe API base over HTTPS. Provider errors return safe messages without keys or raw upstream bodies.
- `POST /api/payments/stripe/webhook` verifies the raw body `Stripe-Signature` with HMAC-SHA256 and a 300-second timestamp tolerance before parsing. Invalid or missing signatures return 400; unknown event types return 200.
- `checkout.session.completed` requires `payment_status=paid`, `amount_total` equal to the deposit in cents, and `currency=cad`. `checkout.session.expired` applies only to the reservation's current `payment_reference`; superseded Checkout Sessions are ignored or expired when a payment is retried.
- Late payments for cancelled or expired reservations are recorded as `paid`, hold no stock, and remain refundable by the customer or an admin. Completed sales cannot be refunded through the ledger endpoint.
- The browser redirect after Checkout is never treated as proof of payment. A 60-second buffer is added to Checkout expiry so Stripe's 30-minute minimum is satisfied.
- Local and test runs use the manual provider, which creates `reserved` / `not_required` reservations with the deposit collected in store. Production and staging require Stripe and fail closed without real keys.

## 5. API hardening

- Rate limits: atomic in-memory sliding-window limiters for login (account and IP), registration (IP), forgot-password (IP and hashed email), and reset-password (IP). Keys are hashed and bounded with stale-key eviction; acquire is atomic before verification; trusted-proxy IP resolution uses `TRUSTED_PROXY_IPS` and walks `X-Forwarded-For` right-to-left. Counters reset on restart and are per process; run one API instance or use a shared store such as Redis before multi-instance. Refresh and pickup-confirm are not separately rate limited.
- Validation: request bodies use Pydantic limits; image URLs must be http(s) or site-relative (no `javascript:` or protocol-relative); CSV imports are capped at 1 MB with required headers and per-row validation; admin ledger CSV export neutralizes cells starting with `=`, `+`, `-`, `@`, tab, or CR.
- Headers: API responses send `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, `Cache-Control: no-store`, `X-Request-ID`, and HSTS when HTTPS is detected. Web Nginx sends a Content-Security-Policy (`img-src 'self' data: https:`), frame denial, nosniff, referrer and permissions policies, and `server_tokens off`. HSTS behind the production TLS proxy is expected at the edge.
- CORS uses an explicit allowlist with credentials for the refresh cookie; production and staging reject wildcard origins. `/docs`, `/redoc`, and `/openapi.json` are disabled in production and staging.
- Email: SMTP uses STARTTLS with `ssl.create_default_context()` certificate verification. Production and staging require `SMTP_STARTTLS=true` when `SMTP_HOST` is set, and SMTP login is refused without STARTTLS. Without `SMTP_HOST`, notifications are logged with masked recipient and no body or secrets. SMTP delivery is synchronous in the request path (accepted limitation).
- Production and staging also require `SEED_DEMO_DATA=false`, `PAYMENTS_PROVIDER=stripe`, Stripe keys, HTTPS `FRONTEND_URL`, explicit CORS, and secure cookies; startup fails closed otherwise. `/api/ready` returns only `status` in production and staging.
- Use parameterized queries and the existing session and row-lock patterns for stock and reservations. Stripe and SMTP calls inside locked transactions or request handlers are accepted limitations for the single-host deployment; move them to background tasks or out-of-lock phases before higher concurrency.

## 6. Data handling

- Sample data only in the demo and dummy database. Do not load real customer or store data into development environments.
- Dummy PostgreSQL runs on localhost port 5434 with credentials supplied through environment variables only.
- MCP clients use a bearer token bound to the authenticated REST API. The MCP server never connects directly to the database and holds no extra privilege. Pickup codes are passed only in confirmation request bodies and are never logged.
- Store and lot images are URLs; there is no object-storage upload or audit-log table yet.

## 7. Evidence and review

- Security-sensitive changes require a review under [06-workflows/security-review.md](../06-workflows/security-review.md).
- Reports go to `09-artifacts/` and never include secret values, only variable names and findings.
- If a secret is exposed, stop, redact it, rotate it, and record the incident without the value.

## 8. Current status

- `verified` 2026-12-26: JWT and rotating refresh sessions, `HttpOnly` refresh cookie with in-memory access token, Argon2 hashes, password reset with rate limits, RBAC and store scoping, ownership checks, admin-only reset and management, payment webhook verification, pickup-code verification and retailer redaction, atomic rate limiting with trusted-proxy resolution, fail-closed config, SMTP certificate verification, CSV formula neutralization, security headers, CSP, query-free web access logs, and guarded frontend routes.
- Verified by 106 backend tests against PostgreSQL 17, 136 MCP tests, the frontend production build, production Playwright e2e PASSED 236/236 with 43 screenshots in [e2e-report.md](../09-artifacts/walkthrough/e2e-report.md), live MCP smoke PASSED 19/19 in [mcp-integration-report.md](../09-artifacts/walkthrough/mcp-integration-report.md), and the review artifacts [security-review-v2.md](../09-artifacts/reviews/security-review-v2.md) (final verdict PASS, all findings resolved) and [code-review-v2.md](../09-artifacts/reviews/code-review-v2.md) (final verdict accept with follow-ups, no blockers; R1-R4 fixed by the Overseer with 106 backend tests).
- Accepted limitations and production follow-ups: in-memory rate limiter, registration email enumeration, access tokens valid until short expiry, synchronous Stripe/SMTP calls, nginx root master and no web healthcheck, HSTS at the edge proxy, lazy hold expiry, no audit log or object storage, live Stripe/SMTP verification. See [07-memory/known-issues.md](../07-memory/known-issues.md) and [docs/DEPLOYMENT.md](../../docs/DEPLOYMENT.md).
