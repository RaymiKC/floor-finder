# Current state

Snapshot date: 2026-12-26. Labels: `verified`, `in progress`, `planned`. Update this file with evidence only.

## Summary

FloorFinder is now a production-ready marketplace app with real payment lifecycle support, verified pickup codes, retailer catalogue management, admin store/account/ledger controls, customer accounts, password reset, transactional notifications, Alembic migrations, fail-closed production configuration, CI, deployment runbooks, and a mobile-first production UI. The production-readiness task board (W-01 to W-08) is complete; accepted limitations remain documented in [known-issues.md](known-issues.md).

## Verified delivery

- **Customer flow:** public search and store discovery, whole-box comparison, registration/login with refresh-cookie sessions, account and profile management, reservation history, payment states and checkout handoff, pickup code and QR pass, cancellation and refund states, forgot/reset password, plus How it works, For stores, FAQ, Contact, Terms, and Privacy pages.
- **Retailer workspace:** store-scoped inventory, held-stock and deactivation protection, lot create/edit/stock/sold-out/deactivate, CSV import with row-level errors, pickup queue, store-scoped pickup-code confirmation, and redaction of pickup codes from retailer views.
- **Admin workspace:** overview metrics, store management, account creation and activation/suspension with self/last-admin guards, reservation ledger filters, CSV export with formula-injection sanitization, and refund handling.
- **Payments:** manual provider for local/test (deposit collected in store) and Stripe Checkout for production with card-only payment method, signed webhook handling, paid/amount/currency validation, current-session expiry, 60-second Stripe expiry buffer, expired/cancelled late-payment visibility and refundability, and idempotent state transitions.
- **Authentication and security:** short-lived HS256 access tokens (15 minutes), rotating refresh tokens in an HttpOnly SameSite=Lax cookie scoped to `/api/auth`, reuse-family revocation, logout revocation, password-reset tokens, Argon2 hashes, login/register/password-reset rate limits, trusted-proxy IP resolution, explicit CORS, security headers, CSP, query-free nginx access logs, SMTP STARTTLS certificate verification, and placeholder-secret rejection.
- **Production platform:** Alembic baseline migration, multi-stage non-root backend image running migrations before uvicorn, backend structured JSON logs and request IDs, `/api/health` and `/api/ready` (production returns status only), production Compose with internal Postgres/API and loopback-only web port, `.env.production.example`, bootstrap-admin script, CI workflow, and `docs/DEPLOYMENT.md`.
- **MCP server:** stdio MCP adapter over the authenticated REST API, read-only by default with opt-in writes, seven write tools including `confirm_sale(reference, pickup_code)` and `confirm_pickup(pickup_code)`, token redaction, and no direct database access.
- **Sample data and database:** local PostgreSQL 17 on `localhost:5434`; `floorfinder_dummy` was reset, migrated with Alembic baseline, and seeded with 6 store locations, 12 lots, 3 demo users, 0 reservations; `floorfinder_dummy_test` backs backend pytest. Credentials stay only in gitignored local env files.
- **Demo mode:** Vite dev uses `frontend/.env.development` (`VITE_DEMO_MODE=true`); production builds default to `VITE_DEMO_MODE=false`; local Compose builds with demo mode true; production Compose builds with demo mode false.
- **Public repository and project site:** <https://github.com/RaymiKC/floor-finder> (public) and <https://raymikc.github.io/floor-finder/> with refreshed production screenshots, feature overview, security, architecture, evidence, and proposal page.

## Evidence (verified 2026-12-26)

| Check | Result | Evidence |
| --- | --- | --- |
| Backend pytest against PostgreSQL 17 | 106 passed | `backend/tests/` |
| MCP unit and stdio tests | 136 passed | `mcp_server/tests/` |
| MCP live smoke against running API | 19/19 passed | [mcp-integration-report.md](../09-artifacts/walkthrough/mcp-integration-report.md) |
| Playwright production walkthrough | 236/236 passed, 0 unexpected console errors, 43 screenshots | [e2e-report.md](../09-artifacts/walkthrough/e2e-report.md) |
| Frontend production build | `tsc --noEmit` and Vite build pass | `frontend/` build output |
| Compose configuration | local and production configs valid | `docker compose config --quiet` |
| Migrations and seed | fresh `floorfinder_dummy` migrated to `0001_initial_schema` and seeded | Alembic + `scripts.setup_database` |
| Security review v2 | final verdict PASS; all MEDIUM/LOW findings remediated | [security-review-v2.md](../09-artifacts/reviews/security-review-v2.md) |
| Code review v2 | final verdict accept with follow-ups; no blockers; S9/S10 tracked | [code-review-v2.md](../09-artifacts/reviews/code-review-v2.md) |
| Walkthrough guides | page-by-page and function-by-function for production flows | [walkthrough-guide.md](../09-artifacts/walkthrough/walkthrough-guide.md), [walkthrough-guide-admin-and-api.md](../09-artifacts/walkthrough/walkthrough-guide-admin-and-api.md) |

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
- Open issues and production follow-ups: [known-issues.md](known-issues.md).

## Next steps

1. Provision production secrets, TLS reverse proxy, Stripe keys/webhook, SMTP credentials, and a least-privilege database role; follow [docs/DEPLOYMENT.md](../../docs/DEPLOYMENT.md).
2. Run `scripts.bootstrap_admin` once, create stores and retailer accounts through the admin UI, and confirm the Stripe webhook endpoint.
3. Present the production app and refreshed site to participating stores; capture pilot feedback and billing/payout requirements as a new task board entry.
