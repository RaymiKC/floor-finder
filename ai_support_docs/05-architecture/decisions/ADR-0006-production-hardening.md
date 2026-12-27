# ADR-0006: Production hardening for payments, sessions, operations, and deployments

- Status: accepted, implemented; production deployment and live Stripe/SMTP verification pending
- Date: 2026-12-26
- Owners: Architect, Builder, Security specialist, Overseer
- Related: [production-api-additions.md](../production-api-additions.md), [authentication-authorization.md](../authentication-authorization.md), [data-model.md](../data-model.md), [system-overview.md](../system-overview.md), [production-readiness-review.md](../../09-artifacts/reviews/production-readiness-review.md), [docs/DEPLOYMENT.md](../../../docs/DEPLOYMENT.md)

## Context

The authenticated prototype proved search, quoting, holds, pickup, commission, and admin reset, but launch blockers remained (see [production-readiness-review.md](../../09-artifacts/reviews/production-readiness-review.md)): simulated deposits with no payment state or refunds, guessable references and simulated QR scanning, no retailer catalogue management, no admin store or account management, no customer account area or password reset, `sessionStorage` bearer tokens with no revocation, no email, no migrations, no production compose or CI, and weak mobile navigation.

## Decision

- **Payments:** abstract provider (`manual` for local/test, `stripe` for production/staging). Stripe Checkout Sessions are created with direct `httpx` form calls, no Stripe SDK. The signed webhook `POST /api/payments/stripe/webhook` verifies the raw body with HMAC-SHA256 and a 300-second timestamp tolerance before parsing. `checkout.session.completed` moves a pending or expired-unpaid reservation to `reserved` / `paid`; `checkout.session.expired` moves it to `expired`. Reservation states are `pending_payment`, `reserved`, `completed`, `cancelled`, `expired`; payment states are `unpaid`, `paid`, `refund_pending`, `refunded`, `not_required`, `failed`. Manual mode creates `reserved` / `not_required`. Unpaid holds expire after `RESERVATION_HOLD_MINUTES`, clamped to Stripe's 30-minute minimum, evaluated lazily on request paths. Cancelling or admin-refunding a paid Stripe reservation calls the refund API; failure keeps the hold and returns `payment_refund_failed`.
- **Pickup verification:** each reservation gets a unique 8-character pickup code from an unambiguous alphabet. The QR payload is `floorfinder-pickup:{reference}:{pickup_code}`. Confirmation is store-scoped (by code, or by reference plus code), requires `reserved` plus paid or in-store deposit, is idempotent when completed, and rejects pending payment, cancelled, expired, and wrong-code attempts. Retailer views omit pickup codes and QR data.
- **Sessions:** short-lived HS256 access JWT (15 minutes default) kept in browser memory. Rotating refresh token stored hashed with a family id and delivered in an `HttpOnly`, `SameSite=Lax`, `Path=/api/auth` cookie that is `Secure` in production/staging. Reuse of a revoked token revokes the family. Logout revokes the cookie. Password reset tokens are hashed, single-use, time-limited, and revoke refresh sessions. The frontend refreshes on load and shares one refresh request across parallel 401s. Demo-only UI is gated by build-time `VITE_DEMO_MODE`, false by default in production builds.
- **Marketplace management:** retailer lot CRUD and CSV import with hold protection and active-hold deactivation checks; admin store CRUD, retailer/admin account management with self and last-admin guards, ledger filters, CSV export, and refunds; public store directory, store pages, and trust pages.
- **Notifications:** SMTP with optional STARTTLS when `SMTP_HOST` is set, otherwise structured JSON log entries with masked recipient and no body, tokens, or passwords. Events cover manual hold created, deposit paid, cancellation, pickup confirmed, and password reset.
- **Operations:** Alembic baseline with `alembic upgrade head` at API start; fail-closed startup validation for secrets, environments, payments, HTTPS frontend URL, explicit CORS origins, and production/staging demo-seed rejection; structured JSON request logs with `X-Request-ID`; `/api/health` and `/api/ready`; multi-stage non-root backend image; single-host production Compose with internal PostgreSQL and API, published web port, healthchecks, and log rotation; one-time bootstrap admin script; CI jobs for backend pytest with PostgreSQL 17 and migrations, MCP pytest, frontend build, and compose config validation.
- **Rate limiting:** stays in-memory, atomic, bounded, and per API process for a single-instance deployment; documented as a follow-up for multi-instance.

## Consequences

- Positive: the app supports a real deposit, verified pickup, self-serve catalogue and admin management, customer accounts and recovery, production-safe defaults, migrations, and repeatable CI checks without duplicating authorization outside the API.
- Tradeoffs: Stripe and SMTP require operator credentials and were not exercised live in this workspace; the in-memory limiter and lazy expiry fit a single-instance deployment only; cancelling a pending Stripe reservation does not expire its Checkout Session upstream, although a later payment is recorded as `paid` and remains refundable; Stripe calls run inside row-locked transactions and SMTP delivery is synchronous (accepted limitations S9 and S10); access tokens remain valid until their short expiry after logout or reset; and single-host Compose has no high availability.
- Security or privacy impact: tokens move out of script-readable storage into memory plus an `HttpOnly` cookie; signing key, Stripe keys, SMTP password, webhook secret, and reset tokens stay in environment settings and are never logged; placeholder Stripe secrets are rejected at startup; SMTP verifies relay certificates through STARTTLS; CSV exports neutralize formula cells; retailer responses redact pickup secrets.
- Follow-ups: shared rate-limit store and limits for refresh and pickup confirmation; expire pending Stripe sessions on cancellation and review orphan payments; move Stripe/SMTP calls outside locks and request threads; background expiry and reminders; audit log and object storage; live Stripe test-mode and SMTP verification; non-enumerating registration; sitemap and final domain. Tracked in [known-issues.md](../../07-memory/known-issues.md).

## Alternatives considered

- Stripe SDK: would add a heavy dependency for two form-style API calls; direct `httpx` keeps the request/response surface small and mockable.
- Server-side sessions only: strong for browsers but weaker for MCP and API clients; the chosen hybrid keeps bearer access tokens for API/MCP and a cookie only for refresh.
- Storing access tokens in `sessionStorage`: rejected as a production default after the first security review; retained only as an earlier local-demo risk that this ADR replaces.
- Manual deposit handling without a provider abstraction: rejected; local and test runs need a clear in-store deposit path without Stripe keys, and production must fail closed without Stripe.
- SQLite for local runs: rejected; PostgreSQL locking and types are part of the reservation guarantees.
- Managed hosting topology in this phase: rejected; the runbook targets a single Linux host with Compose and a TLS reverse proxy first.

## Status notes

Verified on 2026-12-27 UTC: backend suite 106 passed against PostgreSQL 17, including payments (manual and mocked Stripe), webhook signatures and paid status/amount/currency checks, late payments after cancel or expiry, superseded session expiry, stock recheck, pickup codes, catalogue CRUD/CSV, admin management, formula-safe CSV export, auth lifecycle and password reset rate limits, notifications with TLS verification, operations with `/api/ready` detail hiding, and migrations; MCP suite 136 passed; production live MCP smoke PASSED 19/19; frontend `tsc --noEmit && vite build` passes; production Playwright e2e PASSED 236/236 with 43 screenshots; local dummy database reset, migrated with the Alembic baseline, and reseeded with 6 locations, 12 lots, 3 demo users, 0 reservations; production and local compose config validated with placeholder env files in CI workflow `.github/workflows/ci.yml`. Reviews: security review v2 final verdict PASS (all findings resolved); code review v2 accepted with follow-ups and no blockers (R1-R4 fixed with 106 backend tests). Remaining accepted limitations (in-memory rate limits, Stripe calls inside transactions, synchronous SMTP, lazy expiry, short-lived access tokens valid until expiry, registration enumeration, nginx root master, HSTS at edge) are in [known-issues.md](../../07-memory/known-issues.md). Docs and GitHub Pages site refresh (W-08) are complete (`docs/index.html`, `docs/proposal.html`, `docs/DEPLOYMENT.md`, robots/sitemap, 35 curated screenshots). Pending: live Stripe/SMTP verification with operator credentials and final production domain. See [current-state.md](../../07-memory/current-state.md) and the task board.

## Links

- Contract: [production-api-additions.md](../production-api-additions.md), [api-contract.md](../api-contract.md).
- Auth: [authentication-authorization.md](../authentication-authorization.md).
- Data: [data-model.md](../data-model.md).
- Runbook: [docs/DEPLOYMENT.md](../../../docs/DEPLOYMENT.md).
- Review: [production-readiness-review.md](../../09-artifacts/reviews/production-readiness-review.md).
- Prior decisions: [ADR-0002](ADR-0002-jwt-rbac-security.md), [ADR-0003](ADR-0003-mcp-over-rest.md).
