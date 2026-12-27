# Product overview

FloorFinder is a marketplace concept that helps shoppers find clearance and in-stock flooring at local stores, compare whole-box pricing, and reserve stock online with a 5% deposit. Stores confirm pickup in person and pay FloorFinder a 5% commission on completed sales, equal to the online deposit.

## Users and roles

| Role | Goal | Main screens |
| --- | --- | --- |
| Customer | Find a lot that covers the project, compare totals, reserve, hold a pickup pass | Search, Offers, Offer detail, Reservation |
| Retailer | Keep stock accurate, protect held boxes, confirm pickups | Retailer stock and sales, store selector |
| Admin | Track referrals, sales, and commission; reset demo data | Admin referrals, Demo guide |

## Delivered prototype (`verified`)

A working three-role web prototype, not a static mockup:

- React 19, Vite, TypeScript frontend; FastAPI, SQLAlchemy 2, PostgreSQL backend; Docker Compose for local run.
- Customer search and whole-box quoting, reservation with reference `FF-10245` and a generated QR pickup pass, cancel and release.
- Retailer inventory with `on hand / held / available`, hold protection on stock edits and sold out, simulated QR scan, idempotent sale confirmation.
- Admin referral ledger with earned, pending, and void commission; commission recorded once at completion.
- Five-step Demo guide, reset to seed data, responsive desktop and mobile layouts.
- 20 backend pytest tests and a passing frontend build at baseline.

Sample flow: 500 sq ft, 10% waste, 22 boxes of Natural Oak at $4.00 per sq ft gives a $2,200 CAD total, $110 deposit, $2,090 balance. Stock moves from `30 / 22 / 8` to `8 / 0 / 8` when the sale is confirmed. Exact rules are in [business-rules.md](business-rules.md); seed values are in [demo-data.md](demo-data.md).

## Current phase (`verified` and closed, 2026-12-26)

The prototype now includes the locally hosted, authenticated demo:

- Authentication and RBAC: OAuth2 password flow with JWT bearer tokens, Argon2 password hashes, roles `customer`, `retailer`, `admin`, store-scoped retailer access, owned reservations, admin-only demo reset, atomic rate limiting with trusted proxy handling, security headers, CSP in Nginx, and usable Swagger/OpenAPI in development. Demo login accounts replace the pre-auth role switcher.
- Dummy PostgreSQL database on `localhost:5434` with credentials supplied only by environment variables.
- MCP server linked to the authenticated REST API through a bearer token, read-only by default with opt-in writes.
- Playwright page-by-page and function-by-function walkthrough with reports and screenshots.
- An Overseer agent that decomposes work, delegates to subagents, reviews, and evaluates output. This ICM tree supports that work.
- Fail-closed config: required JWT secret, environment allowlist, and no demo seeding or API docs in production and staging.

Verified progress is tracked in [07-memory/current-state.md](../07-memory/current-state.md). The closed phase board is archived at [11-archive/2026-12-26-auth-mcp-icm-walkthrough.md](../11-archive/2026-12-26-auth-mcp-icm-walkthrough.md). Do not assume a new phase item is complete until it is labeled `verified`.

## Out of scope

- Real payments, deposit capture, refunds, and payouts. The deposit is simulated.
- Real QR scanning hardware and live POS or inventory integrations. The retailer scan is simulated and the QR encodes a pickup URL.
- Email or SMS notifications, tax calculation, delivery, returns.
- Public production hosting, production migrations, observability, PCI or privacy compliance work.

Production scope and commercial estimates stay in `docs/PROPOSAL.md` and feed [08-tasks/backlog/post-prototype-production.md](../08-tasks/backlog/post-prototype-production.md). Do not copy pricing or proposals into agent tasks unless requested.

## Product constraints

- Currency is CAD before tax. All stores, stock, prices, and photos are sample data for presentation.
- Photos are cropped from the client-provided demo file and need licensed replacements before launch.
- Business terms used across docs and UI are defined in [glossary.md](glossary.md).
