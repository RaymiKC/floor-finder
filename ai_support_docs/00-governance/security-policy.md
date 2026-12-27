# Security policy

Canonical security rules for FloorFinder and its agent support layer. This file is the single source of truth for security non-negotiables. Architecture detail lives in [05-architecture/authentication-authorization.md](../05-architecture/authentication-authorization.md).

## 1. Secrets

- Never write passwords, database credentials, JWT signing keys, bearer tokens, API keys, or private URLs into any file in this repo, including docs, tests, fixtures, logs, screenshots, and commit messages.
- Never copy real credentials from `.env`, Docker Compose, CI settings, or shell history into a document. Document the environment variable name and its purpose only.
- Allowed secret inputs are environment variables: `DATABASE_URL`, `TEST_DATABASE_URL`, `TARGET_DATABASE_URL`, `ADMIN_DATABASE_URL`, `CORS_ORIGINS`, `VITE_API_BASE_URL`, `JWT_SECRET_KEY`, `DEMO_USER_PASSWORD`, `TRUSTED_PROXY_IPS`, and the `FLOORFINDER_*` MCP variables. `JWT_SECRET_KEY` is required with at least 32 characters and has no source fallback.
- `.env` files are ignored by git. Example files carry placeholder values, never live ones.
- Demo login accounts are listed by email and role. The demo-only seed password is intentionally public in `README.md` for sample data and can be overridden with `DEMO_USER_PASSWORD`; real secrets, tokens, and database credentials are never documented or committed.

## 2. Authentication

- Implemented: OAuth2 password flow issuing short-lived JWT bearer tokens. Endpoints are `/api/auth/login`, `/api/auth/register`, and `/api/auth/me`.
- Passwords are hashed with Argon2. Plaintext or reversible storage is forbidden.
- Tokens travel in `Authorization: Bearer <token>` and are validated on every protected request. Never accept identity from request bodies or query strings.
- Login failures return generic messages. Do not reveal whether an email exists.
- Never log passwords, tokens, authorization headers, or full request bodies containing them.

## 3. Authorization

- Server-side role checks are mandatory. Roles: `customer`, `retailer`, `admin`.
- Retailer access is store-scoped. A retailer reads and writes only lots, inventory, and reservations for its own location.
- Customers own their reservations. Reads, cancellation, and listings are limited to the owner unless the caller is admin or the owning retailer.
- Demo reset and admin overview are admin-only. Reset is registered only when `SEED_DEMO_DATA=true`; production and staging reject demo seeding.
- Hiding a button or route in the frontend is not authorization. Every protected endpoint enforces access again.
- Deny by default. New endpoints start protected unless explicitly classed as public in [05-architecture/api-contract.md](../05-architecture/api-contract.md).

## 4. API hardening

- Implemented controls: atomic in-memory rate limiting on login and registration with bounded keys, hashed account keys, trusted-proxy IP resolution, security headers on API and Nginx, a Content-Security-Policy on the web app, strict CORS allow list, input validation, and safe error messages that do not leak stack traces.
- Production requires a shared rate-limit store and review of any third-party assets against the CSP.
- OpenAPI and Swagger must accurately show auth requirements, roles, and error responses so reviewers and MCP clients can rely on it. API docs are disabled in production and staging.
- Use parameterized queries and the existing session and row-lock patterns for stock and reservations.

## 5. Data handling

- Sample data only in the prototype and dummy database. Do not load real customer or store data.
- Dummy PostgreSQL runs on localhost port 5434 with credentials supplied through environment variables only.
- MCP clients use a bearer token bound to the authenticated REST API. The MCP server never connects directly to the database and holds no extra privilege.

## 6. Evidence and review

- Security-sensitive changes require a review under [06-workflows/security-review.md](../06-workflows/security-review.md).
- Reports go to `09-artifacts/` and never include secret values, only variable names and findings.
- If a secret is exposed, stop, redact it, rotate it, and record the incident without the value.

## 7. Current status

- `verified` 2026-12-26: JWT auth, RBAC, store scoping, ownership checks, admin-only reset, atomic rate limiting, trusted-proxy IP resolution, security headers, CSP, and guarded frontend routes. Verified by 44 backend tests, 64/64 Playwright checks, 135 MCP tests, 19/19 live MCP checks, and security and code reviews.
- Accepted local-demo risks and production follow-ups: [07-memory/known-issues.md](../07-memory/known-issues.md) and [09-artifacts/reviews/security-review.md](../09-artifacts/reviews/security-review.md).
