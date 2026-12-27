# Skill: auth and security

## When to load

- Implementing or reviewing authentication, roles, permissions, ownership, or store scoping.
- Adding or changing login, register, me, logout, or token refresh behavior.
- Touching rate limits, security headers, CORS, or Swagger/OpenAPI auth docs.
- Handling environment variables, secrets, or database credentials.

## Status

- `verified` 2026-12-26: OAuth2 password flow with JWT bearer tokens, Argon2 hashes via pwdlib, roles `customer`, `retailer`, `admin`, store-scoped retailer access, owned reservations, admin-only demo reset, atomic rate limiting with trusted proxy handling, security headers, CSP in Nginx, and Swagger/OpenAPI in development and test.
- Verified by 44 backend tests, the 64/64 Playwright walkthrough, the 135-test MCP suite and 19/19 live MCP checks, and security and code reviews.
- `planned` for production: shared rate-limit store, non-enumerating registration, httpOnly cookie or refresh-token design, revocation, MFA, password reset, and audit logging.

## Rules

- Password hashing: Argon2 only. No plaintext, reversible encryption, or fast unsalted hashes.
- Auth endpoints: `POST /api/auth/login` (OAuth2 password form), `POST /api/auth/register`, `GET /api/auth/me`. Logout is client-side token clearing.
- Tokens: short-lived HS256 JWT with `sub`, `role`, `iat`, `exp`, `iss`, signed with `JWT_SECRET_KEY` (required, at least 32 characters, no source default). Never accept user identity from request body or query.
- Config fails closed: `ENVIRONMENT` allowlist (`development`, `test`, `production`, `staging`); production and staging require `SEED_DEMO_DATA=false` and disable API docs and demo reset.
- Authorization is server-side and deny-by-default. Roles:
  - `customer`: own profile, search and quote, create reservation, read and cancel own reservations.
  - `retailer`: read own store locations and inventory, update own lots, mark sold out, confirm sales for own store only.
  - `admin`: admin overview, all referrals, demo reset when seeded.
- Store scoping: derive the retailer store from the authenticated identity. Never trust `location_id` or `lot_id` alone for access.
- Ownership: reservation reads and cancellation require the owning customer or an allowed staff role. Do not leak whether another user's reference exists; return 404 to non-owners.
- Rate limits: atomic acquire before verification, hashed account keys, bounded key count with stale sweep, success releases only its own IP attempt and clears account history; trust `X-Forwarded-For` only from `TRUSTED_PROXY_IPS`; Nginx overwrites it with `$remote_addr`.
- Login errors stay generic. Do not expose stack traces or database errors.
- OpenAPI: document bearer auth, role requirements, and error responses so Swagger Authorize works for reviewers and MCP clients.
- Env var names only: `DATABASE_URL`, `TEST_DATABASE_URL`, `CORS_ORIGINS`, `ENVIRONMENT`, `JWT_SECRET_KEY`, `JWT_ISSUER`, `ACCESS_TOKEN_EXPIRE_MINUTES`, `SEED_DEMO_DATA`, `DEMO_USER_PASSWORD`, `TRUSTED_PROXY_IPS`, `LOGIN_MAX_ATTEMPTS`, `LOGIN_IP_MAX_ATTEMPTS`, `LOGIN_WINDOW_SECONDS`, `REGISTER_MAX_ATTEMPTS`, `REGISTER_WINDOW_SECONDS`. No real values in docs.
- The public demo-only seed password is documented in `README.md` and overridable with `DEMO_USER_PASSWORD`; production and staging must not seed demo accounts. Real secrets never appear in docs, tests, logs, or artifacts.

## Checklist

- [x] Protected endpoints reject missing, malformed, and expired tokens with 401.
- [x] Wrong-role requests return 403. Cross-store retailer access returns 403 or 404 without leaking data.
- [x] Customers cannot read or cancel another customer's reservation.
- [x] Demo reset and admin overview reject non-admin callers.
- [x] Register and login validate input, hash with Argon2, and return generic login errors.
- [x] Rate limiting covers login and registration with unit, concurrency, proxy, and endpoint tests.
- [x] Security headers present on API and web responses, including CSP in Nginx.
- [x] Swagger shows auth scheme and roles; protected routes are callable after authorizing.
- [x] No secrets in code, tests, fixtures, logs, docs, or artifacts.
- [x] Existing business rules still hold after auth changes.

## Key files

- Rules: [00-governance/security-policy.md](../00-governance/security-policy.md).
- Contract and model: [05-architecture/api-contract.md](../05-architecture/api-contract.md), [05-architecture/authentication-authorization.md](../05-architecture/authentication-authorization.md), [05-architecture/decisions/ADR-0002-jwt-rbac-security.md](../05-architecture/decisions/ADR-0002-jwt-rbac-security.md).
- Backend areas: `backend/app/main.py`, `backend/app/config.py`, `backend/app/security.py`, `backend/app/auth_deps.py`, `backend/app/rate_limit.py`, `backend/app/routers/`, `backend/tests/`.
- Frontend areas: `frontend/src/lib/api.ts`, `frontend/src/lib/auth.tsx`, `frontend/src/components/AppShell.tsx`, `frontend/src/components/RequireRole.tsx`, `frontend/src/pages/LoginPage.tsx`, `frontend/src/App.tsx`, `frontend/nginx.conf`.
