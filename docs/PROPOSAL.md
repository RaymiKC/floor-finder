# FloorFinder — Production-Ready Build & Production Estimate

**Prepared for:** Daniela Toska, FloorFinder.ca  
**Date:** 26 December 2026  
**Currency:** CAD, excluding HST  
**Validity:** 30 days

## 1. What has been delivered

A production-ready FloorFinder marketplace build with three role-based workspaces, public trust pages, and seeded sample data:

- **Customer:** search local flooring stock, compare whole-box offers, reserve 22 boxes through Stripe Checkout (or manual in-store deposit in local mode), track payment states, and receive a pickup pass with an 8-character pickup code and QR payload.
- **Retailer:** manage a store-scoped Pickups, Catalogue, and Store profile workspace: add, edit, deactivate, or CSV-import lots; protect held stock; mark lots sold out; and confirm pickups with the customer's code idempotently.
- **Admin:** Overview, Stores, Accounts, and Ledger tabs with marketplace metrics, store and account management, platform-admin badges/assignment, filtered ledger rows, formula-safe CSV export, and refunds for paid or late-paid reservations. Platform administrators also get a validated Platform settings tab for payment, email, hold, rate-limit, and logging controls with write-only encrypted provider secrets, clear-on-env overrides, degraded-safe environment fallback, and audit history.
- **Accounts and public pages:** rotating refresh-cookie sessions with access tokens in memory, profile and My reservations, forgot/reset password, plus public Stores, Store detail, How it works, For stores, FAQ, Contact, Terms, and Privacy pages.
- **Launch foundation:** Alembic migrations (`0001_initial_schema`, `0002_platform_settings`), fail-closed production config, structured JSON logs, `/api/health` and `/api/ready`, CI with PostgreSQL 17, production Compose, Nginx security headers, an MCP server, and mobile navigation with large touch targets.
- **Demo controls:** demo-mode guide and admin-only reset, hidden in production builds where `VITE_DEMO_MODE=false`; seeded sample stores and lots for local walkthroughs.

**Stack:** React + Vite + TypeScript, Python + FastAPI, PostgreSQL 17, Stripe Checkout, Nginx, and an MCP adapter.

**Verified build evidence:** 112 backend tests, 136 MCP tests, 290/290 production Playwright checks with 45 walkthrough screenshots, 19/19 live MCP smoke checks, and a passing frontend production build. Security review v2 and platform settings security review v3 closed with final PASS verdicts; code review v2 and platform settings code review v3 are accepted with documented follow-ups and no blockers. Step-up re-authentication for sensitive platform settings changes remains an accepted follow-up. Stripe and SMTP credentials remain operator-supplied for live deployment.

**Source & previews:** all editable source is in this project; captured production screens are in [`docs/screenshots`](screenshots).

> **Note on Figma:** the brief asked for a shareable Figma link and editable source file. This deliverable is the editable source and a running production-ready web app, which is more useful for testing the concept and presenting live. If a matching Figma source file is required for design sign-off, it can be produced from these screens as an optional add-on below.

## 2. Investment summary

| Deliverable | Estimate (CAD) | Timeline | Revisions included |
| --- | --- | --- | --- |
| **Working build and production hardening (as delivered)** | **$5,500** recommended fixed fee<br>Range: $4,500–$7,000 | **3 weeks** (15 working days) | **2 rounds** |
| Optional matching Figma source file | +$900–$1,400 | +3–5 working days | 1 round |
| Static Figma-only mockup alternative (if no working prototype is needed) | $2,500–$3,500 | 2 weeks (10 working days) | 2 rounds |
| **Production MVP — Phase 1 pilot (remaining launch scope)** | **$30,000–$45,000** | **10–14 weeks** | 2 rounds per phase |
| **Production app — Phase 2 scale** | **$18,000–$30,000** | **6–8 weeks** | 2 rounds per phase |
| **Production total (Phases 1 + 2)** | **$48,000–$75,000** | **16–22 weeks** | 2 rounds per phase |

### What "revisions included" means

- A revision round is one consolidated set of feedback from a single point of contact.
- Copy tweaks, colour adjustments, spacing, ordering of fields/cards, and small content changes within the approved scope are included.
- Additional rounds are billed at **$750 per round** or **$95/hour**.
- New screens, new user roles, new data fields, or a change of flow direction are change requests and are re-quoted.

The build now includes production-hardened foundations that were originally planned for Phase 1. The production estimate below therefore covers the remaining live launch, operations, and scale scope rather than rebuilding accounts, payments, pickup verification, catalogue tools, or deployment files.

## 3. Delivered scope and assumptions

**Included in the delivered build:**

- Public search, compare offers, offer detail, store directory, store pages, and trust pages (How it works, For stores, FAQ, Contact, Terms, Privacy).
- Customer accounts, rotating refresh-cookie auth, profile, My reservations, forgot/reset password, and mobile navigation.
- Stripe Checkout deposit flow with signed webhook checks and a manual local/test provider; 8-character pickup code and QR pass.
- Retailer Pickups, Catalogue, and Store profile with lot CRUD, CSV import, held-stock protection, sold-out handling, and pickup confirmation.
- Admin Overview, Stores, Accounts, and Ledger with metrics, account/store management, filtered CSV export, and refunds.
- Alembic migrations, fail-closed config, health/readiness endpoints, JSON logs, CI, production Compose, Nginx headers, and an opt-in MCP adapter.
- Responsive web build, editable source code, automated backend/MCP/Playwright suites, and walkthrough documentation.
- One live walkthrough/hand-off call.

**Not included (operator or later scope):**

- Live Stripe and SMTP credentials, merchant account onboarding, Stripe Connect payouts, tax reporting, production hosting/DNS/TLS certificates, monitoring accounts, and live-provider go-live validation.
- POS/ERP integrations, delivery logistics, SMS, native mobile apps, or professional content/photo licensing.
- Shared Redis rate limiting, audit logging, and object storage for store photo uploads (documented follow-ups).
- Figma source file (optional add-on above).
- HST, third-party fees, or ongoing support.

**Assumptions:**

- Client feedback is returned within 2 business days at each review point.
- One point of contact consolidates feedback.
- Sample branding, copy, and photos are acceptable for the presentation stage.

## 4. Production launch and scale estimate

The delivered build already contains most of the original Phase 1 foundation, so the estimate is phased around the remaining launch work and later scale. The goal of Phase 1 is to launch with **2–5 stores in one region** and prove that shoppers will reserve and stores will honour holds.

### Phase 1 — Pilot launch: $30,000–$45,000 CAD, 10–14 weeks

Recommended first step: take the production-ready build live with **2–5 stores in one region** and validate the full customer-to-pickup loop.

- Live **Stripe** account configuration, test-mode checkout and webhook validation, refund verification, and merchant onboarding decisions (single merchant vs. Stripe Connect if marketplace payouts are needed).
- SMTP domain setup, deliverability checks, email receipt polish, and live password-reset verification.
- Production cloud topology, TLS edge proxy, backups, monitoring/alerting, log retention, secret management, and go-live runbook rehearsal.
- Pilot store onboarding, store content/photo coordination, legal review of terms and privacy, and launch QA with participating stores.
- Final-domain SEO, sitemap and analytics setup, accessibility review, and one round of beta testing with participating stores.
- Launch support and a prioritized post-launch fixes window.

### Phase 2 — Scale & integrations: $18,000–$30,000 CAD, 6–8 weeks

- POS/ERP inventory integrations (for example Lightspeed, Shopify, or custom APIs), or scheduled feed sync.
- Automated store onboarding and self-serve inventory management.
- Automated Stripe Connect payouts and reconciliation reports.
- SMS/push notifications, saved searches, wishlists, and re-engagement emails.
- Analytics dashboard, conversion tracking, and store performance reports.
- Bilingual English/French support and accessibility (WCAG 2.1 AA review).
- PWA/mobile app polish; optional native wrapper if required.
- Audit logging, stronger admin controls, and reporting exports.

### Value already built into this codebase

Because the build is already on the production stack with accounts, migrations, signed payment webhooks, pickup verification, retailer/admin tools, public pages, CI, production Compose, and automated tests, Phase 1 can focus on launch operations and pilot validation rather than rebuilding the foundation. Expect roughly **$4,000–$8,000 and 2–3 weeks of savings** compared with starting from a static Figma-only mockup, before counting the production hardening already included.

### Lean pilot option

If the first step needs to be smaller: **$22,000–$30,000 CAD, 8–10 weeks** for a single-city pilot with manual store onboarding, CSV inventory upload, Stripe deposit payments, pickup-code confirmation, retailer/admin dashboards, and email receipts, assuming the delivered build is used as the starting point. Automated payouts, POS integrations, and advanced reporting would be deferred.

### Suggested pilot structure for stores

- **90-day pilot** with 2–5 stores, one city, and one or two flooring categories (for example engineered hardwood and vinyl plank).
- **5% commission on completed sales**, charged only when the store confirms pickup; no listing fee during the pilot.
- Customer pays the 5% deposit online through Stripe Checkout (or in store where manual mode is configured); the store collects the remaining 95% at pickup.
- Stores send stock as a CSV or update it in the retailer portal during the pilot; POS integration comes later if the pilot succeeds.

## 5. Ongoing costs (after launch)

| Item | Estimated cost | Notes |
| --- | --- | --- |
| Hosting & infrastructure | **$100–$300 / month** | Managed PostgreSQL, app hosting, CDN, backups, transactional email/SMS |
| Maintenance & support | **$1,500–$2,500 / month**, or 15–20% of build cost annually | Dependency updates, monitoring, bug fixes, small enhancements; can be scoped as a monthly retainer |
| Payment processing | **~2.9% + $0.30 per online transaction** | Confirm current Stripe Canada rates; Connect payouts may add a small platform fee |
| Domain, email, SMS | **$20–$100 / month** | Scales with notification volume |

## 6. What changes the production estimate

These variables can move the production price up or down:

- **Inventory integration:** CSV upload is the lowest-cost path; live POS/ERP integrations typically add **$8,000–$20,000+** per system depending on API quality.
- **Payments & payouts:** single merchant account is simpler; automated marketplace payouts and tax reporting add design, compliance, and Stripe Connect work.
- **Store count and onboarding:** manual onboarding for a few stores is included in the pilot range; self-serve onboarding across dozens of stores adds scope.
- **QR scanning method:** browser-based scanning on staff phones is included; dedicated scanner hardware or native apps are extra.
- **Language & compliance:** English-only single-province launch is the baseline; bilingual EN/FR, multi-province tax handling, and formal privacy/security reviews are extra.
- **Content & photography:** store photography, copywriting, and branding design are not included.
- **Speed:** compressing the timeline by adding parallel resources can add 15–25% to cost.

## 7. Recommended next steps

1. Present the production-ready build to the first 2–5 stores and collect feedback on stock updates, pickup verification, and commission terms.
2. Confirm the pilot scope: stores, cities, flooring categories, deposit policy, Stripe account model, hosting/domain plan, and inventory format.
3. Approve the Phase 1 launch scope and sign a fixed-scope statement of work; reserve the live credential, TLS, monitoring, and go-live validation window.
4. Launch a soft pilot with real shoppers, then decide on Phase 2 integrations based on data.

---

*Prices are planning estimates in CAD before applicable taxes and are not a formal fixed-price quotation until scope is confirmed in writing. Third-party fees (payment processing, hosting, SMS/email) are billed at cost or paid directly by FloorFinder.*
