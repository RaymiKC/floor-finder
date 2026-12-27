# Security review: auth, RBAC, frontend, MCP, configuration

- Date: 2026-12-26
- Author role: Security specialist (`security-review` subagent)
- Task: T-08
- Scope: `backend/app/`, `frontend/src/`, `frontend/nginx.conf`, `mcp_server/`, `docker-compose.yml`, `.vscode/mcp.json`, `.env.example`, docs and artifacts

## Summary

No critical findings. Two high findings affected default configuration (unconditional fallback JWT secret and unconditional demo admin seeding); both are fixed with fail-closed startup validation and production/staging demo-seed rejection. The medium finding on rate limiting and proxy attribution is fixed. Low findings were either fixed (Swagger exposure) or recorded as accepted local-demo risks with production follow-ups. Authentication, authorization, ownership, store scoping, CORS, CSP, MCP read-only defaults, and token redaction were verified sound.

## Scope and environment

Local prototype against PostgreSQL 17 on `localhost:5434`, API `http://127.0.0.1:8000`, Vite `http://127.0.0.1:5173`, Chrome 159. Values, credentials, and tokens are not recorded.

## Method or commands

- Read-only review plus targeted probes by the security specialist.
- Verified by `pytest` (44), `npm run build`, Playwright walkthrough (64/64), MCP tests (135), live MCP smoke (19/19), and `docker compose config --quiet` with a temporary non-secret secret value.
- Signed-token and open-route probes were repeated after fixes; config validation is covered by `backend/tests/test_config_validation.py`.

## Results

### Finding summary

| # | Severity | Area | Finding | Disposition |
| --- | --- | --- | --- | --- |
| 1 | HIGH | Config / JWT | Source default JWT secret usable outside exact `ENVIRONMENT=production`; Compose fell back to it | Fixed |
| 2 | HIGH | Demo credentials | Demo admin seeded with public default password in every environment | Fixed for production/staging; accepted for local demo |
| 3 | MEDIUM | Rate limiting | Successful login cleared IP bucket; check and record were separate; socket peer IP collapsed behind Nginx | Fixed |
| 4 | LOW | Registration | `409` confirms an email exists | Accepted local-demo risk, production follow-up |
| 5 | LOW | API docs | Swagger/OpenAPI on in every environment with persisted authorization | Fixed for production/staging |
| 6 | LOW | Token storage | JWT readable from `sessionStorage` by same-origin script | Accepted local-demo risk, production follow-up |

### Controls verified clean

- Argon2 hashing, strong registration password policy, email and name normalization, case-insensitive duplicate check, dummy hash for unknown accounts, generic login error, inactive login rejection, customer-only self-registration.
- HS256 pinned, issuer and required claims checked, expiry enforced, database user and `is_active` re-read on every request.
- RBAC, reservation ownership, 404 for non-owned references, retailer store scope from identity, cross-store lot/confirm rejection, admin-only overview and reset, admin cannot cancel as customer.
- Row locking and held-box protection in services; idempotent confirmation and one-time commission.
- CORS allowlist with credentials disabled; API security headers; Nginx CSP, frame denial, nosniff, referrer and permissions policies, `server_tokens off`.
- MCP read-only by default, write tools only with `FLOORFINDER_MCP_ALLOW_WRITES=1`, token redaction, redirects disabled, URL validation, no database driver.
- Setup script prints counts only; local `.env` is gitignored and excluded from Docker context.

## Findings and remediation

1. **JWT secret (HIGH) - fixed.** Removed `DEFAULT_JWT_SECRET`. `validate_security_settings` now requires `JWT_SECRET_KEY` of at least 32 characters in every environment, rejects the `.env.example` placeholder, allowlists `ENVIRONMENT` to `development`, `test`, `production`, `staging`, and fails unknown values. Compose uses `${JWT_SECRET_KEY:?...}` with no fallback and binds ports to `127.0.0.1`. README and `.env.example` updated. Tests cover missing, short, placeholder, and unknown-environment cases.
2. **Demo password (HIGH) - fixed for shared deployments.** Added `SEED_DEMO_DATA`; `production` and `staging` fail startup when it is true. Startup skips seeding when false, and `/api/demo/reset` is not registered. Compose remains an explicit local demo on loopback with the public demo password documented as demo-only; operators must set `SEED_DEMO_DATA=false` and provision accounts before any shared deployment.
3. **Rate limiting (MEDIUM) - fixed.** `SlidingWindowLimiter.acquire` checks and records all keys atomically under one lock before verification. Successful login releases only its own IP attempt and clears the hashed account key; the shared IP bucket is not reset. Account keys are SHA-256 hashes, keys are bounded to 50,000 with stale sweep and oldest-key eviction. `resolve_client_ip` trusts `X-Forwarded-For` only from `TRUSTED_PROXY_IPS` and walks it right-to-left; Nginx overwrites `X-Forwarded-For` with `$remote_addr`. Covered by `test_rate_limit_and_ip.py` including concurrency and spoofed prefix cases.
4. **Email enumeration (LOW) - accepted for prototype.** Registration still returns `409` with a clear message for existing accounts. Frontend UX depends on it; production should use a non-enumerating verification flow. Recorded in known issues.
5. **Swagger exposure (LOW) - fixed.** `/docs`, `/redoc`, and `/openapi.json` are disabled and demo reset is absent when `ENVIRONMENT` is `production` or `staging`. `persistAuthorization` is enabled only when docs are enabled. Development and test keep usable Swagger as requested.
6. **`sessionStorage` token (LOW) - accepted for prototype.** Nginx CSP is present and no XSS sinks were found. Production should move to httpOnly cookies with CSRF protection or memory-only tokens with refresh rotation. Tracked as KI-013.

## Evidence and links

- [code-review.md](code-review.md)
- [overseer-evaluation.md](overseer-evaluation.md)
- [authentication-authorization.md](../../05-architecture/authentication-authorization.md)
- [known-issues.md](../../07-memory/known-issues.md)
- [current-state.md](../../07-memory/current-state.md)
- Tests: `backend/tests/test_auth_and_security.py`, `test_rate_limit_and_ip.py`, `test_config_validation.py`, `test_retailer_flow.py`
- Walkthrough: [e2e-report.md](../walkthrough/e2e-report.md)
- MCP: [mcp-integration-report.md](../walkthrough/mcp-integration-report.md)

## Open items and next actions

- Production backlog: shared rate limiting, non-enumerating registration, httpOnly cookie or refresh-token design, token revocation, audit logging, secret manager, HTTPS/HSTS at edge, least-privilege database role, dependency and container scanning.
- Do not expose the local Compose stack or demo accounts beyond localhost without completing the production hardening checklist.

## Redaction check

No secrets included. No credential values, tokens, cookies, authorization headers, or connection strings are recorded.
