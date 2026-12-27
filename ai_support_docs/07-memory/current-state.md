# Current state

Snapshot date: 2026-12-27 (UTC). Labels: `verified`, `in progress`, `planned`. Update this file with evidence only.

## Summary

FloorFinder is a production-ready marketplace app with real payment lifecycle support, verified pickup codes, retailer catalogue management, admin store/account/ledger controls, customer accounts, password reset, transactional notifications, Alembic migrations, fail-closed production configuration, CI, deployment runbooks, and a mobile-first production UI. The production-readiness task board (W-01 to W-08) is complete, and the platform administrator settings panel (W-09/W-10) adds a role-gated configuration surface with encrypted write-only secrets, audit history, degraded-state handling, and platform-admin privilege guards. Accepted limitations remain documented in [known-issues.md](known-issues.md).

## Verified delivery

- **Customer flow:** public search and store discovery, whole-box comparison, registration/login with refresh-cookie sessions, account and profile management, reservation history, payment states and checkout handoff, pickup code and QR pass, cancellation and refund states, forgot/reset password, plus How it works, For stores, FAQ, Contact, Terms, and Privacy pages.
- **Retailer workspace:** store-scoped inventory, held-stock and deactivation protection, lot create/edit/stock/sold-out/deactivate, CSV import with row-level errors, pickup queue, store-scoped pickup-code confirmation, and redaction of pickup codes from retailer views.
- **Admin workspace:** overview metrics, store management, account creation and activation/suspension with self/last-admin guards, reservation ledger filters, CSV export with formula-injection sanitization, and refund handling.
- **Platform settings (platform admins only):** Admin > Platform settings is visible and API-gated only for `role=admin` accounts with `is_platform_admin=true`; regular admins cannot read/write settings or modify/reset/deactivate platform-admin accounts (`403 platform_admin_protected`). Editable runtime overrides cover payment provider, public web URL, Stripe write-only secrets, reservation hold minutes, SMTP settings/password, login/register/password-reset rate limits, and log level. Saves are validated with the fail-closed production rules, secrets are Fernet-encrypted at rest and write-only, audit history stores keys/actions/actors/times only, non-secret values restored to environment defaults clear their override, unknown fields are rejected, validation errors never echo secret input, production `frontend_url` updates must match an allowed CORS origin, and a corrupt/undecryptable stored row triggers whole-set environment fallback with `ignored_keys`, a degraded UI warning, and `409 platform_settings_degraded` on PATCH until affected keys are repaired or cleared.
- **Payments:** manual provider for local/test (deposit collected in store) and Stripe Checkout for production with card-only payment method, signed webhook handling, paid/amount/currency validation, current-session expiry, 60-second Stripe expiry buffer, expired/cancelled late-payment visibility and refundability, and idempotent state transitions.
- **Authentication and security:** short-lived HS256 access tokens (15 minutes), rotating refresh tokens in an HttpOnly SameSite=Lax cookie scoped to `/api/auth`, reuse-family revocation, logout revocation, password-reset tokens, Argon2 hashes, login/register/password-reset rate limits, trusted-proxy IP resolution, explicit CORS, security headers, CSP, query-free nginx access logs, SMTP STARTTLS certificate verification, and placeholder-secret rejection.
- **Production platform:** Alembic baseline migration, multi-stage non-root backend image running migrations before uvicorn, backend structured JSON logs and request IDs, `/api/health` and `/api/ready` (production returns status only), production Compose with internal Postgres/API and loopback-only web port, `.env.production.example`, bootstrap-admin script, CI workflow, and `docs/DEPLOYMENT.md`.
- **MCP server:** stdio MCP adapter over the authenticated REST API, read-only by default with opt-in writes, seven write tools including `confirm_sale(reference, pickup_code)` and `confirm_pickup(pickup_code)`, token redaction, and no direct database access.
- **Sample data and database:** local PostgreSQL 17 on `localhost:5434`; `floorfinder_dummy` was reset fresh, migrated through `0002_platform_settings`, and seeded with 6 store locations, 12 lots, 3 demo users, 0 reservations, 0 platform setting overrides, and 0 platform audit rows; the demo admin is a platform admin. `floorfinder_dummy_test` backs backend pytest. Credentials stay only in gitignored local env files.
- **Demo mode:** Vite dev uses `frontend/.env.development` (`VITE_DEMO_MODE=true`); production builds default to `VITE_DEMO_MODE=false`; local Compose builds with demo mode true; production Compose builds with demo mode false.
- **Public repository and project site:** <https://github.com/RaymiKC/floor-finder> (public) and <https://raymikc.github.io/floor-finder/> with refreshed production screenshots, feature overview, security, architecture, evidence, and proposal page.

## Evidence (verified 2026-12-27)

| Check | Result | Evidence |
| --- | --- | --- |
| Backend pytest against PostgreSQL 17 | 112 passed | `backend/tests/` |
| MCP unit and stdio tests | 136 passed | `mcp_server/tests/` |
| MCP live smoke against running API | 19/19 passed | [mcp-integration-report.md](../09-artifacts/walkthrough/mcp-integration-report.md) |
| Playwright production walkthrough | 290/290 passed, 0 unexpected console errors, 45 screenshots, Chrome 159, 143.2 s | [e2e-report.md](../09-artifacts/walkthrough/e2e-report.md) |
| Frontend production build | `tsc --noEmit` and Vite build pass | `frontend/` build output |
| Compose configuration | local and production configs valid (unchanged by platform settings; backend requirements changed only) | `docker compose config --quiet` |
| Migrations and seed | fresh `floorfinder_dummy` migrated to `0002_platform_settings` and seeded (6 locations, 12 lots, 3 users, 0 reservations, 0 platform rows) | Alembic + seed script |
| Security review v3 (platform settings) | final verdict PASS; 3 LOW findings addressed, no CRITICAL/HIGH/MEDIUM | [security-review-v3-platform-settings.md](../09-artifacts/reviews/security-review-v3-platform-settings.md) |
| Code review v3 (platform settings) | accept with follow-ups; 0 blockers; SF1-SF4 fixed | [code-review-v3-platform-settings.md](../09-artifacts/reviews/code-review-v3-platform-settings.md), [platform-settings-remediation.md](../09-artifacts/reviews/platform-settings-remediation.md) |
| Security review v2 | final verdict PASS; all MEDIUM/LOW findings remediated | [security-review-v2.md](../09-artifacts/reviews/security-review-v2.md) |
| Code review v2 | final verdict accept with follow-ups; no blockers; S9/S10 tracked | [code-review-v2.md](../09-artifacts/reviews/code-review-v2.md) |
| Walkthrough guides | page-by-page and function-by-function for production flows, including platform settings | [walkthrough-guide.md](../09-artifacts/walkthrough/walkthrough-guide.md), [walkthrough-guide-admin-and-api.md](../09-artifacts/walkthrough/walkthrough-guide-admin-and-api.md) |

## Environment snapshot

- Services and ports: API 8000, Vite 5173 (demo pass 5174), local Compose web 8080, production web host port `127.0.0.1:${WEB_PORT:-8080}`, dummy db 5434. Manual verification processes are stopped and ports are free.
- API docs: `/docs`, `/redoc`, `/openapi.json` in development and test; disabled in production and staging.
- Demo account emails: `shopper@floorfinder.demo` (customer), `retailer@floorfinder.demo` (retailer, Westside Mississauga), `admin@floorfinder.demo` (admin). The demo-only seed password is public in `README.md`; production and staging reject demo seeding.
- Dummy database names: `floorfinder_dummy` and `floorfinder_dummy_test`. Connection strings and passwords are not recorded here.
- Repository: <https://github.com/RaymiKC/floor-finder> (public). Project site: <https://raymikc.github.io/floor-finder/> (GitHub Pages, Actions workflow `.github/workflows/pages.yml`, source folder `docs/`).

## Accepted limitations and accepted risks

- Stripe and SMTP require real operator credentials; no live Stripe or SMTP call is exercised in tests.
- SMTP is optional; without `SMTP_HOST` notifications fall back to structured logs without secrets or full recipients.
- Rate limiting is in-memory per process; move to a shared store before multi-instance deployment.
- Stripe provider HTTP calls and SMTP delivery run synchronously on request paths (tracked as KI-034 / S9-S10).
- Provider checkout cancellation expiry is best-effort; late payments are recorded for refund but not auto-refunded.
- Access tokens remain valid until their short expiry unless the account is deactivated (DB-checked on every request).
- Store images are URLs; object storage upload is a follow-up. Production CSP allows `https:` images for retailer-supplied URLs.
- Swagger authorization persists in browser storage only in development/test; docs are disabled in production and staging.
- Registration returns `409` for an existing email; non-enumerating registration remains a future improvement.
- HSTS is expected at the TLS edge reverse proxy; nginx master runs as root and web has no separate healthcheck (KI-039).
- Demo reset restores seed lots, clears reservations and sequence, but does not delete registered non-demo users or inactive non-seed lots.
- Platform setting overrides are loaded into process memory: saves apply immediately on one API instance; multi-instance deployments require restart/rollout or a future shared reload. Overrides and audit rows are not cleared by demo reset.
- Platform provider secrets are encrypted with a key derived from `JWT_SECRET_KEY`. If any stored row cannot be decrypted/parsed (including after JWT rotation), all overrides fall back to environment defaults, `ignored_keys` reports the failing keys, and PATCH is blocked (`409 platform_settings_degraded`) until affected keys are re-entered or cleared; the UI shows a degraded warning.
- Platform settings audit history is limited to the last 50 API entries (UI shows 20) and is not a general admin/retailer audit log.
- No step-up re-authentication for sensitive platform settings changes; the platform-admin role is the trust boundary, with tightened bounds and the production CORS-origin rule reducing blast radius (KI-049).
- `DATABASE_URL`, `JWT_SECRET_KEY`, `ENVIRONMENT`, `SEED_DEMO_DATA`, `CORS_ORIGINS`, and `TRUSTED_PROXY_IPS` stay environment-managed; production `frontend_url` updates must match an allowed CORS origin.
- Open issues and production follow-ups: [known-issues.md](known-issues.md).

## Next steps

1. Provision production secrets, TLS reverse proxy, Stripe keys/webhook, SMTP credentials, and a least-privilege database role; follow [docs/DEPLOYMENT.md](../../docs/DEPLOYMENT.md). After applying `0002_platform_settings`, confirm the promoted platform-admin accounts are the intended operators (only active admins are promoted).
2. Run `scripts.bootstrap_admin` once, create stores and retailer accounts through the admin UI, confirm the Stripe webhook endpoint, and verify Platform settings in production (payments, SMTP, frontend URL matching `CORS_ORIGINS`, rate limits).
3. Present the production app and refreshed site to participating stores; capture pilot feedback and billing/payout requirements as a new task board entry.
4. Follow up on platform settings hardening: step-up re-auth (KI-049), shared runtime reload for multi-instance (KI-043), separate settings key/rotation workflow (KI-044), optional general audit log (KI-045).
