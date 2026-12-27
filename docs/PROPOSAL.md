# FloorFinder — Prototype & Production Estimate

**Prepared for:** Daniela Toska, FloorFinder.ca  
**Date:** 26 December 2026  
**Currency:** CAD, excluding HST  
**Validity:** 30 days

## 1. What has been delivered

A working, clickable website prototype — not a static slide deck — with three role-based interfaces and sample data:

- **Customer:** search local flooring stock, compare whole-box offers, reserve 22 boxes with a simulated 5% deposit, and receive a pickup pass with QR code and reference `FF-10245`.
- **Retailer:** view `on hand / held / available` stock, edit quantities while protecting holds, mark a lot sold out, simulate scanning `FF-10245`, and confirm the sale.
- **Admin:** track the referral from Reserved to Completed, see the $2,200 sale value and $110 commission earned once, and review pending commission.
- **Demo controls:** five-step Demo guide, admin-only reset, responsive desktop/mobile layouts, and seeded sample stores/lots.

**Stack:** React + Vite + TypeScript, Python + FastAPI, PostgreSQL.

**Prototype hardening included:** email/password sign-in with demo customer, retailer and admin accounts, role-based access, store-scoped retailer data, owned reservations, protected Swagger endpoints, an MCP server for agent clients, and a local dummy PostgreSQL database. These support store presentations and technical due diligence without changing the fixed prototype fee.

**Source & previews:** all editable source is in this project; captured screens are in [`docs/screenshots`](screenshots).

> **Note on Figma:** the brief asked for a shareable Figma link and editable source file. This deliverable is the editable source and a running browser prototype, which is more useful for testing the concept and presenting live. If a matching Figma source file is required for design sign-off, it can be produced from these screens as an optional add-on below.

## 2. Investment summary

| Deliverable | Estimate (CAD) | Timeline | Revisions included |
| --- | --- | --- | --- |
| **Clickable prototype (as delivered)** | **$5,500** recommended fixed fee<br>Range: $4,500–$7,000 | **3 weeks** (15 working days) | **2 rounds** |
| Optional matching Figma source file | +$900–$1,400 | +3–5 working days | 1 round |
| Static Figma-only mockup alternative (if no working prototype is needed) | $2,500–$3,500 | 2 weeks (10 working days) | 2 rounds |
| **Production MVP — Phase 1 pilot** | **$30,000–$45,000** | **10–14 weeks** | 2 rounds per phase |
| **Production app — Phase 2 scale** | **$18,000–$30,000** | **6–8 weeks** | 2 rounds per phase |
| **Production total (Phases 1 + 2)** | **$48,000–$75,000** | **16–22 weeks** | 2 rounds per phase |

### What "revisions included" means

- A revision round is one consolidated set of feedback from a single point of contact.
- Copy tweaks, colour adjustments, spacing, ordering of fields/cards, and small content changes within the approved scope are included.
- Additional rounds are billed at **$750 per round** or **$95/hour**.
- New screens, new user roles, new data fields, or a change of flow direction are change requests and are re-quoted.

## 3. Prototype scope and assumptions

**Included in the prototype fee:**

- Five linked screens: Customer Search, Compare Offers, Reserve, Retailer Stock & Sales, Admin Referrals.
- Three role views with a demo switcher, sample stores, 12 sample lots, and sample photos.
- Working price/box math, 5% deposit, QR pickup pass, inventory hold protection, completion flow, commission ledger, and reset.
- Responsive web build and source code.
- One live walkthrough/hand-off call.

**Not included:**

- User accounts, real payments, real refunds, real QR scanning, POS/inventory integrations, email/SMS, tax, delivery, or production hosting.
- Figma source file (optional add-on above).
- Content/photo licensing or a professional photo shoot.
- HST, third-party fees, or ongoing support.

**Assumptions:**

- Client feedback is returned within 2 business days at each review point.
- One point of contact consolidates feedback.
- Sample branding, copy, and photos are acceptable for the presentation stage.

## 4. Future production app estimate

The production build takes the concept from a convincing prototype to a live marketplace. The estimate is phased so you can validate stores before committing to the full build.

### Phase 1 — Pilot MVP: $30,000–$45,000 CAD, 10–14 weeks

Recommended first step: launch with **2–5 stores in one region** and prove that shoppers will reserve and stores will honour holds.

- Customer accounts and authentication; retailer and admin roles with permissions.
- Real deposits and payments through **Stripe Connect** (5% deposit online, balance paid in store, commission recorded on completion).
- Real QR pickup validation (unique, single-use codes; scan/redeem from a phone).
- Retailer inventory management: add/edit lots, stock counts, hold protection, sold-out, CSV bulk import, reservation lookup.
- Customer email confirmations, reminders, and cancellation/release flow.
- Admin referral ledger, commission reporting, and payout export (CSV; automated payouts can move to Phase 2).
- Store and lot pages, search, filters, basic SEO for Mississauga/Brampton launch.
- Cloud deployment, backups, error monitoring, baseline security, privacy policy and terms support, QA, and launch support.
- One round of beta testing with participating stores.

### Phase 2 — Scale & integrations: $18,000–$30,000 CAD, 6–8 weeks

- POS/ERP inventory integrations (for example Lightspeed, Shopify, or custom APIs), or scheduled feed sync.
- Automated store onboarding and self-serve inventory management.
- Automated Stripe Connect payouts and reconciliation reports.
- SMS/push notifications, saved searches, wishlists, and re-engagement emails.
- Analytics dashboard, conversion tracking, and store performance reports.
- Bilingual English/French support and accessibility (WCAG 2.1 AA review).
- PWA/mobile app polish; optional native wrapper if required.
- Audit logging, stronger admin controls, and reporting exports.

### Discount for reusing this prototype

Because the prototype is already built on the proposed production stack, Phase 1 can reuse the data model, API structure, design system, and core screens. Expect roughly **$4,000–$8,000 and 2–3 weeks of savings** compared with starting from a static Figma-only mockup. The prototype itself would still be hardened: authentication, migrations, payment security, and integrations are new work.

### Lean pilot option

If the first step needs to be smaller: **$22,000–$30,000 CAD, 8–10 weeks** for a single-city pilot with manual store onboarding, CSV inventory upload, Stripe deposit payments, QR confirmation, basic retailer/admin dashboards, and email receipts. Automated payouts, POS integrations, and advanced reporting would be deferred.

### Suggested pilot structure for stores

- **90-day pilot** with 2–5 stores, one city, and one or two flooring categories (for example engineered hardwood and vinyl plank).
- **5% commission on completed sales**, charged only when the store confirms pickup; no listing fee during the pilot.
- Customer pays the 5% deposit online; the store collects the remaining 95% at pickup.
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

1. Present the clickable prototype to the first 2–5 stores and collect their feedback on stock updates, pickup verification, and commission terms.
2. Confirm the pilot scope: stores, cities, flooring categories, deposit policy, payment provider, and inventory format.
3. Approve Phase 1 scope and sign a fixed-scope statement of work; reserve 2–3 weeks for discovery/auth/payment setup before UI build starts.
4. Launch a soft pilot with real shoppers, then decide on Phase 2 integrations based on data.

---

*Prices are planning estimates in CAD before applicable taxes and are not a formal fixed-price quotation until scope is confirmed in writing. Third-party fees (payment processing, hosting, SMS/email) are billed at cost or paid directly by FloorFinder.*
