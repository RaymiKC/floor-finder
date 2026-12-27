# Authentication and authorization

Current design and verified implementation of FloorFinder auth. Rules are owned by [security-policy.md](../00-governance/security-policy.md). Endpoint list is owned by [api-contract.md](api-contract.md).

## Status (`verified`, 2026-12-26)

- Backend auth modules are implemented: `security.py` (Argon2 hashing via pwdlib, JWT create and decode), `auth_deps.py` (current user and role dependencies), `rate_limit.py`, and `routers/auth.py`.
- `User` model, `users` table, demo users seed, and protected router dependencies are implemented. `User` and `Reservation.customer_user_id` are in the schema.
- Tests: `backend/tests/` passes 44 tests against PostgreSQL 17, including `test_auth_and_security.py` (OAuth2 OpenAPI scheme, demo login and me, register with hashed password, protected endpoints, role boundaries, owner and store scoping, login and register rate limits, inactive login, security headers), `test_rate_limit_and_ip.py`, and `test_config_validation.py`. The suite is re-runnable against the same test database because the fixture cleans non-demo users.
- Frontend: `LoginPage.tsx` (login and register modes, demo accounts listed by email and role), `lib/auth.tsx`, `RequireRole.tsx`, `/login`, guarded routes, header user chip, and role-switch login are verified by the Playwright walkthrough (64/64 checks) and `npm run build`.
- Reviews: code review findings were addressed (test isolation, proxy IP, atomic limiter, stale-key eviction, IP bucket reset, role-specific pickup-pass actions, MCP smoke script). Security review findings were addressed or recorded as accepted local-demo risks; see [09-artifacts/README.md](../09-artifacts/README.md).
- Pre-auth behavior (all endpoints public, header role switcher as UX only) is retired.

## Password handling

- Hashing: pwdlib recommended configuration (Argon2). Hashes stored in `User.hashed_password`. Plaintext is never stored or logged.
- Registration policy: email valid, full name 2 to 120 characters with normalized spacing, password 10 to 128 characters with uppercase, lowercase, number, and symbol.
- Login compares against a dummy hash when the email does not exist to reduce timing differences. Failure message is generic: "Incorrect email or password."
- Inactive users cannot sign in.
- Registration creates role `customer` only. Retailer and admin accounts come from seed or admin tooling.

## Tokens

- Signed JWT, HS256. Claims: `sub` (user id), `role`, `iat`, `exp`, `iss`.
- Issuer and lifetime come from settings (`JWT_ISSUER`, `ACCESS_TOKEN_EXPIRE_MINUTES`; default lifetime 60 minutes).
- Required claims on decode: `sub`, `iat`, `exp`, `iss`. Token role must be one of `customer`, `retailer`, `admin`.
- Signing key comes from `JWT_SECRET_KEY`. It is required in every environment with at least 32 characters and has no source default; startup fails closed when missing or short. `ENVIRONMENT` must be `development`, `test`, `production`, or `staging`; unknown values fail startup. Never copy key values into docs or reports.
- `production` and `staging` require `SEED_DEMO_DATA=false`; startup fails otherwise. In those environments demo data, demo reset, `/docs`, `/redoc`, and `/openapi.json` are disabled.
- Protected requests re-read the user from the database and reject missing or inactive users.

## Access matrix

| Resource or action | Public | Customer | Retailer | Admin |
| --- | --- | --- | --- | --- |
| Meta, search, offer quote | Yes | Yes | Yes | Yes |
| Register, login | Yes | n/a | n/a | n/a |
| Current profile `/api/auth/me` | No | Own | Own | Own |
| Create reservation | No | Own | No | No |
| View reservation | No | Own only | Own store only | Any |
| Cancel reservation | No | Own reserved only | No | No |
| List retailer locations | No | No | Own store only | No |
| View store inventory | No | No | Own store only | No |
| Edit stock or mark sold out | No | No | Own store lots | No |
| Confirm sale | No | No | Own store reservations | No |
| Admin overview | No | No | No | Yes |
| Demo reset | No | No | No | Yes |

If an endpoint is not listed as public, deny by default.

## Store scoping

- A retailer user has `location_id` set. Missing assignment returns 403.
- Inventory reads require `location_id` in the path to equal the user's assignment; mismatch returns 403.
- Lot stock updates, sold out, and sale confirmation pass the caller's location to service checks. A lot outside that location returns 404 `offer_not_found`, without confirming whether it exists.
- A retailer can read a reservation only if the reservation's lot belongs to the retailer's store.

## Ownership

- Reservation creation stores `customer_user_id` from the authenticated user and snapshots the display name.
- Reservation reads for customers check owner equality. Non-owners and other customers receive 404 `reservation_not_found`, not 403, to avoid reference enumeration.
- Cancellation checks owner equality and hides non-owned references with 404. Admin and retailer roles cannot cancel.

## Rate limiting

- In-memory limiter per API process, bounded to 50,000 keys with stale-key sweep and oldest-key eviction. Account keys are SHA-256 hashed, not raw emails.
- Login: counted per client IP and per account; default 5 attempts per account and 25 per IP in a 300 second window. `acquire` checks and records all keys atomically under one lock before password verification, closing the concurrent-burst gap. On success, the attempt's own entry is released from the IP key and the account key is cleared; the shared IP bucket is never reset by a successful login.
- Register: counted per client IP; default 10 attempts per hour.
- Exceeding a limit returns 429 with `Retry-After`.
- Client IP: `X-Forwarded-For` is trusted only when the socket peer is in `TRUSTED_PROXY_IPS` (default loopback; Compose adds its bridge network). The resolver walks the header right-to-left and takes the first untrusted address, so a client-supplied prefix cannot spoof the key. Nginx overwrites `X-Forwarded-For` with `$remote_addr`.
- Limitation: in-memory counts reset on restart and are not shared across workers or instances. Accepted for the local demo; move to Redis before production ([known-issues.md](../07-memory/known-issues.md) KI-005).

## Transport and headers

- Security headers on every API response: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, `Cross-Origin-Opener-Policy: same-origin`, `Cache-Control: no-store`, plus `Strict-Transport-Security` when the request is HTTPS or forwarded as HTTPS.
- CORS: explicit origin list from `CORS_ORIGINS`; methods GET, POST, PUT, OPTIONS; headers Authorization and Content-Type; credentials disabled.
- Web app headers in `frontend/nginx.conf`: `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Permissions-Policy`, `Content-Security-Policy` (`default-src 'self'`, `script-src 'self'`, `img-src 'self' data:`, `style-src 'self' 'unsafe-inline'`, `connect-src 'self'`, `frame-ancestors 'none'`), `server_tokens off`; static assets also send `nosniff`.
- Local demo traffic is HTTP. Treat HSTS as active only behind HTTPS.

## Frontend behavior (`verified`)

- `LoginPage.tsx` provides login and register modes. Demo accounts are shown by email and role only; the demo-only seed password is documented in `README.md`, not shipped in the frontend bundle.
- `lib/auth.tsx` holds the session user and token. The access token is stored in browser `sessionStorage` under the key `ff_access_token`, set on the API client with `setAccessToken`, restored at load, and cleared on logout or a 401 unauthorized event. This exposes the token to script on the page; CSP is now present and no XSS sinks were found, but the design is accepted only for the local demo and tracked as KI-013.
- `RequireRole.tsx` redirects unauthenticated users to `/login` with a `next` parameter and blocks wrong roles with a clear message. Guards are UX only; the API enforces access.
- `App.tsx` exposes `/login` and wraps reservations, retailer, and admin routes in `RequireRole`.
- The header role switcher now routes to login for the selected demo role when the current user does not match, and offers sign out. The pickup pass shows role-appropriate actions: customers can cancel or continue to role sign-in; retailers and admins see a direct workspace link and no customer cancel action.
- Never render, log, or persist tokens in artifacts or reports. Never display passwords in the UI. Only the public demo-only seed password is documented in `README.md`; real secrets stay in environment variables.
- Handle 401 by clearing session state and prompting sign in; handle 403 with a clear not-allowed message.

## Demo accounts

Seed identities (email and role only; demo-only public seed password in `README.md`):

| Email | Role | Store scope |
| --- | --- | --- |
| `shopper@floorfinder.demo` | customer | Own reservations |
| `retailer@floorfinder.demo` | retailer | Westside Floors, Mississauga |
| `admin@floorfinder.demo` | admin | All stores |

Seed password comes from config or environment (`DEMO_USER_PASSWORD`) and is a public demo-only value documented in `README.md`. Real secrets are never documented. See [demo-data.md](../04-project-context/demo-data.md).

## Verification and review evidence

- Backend: `44 passed` with PostgreSQL 17; suite re-runnable on the same test database. Covers admin-only reset, cross-store confirmation 404, inactive login, register rate limit 429, config fail-closed validation, proxy IP resolution, and atomic limiter behavior.
- Frontend: `npm run build` passes; Playwright walkthrough `64/64` checks covers login, wrong password, role-switch login, registration, sign-out, route guards, wrong-role screen, 401/403 handling, role-specific pickup-pass actions, Swagger OAuth2, and mobile.
- MCP bearer integration: 135 unit/stdio tests and 19/19 live checks against the running API. See [mcp-server.md](mcp-server.md).
- Security review: no critical findings; high findings (unconditional default JWT secret and unconditional demo admin seeding) fixed via required `JWT_SECRET_KEY`, environment allowlist, production/staging `SEED_DEMO_DATA=false`, and disabled docs/reset in production. Medium findings on rate limiting and proxy attribution fixed. Low findings recorded as accepted local-demo risks or production follow-ups. See [known-issues.md](../07-memory/known-issues.md) and [09-artifacts/README.md](../09-artifacts/README.md).
- Decision: JWT auth design [ADR-0002](decisions/ADR-0002-jwt-rbac-security.md).
