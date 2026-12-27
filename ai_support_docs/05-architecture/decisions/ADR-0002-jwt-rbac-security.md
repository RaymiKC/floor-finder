# ADR-0002: JWT auth, RBAC, store scoping, and API hardening

- Status: accepted, implemented and verified on 2026-12-26
- Date: 2026-12-26
- Owners: Architect, Security specialist
- Related: [authentication-authorization.md](../authentication-authorization.md), [api-contract.md](../api-contract.md), [security-policy.md](../../00-governance/security-policy.md)

## Context

The baseline prototype has no accounts. The header role switcher is a UI control, all endpoints are public, and demo reset is open. The next phase needs authenticated roles and realistic access control so the demo reflects the production security model.

Requirements from the phase brief: OAuth2 password flow with JWT, Argon2 password hashes, roles customer, retailer, admin, store-scoped retailer access, owned reservations, admin-only demo reset, rate limiting, security headers, and usable Swagger/OpenAPI. Demo login accounts replace the role switcher.

## Decision

- Identity: `users` table with email, full name, Argon2 hash, role, optional store `location_id`, active flag. Demo users are seeded; new registrations are always `customer`.
- Authentication: OAuth2 password flow at `POST /api/auth/login`, plus `POST /api/auth/register` and `GET /api/auth/me`. Short-lived HS256 JWT bearer tokens with `sub`, `role`, `iat`, `exp`, `iss`; signing key and lifetime from environment variables.
- Authorization: server-side role dependencies plus resource checks. Customers own reservations, retailers are scoped to their assigned store, admins access overview and demo reset. Unauthorized reservation lookups return 404 to prevent reference enumeration.
- Hardening: rate limits on login and register, generic login errors with dummy hash timing, security headers, restricted CORS, admin-only reset, OpenAPI security scheme for Swagger.
- Frontend: replace the role switcher with login, logout, and role-aware navigation. Guards are UX only; API enforces access.

## Consequences

- Positive: realistic demo, clear role model, tokens work for both browser and MCP clients, OpenAPI remains the single contract, and server-side scoping protects data even if UI is bypassed.
- Tradeoffs: in-memory rate limiter is per process and resets on restart, so production needs a shared store. `JWT_SECRET_KEY` is required in every environment with at least 32 characters and has no source fallback; unknown environments fail startup. The demo-only seed password is public in `README.md` for local sample data; production and staging require `SEED_DEMO_DATA=false`, which disables demo accounts, demo reset, and API docs.
- Rate limiting: acquire is atomic under one lock before verification; successful sign-in releases only its own IP attempt and clears the account history; account keys are hashed; stale keys and key count are bounded; client IP trusts `X-Forwarded-For` only from `TRUSTED_PROXY_IPS` and walks it right-to-left.
- Risks accepted for local demo: `sessionStorage` token storage, Swagger UI persisted authorization in development, registration 409 email-existence disclosure, stateless tokens without revocation.
- Follow-ups: refresh tokens, password reset, account lockout, persistent rate limiting, shared token revocation, audit logging, non-enumerating registration. Tracked in backlog.

## Alternatives considered

- Server-side sessions with cookies: strong browser security, but less direct for MCP and API clients, and needs CSRF handling.
- External identity provider: good for production, too heavy for a local demo phase.
- API keys only: poor fit for user roles and ownership.
- Trusting `location_id` from requests: rejected; store scope must come from the token identity.

## Status notes

Implemented and verified on 2026-12-26. Backend: 44 PostgreSQL-backed tests pass (including auth, RBAC, ownership, store scope, cross-store confirmation 404, rate limits, proxy IP resolution, config fail-closed validation). Frontend: `npm run build` passes and the Playwright walkthrough passes 64/64 checks including login, role switch, registration, route guards, Swagger OAuth2, role-specific pickup-pass actions, and mobile. MCP: 135 tests and 19/19 live checks. Code review and security review findings were addressed or recorded as accepted local-demo risks in [known-issues.md](../../07-memory/known-issues.md). See [current-state.md](../../07-memory/current-state.md).
