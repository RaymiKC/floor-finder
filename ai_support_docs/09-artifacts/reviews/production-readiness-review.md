# Production readiness review: FloorFinder

- Date: 2026-12-26
- Author role: Overseer, writing from the end-client and shopper perspective
- Status: active review; drives the production-ready task board
- Scope: full app, production deployment readiness, mobile and friendly UX

## Why FloorFinder exists

FloorFinder helps a shopper who knows how much flooring they need find local clearance and in-stock lots, compare the real whole-box cost across nearby stores, hold the exact quantity with a deposit, and pick it up in store. It helps a store move slow or surplus inventory without a listing fee, get qualified local buyers, and pay a 5% commission only when a pickup is confirmed. It helps FloorFinder staff track referrals, deposits, and commission.

The current prototype proves that loop, but a shopper cannot yet pay a real deposit, a store cannot create or edit its own lots, an admin cannot manage stores or retailer accounts, and the deployment is still a local demo. This review turns the prototype into a production app.

## Value for each user

| User | Benefit | What must feel effortless |
| --- | --- | --- |
| Shopper | Save money on clearance stock, avoid calling stores, know the exact whole-box cost, and hold stock before driving | Search in seconds, clear total and deposit, safe payment, pickup code, mobile-first screens, My reservations |
| Store owner or staff | Sell slow stock, no listing fee, 5% only on completed pickup, simple inventory upkeep | Add or bulk-import lots, edit price and stock, protect holds, confirm pickup with one code, see reservations and earnings |
| FloorFinder admin | Grow the store network and track every referral and commission | Create stores and retailer accounts, suspend accounts, export ledger, monitor metrics and payment status |
| Future developer or operator | Deploy safely and diagnose quickly | Migrations, required env validation, health checks, logs, tests, CI, deployment runbook |

## Critical review: what blocks a real launch

1. Reservations are not real transactions. There is no online deposit, payment status, refund, or expiry of unpaid holds.
2. Pickup is a simulation and the reference is guessable. A real pickup needs a one-time pickup code, payment verification, store scoping, and replay protection.
3. Retailers cannot manage their catalogue. They can only edit stock on seeded lots; they cannot add, edit, deactivate, or CSV-import lots.
4. Admins cannot run the marketplace. They cannot create or edit stores, create or suspend retailer accounts, or export the commission ledger.
5. Customers have no account area. They cannot see their reservation history, payment status, or profile, and there is no password reset or server-side session revocation.
6. No transactional email. Shoppers and stores are not notified when a hold is created, paid, cancelled, or confirmed.
7. Store discovery and trust are thin. There are no public store pages, store hours, FAQ, how-it-works for stores, contact, terms, or privacy pages.
8. The UI is not yet production-friendly on mobile. Header controls are crowded, navigation is hidden in role buttons, long pages and tables need mobile layouts, and new account, checkout, and management screens do not exist.
9. Deployment is local-only. Schema is created at startup with no migration history, Compose is a demo, there is no production compose or CI, and there are no readiness or structured logging hooks.
10. Security needs production hardening. Access tokens live in sessionStorage with no refresh or revocation, rate limits are login-only and in-memory, webhook signatures and refund flows need validation, and production config must fail closed for payments, secrets, and origins.
11. Testing and documentation must cover the new flows. The current 44 backend and 64 browser checks do not cover payments, pickup codes, inventory CRUD, admin management, password reset, refresh sessions, or new mobile pages.

## Ordered work list

| Id | Priority | Improvement | Acceptance check | Owner |
| --- | --- | --- | --- | --- |
| P-01 | P0 | Payment and reservation lifecycle: Stripe Checkout in Stripe mode, manual provider for local/test, payment status, payable reservation, expiry of unpaid holds, refund on cancel | Backend tests for manual and mocked Stripe; webhook signature validation; UI redirect and payment status |
| P-02 | P0 | Pickup verification: random pickup code, QR payload includes code, store-scoped code confirmation, paid-only confirmation, replay protection | Code mismatch fails, other store cannot confirm, duplicate confirm is safe, customer pass shows code |
| P-03 | P0 | Retailer catalogue: add, edit, deactivate, and CSV-import lots; validate price, boxes, image URL, type, and store ownership | Retailer CRUD and import tests; UI add/edit/import on desktop and mobile |
| P-04 | P0 | Admin controls: stores CRUD, retailer/admin accounts create and update, activate or suspend, CSV export of reservations and commission | Admin role tests; UI management tabs; non-admin blocked |
| P-05 | P0 | Customer account: reservation history, profile edit, payment retry, cancellation with refund state, forgot/reset password pages | Account tests; page-by-page browser coverage |
| P-06 | P0 | Auth lifecycle: short access token, rotating refresh token in httpOnly cookie, logout revocation, password reset tokens, production cookie settings | Auth tests for refresh rotation, reuse rejection, logout, reset expiry; no token in sessionStorage |
| P-07 | P0 | Notifications: SMTP when configured, logged fallback, emails for hold, payment, cancellation, pickup, password reset | Unit tests with captured messages; no secrets logged |
| P-08 | P0 | Production platform: Alembic migrations, fail-closed config, structured request logs, health and readiness, non-root images, production compose, bootstrap admin, CI | Fresh DB migration works; config tests; `docker compose -f docker-compose.prod.yml config` valid; CI green |
| P-09 | P0 | Mobile and friendly UX: responsive nav, account and store pages, payment and pickup flows, retailer and admin management, accessible forms and dialogs, empty and error states | UI/UX review findings addressed; Playwright mobile checks pass at 390 px with no overflow |
| P-10 | P1 | Public trust and discovery: store directory and store pages, how it works, for stores, FAQ, contact, terms, privacy, SEO metadata, sitemap and robots | Pages linked and reachable; route tests and build pass |
| P-11 | P1 | Tests and CI: expand backend and browser coverage for every new flow, add CI jobs for backend, MCP, frontend build, and e2e when Chrome is available | All suites pass; CI workflow succeeds |
| P-12 | P1 | Docs and site sync: README, deployment guide, env example, API contract, security review update, GitHub Pages refresh | Docs match behavior; site build passes; links valid |

## Product rules to preserve

- Required filler: 25 sq. ft. per box. Boxes = ceil(area x (1 + waste/100) / 25).
- Whole-box total = boxes x 25 x price per sq. ft. Deposit = 5% rounded half-up. Balance = total - deposit.
- Holds include pending-payment and reserved reservations. Stock edits can never go below held boxes.
- Commission is recorded once when a pickup completes. Cancelled and expired reservations earn nothing.
- Retailers act only on their assigned store. Customers own their reservations. Admins manage the marketplace.
- Demo seed and reset are local-only. Production starts without demo data and uses a bootstrap admin.

## Production assumptions

- Real payments use Stripe Checkout when `PAYMENTS_PROVIDER=stripe`; local and test runs use `manual` (deposit collected in store, labelled clearly in UI).
- Production requires a strong JWT secret, Stripe keys and webhook secret, HTTPS frontend URL, restricted CORS, and secure cookies.
- Email uses SMTP when configured; otherwise messages are logged without secrets.
- Store photos are URLs in this release. Object storage upload is a follow-up.
- A single API instance can use the in-memory rate limiter; multi-instance deployments should add a shared store. Documented in the deployment guide.
