# Product overview

FloorFinder is a marketplace web app that helps shoppers find clearance and in-stock flooring at local stores, compare whole-box pricing, reserve exact quantities online with a 5% deposit, and pick up in store with a one-time pickup code. Stores manage their own catalogue and confirm pickups; they pay FloorFinder a 5% commission on completed sales, equal to the deposit. FloorFinder admins manage stores, accounts, the commission ledger, exports, and refunds.

## Users and roles

| Role | Goal | Main screens |
| --- | --- | --- |
| Shopper / customer | Find a lot that covers the project, compare totals, reserve, pay the deposit, hold a pickup pass and pickup code, track reservations | Search, Offers, Offer detail, Reservation, Account, My reservations, Stores, Store, How it works, FAQ, Contact, legal pages |
| Retailer | Keep the catalogue and stock accurate, protect held boxes, confirm pickups by code | Retailer workspace tabs: Pickups, Catalogue, Store profile |
| Admin | Grow the store network, manage accounts, track payments, referrals, and commission, refund holds, export the ledger | Admin workspace tabs: Overview, Stores, Accounts, Ledger |

## Delivered application (`verified` for backend, frontend build, and MCP tests)

The app supports the full production flow. Final verification on 2026-12-27 UTC: 106 backend tests pass against PostgreSQL 17, 136 MCP tests pass, `npm run build` passes, production Playwright e2e PASSED 236/236 checks with 43 screenshots, live MCP smoke PASSED 19/19, and the local dummy database was reset, migrated with the Alembic baseline, and reseeded with 6 locations, 12 lots, 3 demo users, and 0 reservations. Security review v2 final verdict is PASS (all findings resolved); code review v2 is accepted with follow-ups and no blockers (R1-R4 fixed with 106 backend tests). The GitHub Pages site, `docs/DEPLOYMENT.md`, docs, and 35 curated production screenshots are refreshed.

- **Shopper:** public search and whole-box quoting, store directory and store pages, registration and sign-in, reservation with a random 8-character pickup code and QR payload `floorfinder-pickup:{reference}:{pickup_code}`, deposit payment through Stripe Checkout (or in-store deposit in manual mode), unpaid hold expiry, My reservations with payment and cancel/refund states, profile editing, forgot and reset password, and public trust pages (How it works, For stores, FAQ, Contact, Terms, Privacy).
- **Retailer:** assigned-store inventory with `on hand / held / available`, hold protection, sold out, lot create/edit/deactivate, CSV import (max 1 MB), pickup confirmation by pickup code (store-scoped, paid or in-store deposit, idempotent, commission once), and a public store page preview. Retailer responses omit pickup codes and QR data.
- **Admin:** metrics, ledger with filters, CSV export, deposit refunds, store create/edit and activation, retailer and admin account create/update, self and last-admin protection, and demo reset (only when demo data is seeded).
- **Operations:** Alembic migrations, fail-closed production config, structured JSON logs with `X-Request-ID`, `/api/health` and `/api/ready`, SMTP email with a safe log fallback, bootstrap admin script, local and production Compose files, and a GitHub Actions CI workflow.
- **Auth and security:** short-lived access JWT (15 minutes default), rotating refresh token in an `HttpOnly` `ff_refresh` cookie with family reuse detection, logout revocation, password reset tokens, in-memory access token in the frontend, role and store scoping on the server, signed Stripe webhook, pickup-code verification, rate limits, security headers, and CSP.
- **MCP:** stdio adapter over the authenticated REST API, read-only by default, write tools opt-in, including `confirm_sale` and `confirm_pickup` with pickup codes.
- **Demo mode:** the demo role switcher, demo guide, and demo reset appear only when the frontend is built with `VITE_DEMO_MODE=true` (Vite development and local Compose). Production builds default it to `false`.

Sample flow: 500 sq ft, 10% waste, 22 boxes of Natural Oak at $4.00 per sq ft gives a $2,200 CAD total, $110 deposit, $2,090 balance. Stock moves from `30 / 22 / 8` to `8 / 0 / 8` when pickup is confirmed. Exact rules are in [business-rules.md](business-rules.md); seed values are in [demo-data.md](demo-data.md).

## Final verified phase (2026-12-27 UTC)

The production-ready phase board is [2026-12-26-production-ready.md](../08-tasks/active/2026-12-26-production-ready.md); task board and `current-state.md` updates remain Overseer-owned. Final delivered evidence:

- W-01 UX and mobile review: delivered ([ux-mobile-review.md](../09-artifacts/reviews/ux-mobile-review.md)).
- W-02 backend, W-03 frontend, W-04 operations: 106 backend tests, frontend production build, compose config checks, and local dummy database reset/migrate/reseed verified.
- W-05 automated browser coverage and live MCP: production Playwright e2e PASSED 236/236 checks with 43 screenshots ([e2e-report.md](../09-artifacts/walkthrough/e2e-report.md)); live MCP smoke PASSED 19/19 ([mcp-integration-report.md](../09-artifacts/walkthrough/mcp-integration-report.md)).
- W-06 security review: [security-review-v2.md](../09-artifacts/reviews/security-review-v2.md), final verdict PASS; all six findings resolved.
- W-07 code review: [code-review-v2.md](../09-artifacts/reviews/code-review-v2.md), final verdict accept with follow-ups and no blockers; R1-R4 fixed with 106 backend tests.
- W-08 docs and GitHub Pages: [`docs/index.html`](../../docs/index.html), [`docs/proposal.html`](../../docs/proposal.html), [`docs/DEPLOYMENT.md`](../../docs/DEPLOYMENT.md), source/ICM docs, `docs/sitemap.xml`, `docs/robots.txt`, and 35 curated production screenshots refreshed.

Verified progress is tracked in [07-memory/current-state.md](../07-memory/current-state.md) (Overseer-owned). Do not assume a phase item is complete until it is labeled `verified`.

## Out of scope and limitations

- Live Stripe and SMTP runs require operator credentials and were not exercised in this workspace; backend payment tests use a mocked provider. See [known-issues.md](../07-memory/known-issues.md) and [docs/DEPLOYMENT.md](../../docs/DEPLOYMENT.md).
- Accepted limitations for this release: in-memory per-process rate limiter, Stripe calls inside row-locked transactions, synchronous SMTP delivery, lazy hold expiry, access tokens valid until their short expiry after logout or reset, registration `409` email enumeration, nginx root master without a web healthcheck, HSTS at the edge proxy, no audit log or object storage.
- Multi-instance scale is out of scope for this release: the deploy topology is single-host Compose.
- Audit logging, object-storage upload for store photos, a background expiry scheduler, POS or inventory integrations, SMS or push, tax calculation, delivery, and returns are not implemented.
- The GitHub Pages site, robots/sitemap, and refreshed production screenshots are complete with the GitHub Pages canonical URL `https://raymikc.github.io/floor-finder/`; update the sitemap when the final production domain is chosen. `docs/PROPOSAL.md` and `docs/proposal.html` keep commercial estimates and reflect the delivered production-ready build.

## Product constraints

- Currency is CAD before tax. All sample stores, stock, prices, and photos are demo data; replace photos with licensed store photography before launch.
- Demo data and the public demo password are local-only; production and staging reject demo seeding and use a bootstrap admin.
- Business terms used across docs and UI are defined in [glossary.md](glossary.md).
