# Product overview

FloorFinder is a marketplace web app that helps shoppers find clearance and in-stock flooring at local stores, compare whole-box pricing, reserve exact quantities online with a 5% deposit, and pick up in store with a one-time pickup code. Stores manage their own catalogue and confirm pickups; they pay FloorFinder a 5% commission on completed sales, equal to the deposit. FloorFinder admins manage stores, accounts, the commission ledger, exports, and refunds.

## Users and roles

| Role | Goal | Main screens |
| --- | --- | --- |
| Shopper / customer | Find a lot that covers the project, compare totals, reserve, pay the deposit, hold a pickup pass and pickup code, track reservations | Search, Offers, Offer detail, Reservation, Account, My reservations, Stores, Store, How it works, FAQ, Contact, legal pages |
| Retailer | Keep the catalogue and stock accurate, protect held boxes, confirm pickups by code | Retailer workspace tabs: Pickups, Catalogue, Store profile |
| Admin | Grow the store network, manage accounts, track payments, referrals, and commission, refund holds, export the ledger, and manage platform settings as a platform admin | Admin workspace tabs: Overview, Stores, Accounts, Ledger, Platform settings (platform admins only) |

## Delivered application (`verified` for backend, frontend build, and MCP tests)

The app supports the full production flow plus platform administrator settings. Verification on 2026-12-27 UTC: 112 backend tests pass against PostgreSQL 17 (including `test_platform_settings.py` corrupt-row fallback/degraded and `conflicting_update` cases), 136 MCP tests pass, `npm run build` passes, and live MCP smoke PASSED 19/19. Production Playwright e2e PASSED 290/290 checks with 0 unexpected console/page errors and 45 screenshots (generated 2026-12-27T02:21:47.344Z, Chrome 159, 143.2 s). The local `floorfinder_dummy` database was cleanly reset, migrated through `0002_platform_settings`, and reseeded with 6 locations, 12 lots, 3 demo users, 0 reservations, 0 platform settings rows, and 0 audit rows; the demo admin is a platform admin. Security review v2 final verdict is PASS and code review v2 is accept with follow-ups; platform settings security review v3 final verdict is PASS and code review v3 is accept with follow-ups and no blockers (SF1-SF4 fixed; step-up re-auth accepted follow-up KI-049). The GitHub Pages site, `docs/DEPLOYMENT.md`, docs, and 37 curated production screenshots are refreshed.

- **Shopper:** public search and whole-box quoting, store directory and store pages, registration and sign-in, reservation with a random 8-character pickup code and QR payload `floorfinder-pickup:{reference}:{pickup_code}`, deposit payment through Stripe Checkout (or in-store deposit in manual mode), unpaid hold expiry, My reservations with payment and cancel/refund states, profile editing, forgot and reset password, and public trust pages (How it works, For stores, FAQ, Contact, Terms, Privacy).
- **Retailer:** assigned-store inventory with `on hand / held / available`, hold protection, sold out, lot create/edit/deactivate, CSV import (max 1 MB), pickup confirmation by pickup code (store-scoped, paid or in-store deposit, idempotent, commission once), and a public store page preview. Retailer responses omit pickup codes and QR data.
- **Admin:** metrics, ledger with filters, CSV export, deposit refunds, store create/edit and activation, retailer and admin account create/update, self and last-admin protection, and demo reset (only when demo data is seeded).
- **Platform administrator settings:** `is_platform_admin` flag on admin accounts (migration `0002_platform_settings` promotes active existing admins only), a Platform settings tab/API restricted by `require_platform_admin`, editable runtime payments/email/hold/rate-limit/logging values with tightened bounds, write-only encrypted Stripe and SMTP secrets with clear-override and clear-on-env controls, override tags, audit history (key/action/actor/time only), lock-serialized PATCH with post-commit validation, whole-set environment fallback with `ignored_keys` and `409 platform_settings_degraded` on corrupt stored rows, production/staging `frontend_url` CORS-origin rule, and validation errors that strip submitted `input`. Regular admins cannot modify platform-admin accounts (`403 platform_admin_protected`). Environment-managed database URL, JWT secret, environment, seed flag, CORS origins, and trusted proxy IPs stay outside the panel; step-up re-auth is accepted follow-up KI-049.
- **Operations:** Alembic migrations `0001_initial_schema` and `0002_platform_settings`, fail-closed production config, structured JSON logs with `X-Request-ID`, `/api/health` and `/api/ready`, SMTP email with a safe log fallback, bootstrap admin script (platform admin), local and production Compose files, and a GitHub Actions CI workflow.
- **Auth and security:** short-lived access JWT (15 minutes default), rotating refresh token in an `HttpOnly` `ff_refresh` cookie with family reuse detection, logout revocation, password reset tokens, in-memory access token in the frontend, role and store scoping on the server, platform-admin-only settings, Fernet-encrypted write-only provider secrets, signed Stripe webhook, pickup-code verification, rate limits, security headers, and CSP.
- **MCP:** stdio adapter over the authenticated REST API, read-only by default, write tools opt-in, including `confirm_sale` and `confirm_pickup` with pickup codes. Platform settings endpoints are not exposed as MCP tools.
- **Demo mode:** the demo role switcher, demo guide, and demo reset appear only when the frontend is built with `VITE_DEMO_MODE=true` (Vite development and local Compose). Production builds default it to `false`.

Sample flow: 500 sq ft, 10% waste, 22 boxes of Natural Oak at $4.00 per sq ft gives a $2,200 CAD total, $110 deposit, $2,090 balance. Stock moves from `30 / 22 / 8` to `8 / 0 / 8` when pickup is confirmed. Exact rules are in [business-rules.md](business-rules.md); seed values are in [demo-data.md](demo-data.md).

## Final verified phase (2026-12-27 UTC)

The production-ready phase board is [2026-12-26-production-ready.md](../08-tasks/active/2026-12-26-production-ready.md); task board and `current-state.md` updates remain Overseer-owned. Final delivered evidence:

- W-01 UX and mobile review: delivered ([ux-mobile-review.md](../09-artifacts/reviews/ux-mobile-review.md)).
- W-02 backend, W-03 frontend, W-04 operations: 112 backend tests pass, frontend production build passes, compose config checks pass, and the local dummy database was cleanly reset, migrated through `0002_platform_settings`, and reseeded with 0 platform settings/audit rows and demo admin as platform admin.
- W-05 automated browser coverage and live MCP: production Playwright e2e PASSED 290/290 checks with 0 unexpected console/page errors and 45 screenshots including platform settings desktop/mobile ([e2e-report.md](../09-artifacts/walkthrough/e2e-report.md)); live MCP smoke PASSED 19/19 ([mcp-integration-report.md](../09-artifacts/walkthrough/mcp-integration-report.md)).
- W-06 security review: [security-review-v2.md](../09-artifacts/reviews/security-review-v2.md), final verdict PASS; all six findings resolved. Platform settings security review v3 final verdict PASS, 3 LOW findings addressed, step-up re-auth accepted follow-up KI-049 ([security-review-v3-platform-settings.md](../09-artifacts/reviews/security-review-v3-platform-settings.md)).
- W-07 code review: [code-review-v2.md](../09-artifacts/reviews/code-review-v2.md), final verdict accept with follow-ups and no blockers. Platform settings code review v3 accept with follow-ups and no blockers; SF1-SF4 fixed ([platform-settings-remediation.md](../09-artifacts/reviews/platform-settings-remediation.md)).
- W-08 docs and GitHub Pages: [`docs/index.html`](../../docs/index.html), [`docs/proposal.html`](../../docs/proposal.html), [`docs/DEPLOYMENT.md`](../../docs/DEPLOYMENT.md), source/ICM docs, `docs/sitemap.xml`, `docs/robots.txt`, and 37 curated production screenshots refreshed including platform settings desktop/mobile.
- W-10 platform administrator settings: delivered, documented, and verified by security review v3 PASS, code review v3 accept with follow-ups, 112 backend tests, clean dummy DB reset, and 290/290 e2e with platform screenshots.

Verified progress is tracked in [07-memory/current-state.md](../07-memory/current-state.md) (Overseer-owned). Do not assume a phase item is complete until it is labeled `verified`.

## Out of scope and limitations

- Live Stripe and SMTP runs require operator credentials and were not exercised in this workspace; backend payment tests use a mocked provider. See [known-issues.md](../07-memory/known-issues.md) and [docs/DEPLOYMENT.md](../../docs/DEPLOYMENT.md).
- Accepted limitations for this release: in-memory per-process rate limiter, Stripe calls inside row-locked transactions, synchronous SMTP delivery, lazy hold expiry, access tokens valid until their short expiry after logout or reset, registration `409` email enumeration, nginx root master without a web healthcheck, HSTS at the edge proxy, no object storage, no general admin/retailer audit log beyond the platform settings audit, and no step-up re-authentication for sensitive platform setting changes (KI-049). Platform setting overrides are in-process on the single API instance (multi-instance needs restart/rollout), rotating `JWT_SECRET_KEY` invalidates encrypted stored provider secrets and causes whole-set environment fallback until re-entered or cleared, and demo reset does not clear platform settings or audit rows.
- Multi-instance scale is out of scope for this release: the deploy topology is single-host Compose.
- Audit logging, object-storage upload for store photos, a background expiry scheduler, POS or inventory integrations, SMS or push, tax calculation, delivery, and returns are not implemented.
- The GitHub Pages site, robots/sitemap, and refreshed production screenshots are complete with the GitHub Pages canonical URL `https://raymikc.github.io/floor-finder/`; update the sitemap when the final production domain is chosen. `docs/PROPOSAL.md` and `docs/proposal.html` keep commercial estimates and reflect the delivered production-ready build.

## Product constraints

- Currency is CAD before tax. All sample stores, stock, prices, and photos are demo data; replace photos with licensed store photography before launch.
- Demo data and the public demo password are local-only; production and staging reject demo seeding and use a bootstrap admin.
- Business terms used across docs and UI are defined in [glossary.md](glossary.md).
