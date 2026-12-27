# Skill: auth and security

## When to load

- Implementing or reviewing authentication, sessions, roles, permissions, ownership, or store scoping.
- Adding or changing login, register, refresh, logout, password reset, me, or profile behavior.
- Touching rate limits, security headers, CORS, CSP, Swagger/OpenAPI auth docs, webhook signatures, or pickup verification.
- Handling environment variables, secrets, SMTP TLS, Stripe keys, or database credentials.

## Status

- `verified` 2026-12-26: short-lived HS256 JWT access tokens (15 minutes default), rotating refresh tokens in an `HttpOnly` `ff_refresh` cookie (`SameSite=Lax`, `Path=/api/auth`, `Secure` in production/staging), reuse detection that revokes the token family, logout revocation, hashed single-use password reset tokens, Argon2 hashes via pwdlib, roles `customer`, `retailer`, `admin`, store-scoped retailer access, owned reservations, admin-only management and demo reset, rate limits for login, registration, forgot-password, and reset-password, trusted proxy handling, security headers, CSP in Nginx, fail-closed config, Stripe webhook signature and payment-field validation, pickup-code verification, and Swagger/OpenAPI in development and test.
- Verified by 106 backend tests against PostgreSQL 17, the 136-test MCP suite, the frontend production build, production Playwright e2e PASSED 236/236 with 43 screenshots, and live MCP smoke PASSED 19/19. Production security review v2 final verdict is PASS (all findings resolved); code review v2 is accepted with follow-ups and no blockers (R1-R4 fixed with 106 tests). See [e2e-report.md](../09-artifacts/walkthrough/e2e-report.md), [mcp-integration-report.md](../09-artifacts/walkthrough/mcp-integration-report.md), [security-review-v2.md](../09-artifacts/reviews/security-review-v2.md), and [code-review-v2.md](../09-artifacts/reviews/code-review-v2.md).
- `accepted` / follow-up: in-memory per-process rate limiter, refresh and pickup-confirm not separately rate limited, registration `409` email enumeration, access tokens valid until short expiry after logout or reset, synchronous Stripe and SMTP calls, nginx root master and no web healthcheck, HSTS at the edge proxy. See [known-issues.md](../07-memory/known-issues.md).

## Rules

- Password hashing: Argon2 only. No plaintext, reversible encryption, or fast unsalted hashes.
- Auth endpoints: `POST /api/auth/login` (OAuth2 password form), `POST /api/auth/register`, `POST /api/auth/refresh`, `POST /api/auth/logout`, `POST /api/auth/forgot-password`, `POST /api/auth/reset-password`, `GET /api/auth/me`, `PATCH /api/auth/me`.
- Access tokens: short-lived HS256 JWT with `sub`, `role`, `iat`, `exp`, `iss`, signed with `JWT_SECRET_KEY` (required, at least 32 characters, placeholder rejected, no source default). Never accept user identity from request body or query. Protected requests re-read the user row, so inactive users are rejected and role changes take effect immediately; an existing access token still authenticates the same active user until expiry (keep TTL at 15 minutes or less).
- Refresh tokens: random value stored only as a SHA-256 hash with a family id, delivered in the `ff_refresh` cookie (`HttpOnly`, `SameSite=Lax`, `Path=/api/auth`, `Secure` in production/staging or `COOKIE_SECURE=true`). Rotation revokes the old token; reuse returns 401 and revokes the family. Logout revokes and clears the cookie. Password reset and admin password/role/active changes revoke refresh sessions.
- Frontend storage: access token in memory only; never write access tokens to `sessionStorage` or `localStorage`. The API client sends credentials for the refresh cookie and uses a single-flight refresh retry on 401.
- Config fails closed: `ENVIRONMENT` allowlist (`development`, `test`, `production`, `staging`); `JWT_SECRET_KEY` required; `PAYMENTS_PROVIDER` must be `manual` or `stripe`; Stripe keys required when Stripe is enabled and values with placeholder markers (`change_me`, `change-me`, `replace_me`, `replace-me`, `placeholder`, `your_`) are rejected. Production and staging require `SEED_DEMO_DATA=false`, `PAYMENTS_PROVIDER=stripe`, HTTPS `FRONTEND_URL`, explicit non-wildcard `CORS_ORIGINS`, and `SMTP_STARTTLS=true` when `SMTP_HOST` is set; API docs and demo reset are disabled and cookies are `Secure` by default.
- Authorization is server-side and deny-by-default. Roles:
  - `customer`: own profile, public catalog and stores, create/list/read/pay/cancel own reservations.
  - `retailer`: own store locations and inventory, lot create/update/deactivate, CSV import, stock updates, sold out, confirm pickups with the pickup code for own store only. Retailer responses omit `pickup_code` and QR data.
  - `admin`: overview, stores, accounts, ledger, CSV export, deposit refunds, and demo reset when seeded.
- Store scoping: derive the retailer store from the authenticated identity. Never trust `location_id` or `lot_id` alone for access.
- Ownership: reservation reads, payment, and cancellation require the owning customer or an allowed staff role. Do not leak whether another user's reference exists; return 404 to non-owners.
- Payments: Stripe Checkout via direct `httpx` calls; webhook `POST /api/payments/stripe/webhook` verifies raw-body HMAC-SHA256 with a 300-second tolerance, requires `payment_status=paid`, matching deposit cents, and `cad` currency for completion, and applies expiry only to the current `payment_reference`. Late payments for cancelled or expired holds stay recorded as paid and are refundable. The browser redirect is never proof of payment.
- Pickup codes: unique 8-character unambiguous codes, QR payload `floorfinder-pickup:{reference}:{pickup_code}`, store-scoped confirmation, requires `reserved` plus paid or in-store deposit, idempotent on completed, codes never returned to retailers or logged.
- Rate limits: atomic acquire before verification, hashed account keys, bounded key count with stale sweep, success releases only its own IP attempt and clears account history. Login and register are limited; forgot-password is limited per IP and hashed email; reset-password is limited per IP. Counters are in-memory per process; restart resets them. Refresh and pickup-confirm are not separately limited. Trust `X-Forwarded-For` only from `TRUSTED_PROXY_IPS` and walk right-to-left; Nginx appends with `$proxy_add_x_forwarded_for` and uses a query-free access log format.
- Email: SMTP STARTTLS uses `ssl.create_default_context()` and refuses login without STARTTLS; production and staging require STARTTLS when `SMTP_HOST` is set. Log fallback masks recipients and never logs bodies, tokens, pickup codes, or passwords.
- CSV export: neutralize cells beginning with `=`, `+`, `-`, `@`, tab, or CR. `/api/ready` returns only `status` in production and staging.
- Login errors stay generic. Do not expose stack traces or database errors. OpenAPI must document bearer auth, roles, and error responses so Swagger Authorize works for reviewers and MCP clients.
- Env var names only: `DATABASE_URL`, `TEST_DATABASE_URL`, `CORS_ORIGINS`, `ENVIRONMENT`, `JWT_SECRET_KEY`, `JWT_ISSUER`, `ACCESS_TOKEN_EXPIRE_MINUTES`, `REFRESH_TOKEN_EXPIRE_DAYS`, `PASSWORD_RESET_EXPIRE_MINUTES`, `COOKIE_SECURE`, `SEED_DEMO_DATA`, `DEMO_USER_PASSWORD`, `TRUSTED_PROXY_IPS`, `PAYMENTS_PROVIDER`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_API_BASE_URL`, `FRONTEND_URL`, `RESERVATION_HOLD_MINUTES`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_FROM`, `SMTP_STARTTLS`, `BOOTSTRAP_ADMIN_*`, `LOGIN_MAX_ATTEMPTS`, `LOGIN_IP_MAX_ATTEMPTS`, `LOGIN_WINDOW_SECONDS`, `REGISTER_MAX_ATTEMPTS`, `REGISTER_WINDOW_SECONDS`, `PASSWORD_RESET_MAX_ATTEMPTS`, `PASSWORD_RESET_WINDOW_SECONDS`, `LOG_LEVEL`. No real values in docs.
- The public demo-only seed password is documented in `README.md` and overridable with `DEMO_USER_PASSWORD`; production and staging must not seed demo accounts. Real secrets never appear in docs, tests, logs, or artifacts.

## Checklist

- [x] Protected endpoints reject missing, malformed, expired, and reused tokens with 401.
- [x] Refresh rotation works; reuse revokes the family; logout, password reset, and admin changes revoke refresh sessions.
- [x] Refresh cookie is `HttpOnly`, `SameSite=Lax`, path `/api/auth`, `Secure` in production/staging; no access token in browser storage.
- [x] Wrong-role requests return 403. Cross-store retailer access returns 403 or 404 without leaking data.
- [x] Customers cannot read, pay, or cancel another customer's reservation.
- [x] Demo reset and admin management reject non-admin callers; admin self and last-admin guards hold.
- [x] Register and login validate input, hash with Argon2, and return generic login errors.
- [x] Rate limiting covers login, registration, forgot-password, and reset-password with unit, concurrency, and proxy tests.
- [x] Stripe webhook checks signature, paid status, amount, currency, current session for expiry, and late-payment refundability.
- [x] Pickup confirmation is code-checked, store-scoped, paid/manual only, idempotent, and redacted from retailer views.
- [x] Config rejects placeholder Stripe secrets and SMTP without STARTTLS in production/staging; SMTP verifies certificates.
- [x] CSV export neutralizes formula cells; `/api/ready` hides runtime details in production/staging.
- [x] Security headers present on API and web responses, including CSP in Nginx; web access log is query-free.
- [x] Swagger shows auth scheme and roles; protected routes are callable after authorizing.
- [x] No secrets in code, tests, fixtures, logs, docs, or artifacts.
- [x] Existing business rules still hold after auth changes.

## Key files

- Rules: [00-governance/security-policy.md](../00-governance/security-policy.md).
- Contract and model: [05-architecture/api-contract.md](../05-architecture/api-contract.md), [05-architecture/production-api-additions.md](../05-architecture/production-api-additions.md), [05-architecture/authentication-authorization.md](../05-architecture/authentication-authorization.md), [ADR-0002](../05-architecture/decisions/ADR-0002-jwt-rbac-security.md), [ADR-0006](../05-architecture/decisions/ADR-0006-production-hardening.md).
- Backend areas: `backend/app/main.py`, `config.py`, `security.py`, `auth_deps.py`, `auth_service.py`, `rate_limit.py`, `payments.py`, `notifications.py`, `services.py`, `catalogue_service.py`, `admin_service.py`, `routers/`, `backend/tests/`.
- Frontend areas: `frontend/src/lib/api.ts`, `lib/auth.tsx`, `lib/config.ts`, `components/AppShell.tsx`, `components/RequireRole.tsx`, `pages/LoginPage.tsx`, `App.tsx`, `frontend/nginx.conf`.
- Deployment: [docs/DEPLOYMENT.md](../../docs/DEPLOYMENT.md).
- Reviews: [security-review-v2.md](../09-artifacts/reviews/security-review-v2.md), [code-review-v2.md](../09-artifacts/reviews/code-review-v2.md).
