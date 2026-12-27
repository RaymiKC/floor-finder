# UX and mobile review: production-ready FloorFinder

- Date: 2026-12-26
- Role: UI/UX designer (subagent)
- Task id: W-01 (mobile and friendly UX review plus design guidance for new pages)
- Scope: current frontend under `frontend/src/` and `docs/screenshots/`, judged as end client and shopper. Read-only review; no application code, config, or docs outside this file changed.
- Evidence: App.tsx, AppShell.tsx, LoginPage, SearchPage, OffersPage, OfferDetailPage, ReservationPage, RetailerPage, AdminPage, components, styles.css, mobile-01 to mobile-07 and desktop 01/05 screenshots. Contrast ratios measured from styles.css tokens.
- Status: delivered for W-03 frontend builder; findings are verified against current code unless marked planned.

## 1. What is already good and must be preserved

- Calm, trustworthy palette (cream, forest, clay for retailer, navy for admin), Fraunces headings, tabular price figures. Keep the three role accents.
- Customer journey order is obvious: search > offers > offer detail > reservation, with step eyebrows and clear back links.
- Whole-box math is transparent (boxes x sq ft x price, whole-box total, 5% deposit, balance in store). Keep this summary on every customer screen.
- Offer cards, lot cards, KPI cards and the referral table already collapse cleanly at 760/560 px; the referral table becomes stacked cards.
- Pickup pass layout is strong (QR, large reference, store address, status pill, progress steps); retailer stock metrics (on hand / held / available) make hold protection visible. Extend both, do not redesign.
- Native `<dialog>` modal gives focus trap and Escape; global `:focus-visible` outline; `prefers-reduced-motion` block; meaningful image alt text; labeled inputs; `role=alert` inline errors; `role=status` loading and toast.
- Loading, empty, error and retry states exist on every current page. Reuse `AsyncState`, `StatusBadge`, `Toast`, `Modal`.

## 2. Current UX problems

### 2.1 Mobile (390 px and 360 px)

1. Header is two rows under 940 px (logo/actions + full-width Demo role switcher), about 119 px sticky. At 360 px signed-in and guest controls collapse to icons only (initials, logout, compass) with no account label or real navigation.
2. Prototype chrome dominates every screen: "Demo" switcher, "Demo guide", "FloorFinder prototype" footer, "Simulate QR scan", "Continue as retailer", demo accounts, "enter the demo password from the README", "Demo reservation - no payment is taken today", and the hard-coded hero card "Sample lot - Verified today / Natural Oak $4.00". Remove or gate behind an explicit demo flag in production builds.
3. Tap targets below 44 px: `.btn--sm` about 31 px, `.btn` about 41 px, `.role-switch__btn` 31-37 px, `.modal__close` 34 px, `.toast__close` 26 px, `.back-link` about 32 px, `.footer-link` about 16 px, `.auth-tab` about 32 px, `.select-control--sm select` 43 px, `.user-chip__logout` about 30 px at <=560 px.
4. Text is small: labels and meta use 0.61-0.79 rem (about 9.8-12.6 px), body 15 px, inputs 0.93 rem (about 14.9 px, triggers iOS zoom on focus). Raise base to 16 px under 760 px, inputs/selects to 16 px, mobile meta minimum 0.82 rem, labels minimum 0.72 rem.
5. Contrast fails WCAG AA for normal text: --muted #6e7b74 is 3.92:1 on --bg, 4.35:1 on --surface, 4.06:1 on --surface-soft, 3.69:1 on --surface-2; --amber #9c651e on amber-soft is 4.19:1; placeholder #9aa39e on surface-soft is 2.38:1; input border --line #dad3c5 on surface is 1.47:1 (needs 3:1 for controls). Fix tokens: --muted #56655e (5.4-6.0:1), --amber #7d4f12 (5.99:1), input border #8c8371 (3.69:1), placeholder #5a655f (5.57:1).
6. Offer detail hides the primary action: on mobile "Reserve 22 boxes for $110" sits after photo, four info tiles and a notice, roughly three screens down. Add a sticky bottom action bar from 940 px down (total, deposit, primary button) with safe-area padding.
7. Reservation page leadership is wrong: "Continue as retailer" is the primary button; the pickup code/reference is below the hero block on short screens. In production the pickup code is the hero: large grouped code, copy button, QR, store address, "Get directions", secondary "Cancel reservation".
8. Navigation is hidden in demo role buttons. There are no links to Search, Stores, How it works, My reservations, Account, For stores, Help, Terms or Privacy; guests and customers cannot reach them.
9. Long pages: retailer (holds + lots + activity) and admin (4 KPI cards + ledger + commission explainer) are long vertical scrolls on mobile. Use workspace tabs and keep summary cards above the fold of each tab.
10. Forms: errors are not linked to inputs (`aria-invalid`, `aria-describedby`), focus does not move to the first invalid field, search error renders below the submit button. Login has no show/hide password, no autofocus, no forgot-password link; register has no terms acceptance and password rules are static helper text.
11. Modals and toasts: modal close 34 px, backdrop click closes destructive confirmations, toast close 26 px, 4.5 s auto-dismiss with no pause, error toast uses polite status, and bottom-center toast will overlap future sticky bars/bottom nav.
12. Screen reader and keyboard gaps: no skip link; route change scrolls to top but focus stays on the old control and the new h1 is not announced; auth tablist has no tabpanel/aria-controls or arrow keys; offers skeleton is aria-hidden with no live region (heading changes silently).
13. Table semantics: referral table switches to `display:block` under 760 px, which drops table roles for some screen readers and relies on CSS `data-label` text. Prefer a real card list on mobile. Also check 360 px fixed sizes (hero h1 2.72 rem under 560 px, long store names, 0.61 rem metrics).

### 2.2 Desktop

- Header is crowded when signed in: logo, Demo switcher, truncated user chip ("Westside Floors - Mi..."), Sign out, Demo guide. Replace demo switcher with real navigation plus an account menu.
- Demo copy ("Demo", "Simulate QR scan", "Open customer view", "Prototype") weakens trust for a real marketplace. Production needs shopper/store/admin language from the glossary.
- `api.ts` network error tells users to "Make sure the backend is running". Replace with user-facing copy; add dedicated 401 (session expired, sign in again), 403 (not allowed) and 429 (slow down, try again in a minute) messages.
- Empty states link to "Open customer view" demo flow. Admin should get "Create your first store" or "No reservations match these filters"; retailer should get "Share your store page" or "Add your first lot". Missing production pages: checkout/payment states, account and My reservations, forgot/reset password, store directory and store pages, how it works, for stores, FAQ, contact, terms, privacy.

## 3. Friendly-interface recommendations for the production app

### 3.1 Navigation model

| Role | Desktop header | Mobile | Account |
| --- | --- | --- | --- |
| Guest | Search, Stores, How it works, For stores; Sign in; Create account | Logo + menu button (drawer with same links, Sign in, Create account); compact Sign in button on home | none |
| Customer | Search, Stores, How it works; My reservations; avatar menu | Single-row 56-64 px header; bottom tab bar: Search, Stores, Reservations, Account (4 items, 44 px+) | Avatar: My reservations, Account, Sign out |
| Retailer | Workspace tabs: Reservations, Catalogue, Store profile; account menu | Tabs as horizontal scroll pill bar or bottom nav: Pickups, Catalogue, Store; header shows store name | Store profile, Sign out |
| Admin | Tabs: Overview, Stores, Accounts, Ledger; Export CSV; account menu | Same tabs as scroll pill bar with 44 px targets; header shows role badge | Account, Sign out |

- Remove the demo role switcher from production. If a local demo still needs it, gate it with `VITE_DEMO_MODE`.
- Keep role accents in workspace surfaces, not in global navigation. Active nav item uses accent underline/pill plus `aria-current="page"`.
- Two-step flow for title/header: one h1 per page, one primary action per screen.

### 3.2 Home and search landing

- Keep the hero promise and search form above the fold on mobile (already true); tighten headline scale at 360 px and remove the "No account needed" note or change it to "Browse without an account. Sign in when you reserve."
- Add real trust row: "Whole-box totals before tax", "Stock checked by the store <relative time>", "5% deposit, balance at pickup", "Secure card payment via Stripe" (when Stripe mode).
- Replace the hard-coded hero card with a real featured lot from search/meta, or remove it.
- Below search: "How it works" 3 steps (keep), "Browse by city" and "Browse by type" chips from meta, "Clearance near you" grid (max 6 real lots using real price/availability), "Stores near you" teaser linking to the directory, and a "For stores" band (no listing fee, 5% only on completed pickup, "Have clearance stock? List it on FloorFinder" -> /for-stores).

### 3.3 Trust, how it works, store directory and store pages

- `/stores`: city filter and cards with store name, city, address, hours, active lot count, "View store". Empty state if no active stores.
- `/stores/:slug`: photo/hero, address with "Get directions" link, `tel:` phone, hours, store description, active lots as offer cards, "Reserve for pickup at this store". Hide inactive stores with a friendly not-found state.
- `/how-it-works`: shopper steps (search, compare whole-box total, reserve with deposit, pay balance and pick up), hold protection, cancellation/refund policy summary, pickup-code explanation.
- `/for-stores`: value bar (no listing fee, 5% only on completed pickup, qualified local buyers), steps (create store profile, add or CSV-import lots, confirm pickup with code), "Apply or contact" CTA.
- `/faq`: native `<details>/<summary>` accordion, 44 px summary rows, questions grouped by Shopper / Store / Payments.
- `/contact`: email link, response time, hours; no fake phone number. `/terms`, `/privacy`, accessibility statement: plain-language, dated, linked from footer and register form.
- Footer (all pages): How it works, Stores, For stores, FAQ, Contact, Terms, Privacy, plus "CAD before tax" and copyright. No "prototype" copy in production.

### 3.4 Account and My reservations

- `/account`: full name, email (read-only), phone, save button with inline success, change password, sign out. Role badge and store name for retailer.
- `/account/reservations`: filter chips Active / Completed / Cancelled; each card shows reference, status badge, payment badge, store, boxes, whole-box total, deposit, created date, and one state-aware primary action: "Pay $X deposit" (pending/unpaid), "Show pickup code" (reserved), "View details" (completed/cancelled). Empty state: "No reservations yet. Find flooring" with link to `/`.
- Failed payment offers "Try payment again"; expired explains the hold expired and links to search; cancellation uses the same confirmation dialog as the reservation page.

### 3.5 Login, register, forgot and reset password

- `/login`: email, password with show/hide toggle, "Forgot password?" link, primary Sign in, secondary Create account. No demo accounts or README hint in production. Autofocus email. Error summary in `role=alert`, inputs flagged `aria-invalid`.
- `/register`: full name, email, password with live requirement checklist, confirm password, required terms/privacy checkbox, submit "Create account". Note that store and admin accounts are created by FloorFinder.
- `/forgot-password`: email field, submit, generic confirmation "If an account exists for that email, we sent a reset link." with back link.
- `/reset-password`: new password, confirm, requirement checklist, success state to Sign in; invalid/expired token state with "Request a new link".
- Keep the safe `next` redirect and role-aware home (already implemented). Signed-in session card on `/login` is good; keep it.

### 3.6 Checkout and payment states

| State | Customer sees | Primary action |
| --- | --- | --- |
| pending_payment, unpaid | Banner: "We are holding these boxes until <time>." Countdown and deposit amount. | Pay $X deposit |
| Returning from Stripe | "Confirming your deposit..." loading state, then poll/refresh. | none |
| paid (Stripe) | "Deposit paid. Your boxes are held." Receipt reference. | Show pickup code |
| reserved (manual provider) | "Deposit of $X is collected in store at pickup." Labelled as manual, never as paid online. | Show pickup code |
| payment failed | Inline alert "Payment was not completed. No charge was kept on this hold." | Try payment again |
| expired | "This hold expired because the deposit was not paid. The boxes were released." | Search again |
| refund_pending | "Cancelled. Your $X refund is being processed (3-5 business days)." | Back to search |
| refunded | "Cancelled and refunded $X on <date>." | Back to search |

- All amounts in CAD before tax; always show whole-box total, deposit and balance. State clearly that the balance is paid in store.
- Never show raw provider IDs or error bodies. Map Stripe failures to plain messages.

### 3.7 Pickup code display and verification

- Customer pickup pass: show pickup code first (8 chars, large, grouped, monospace or tabular, copy button with "Copied" toast), then QR, then reference, store address, hours and "Get directions". Note "Show this code to store staff at pickup. Do not share it before pickup."
- States: pending payment shows a locked/greyed code area with "Pay the deposit to activate your pickup code"; reserved shows code; completed shows stamp and "Picked up on <date>"; cancelled/expired greys the pass and hides the code.
- Retailer confirmation: input for pickup code (uppercase, clear, 44+ px, autofocus) with optional scanner button. Wrong code: "That code does not match a reservation at <store>." Confirmation dialog shows customer first name, lot, boxes, balance due, and states "Confirming completes the sale and records commission." Duplicate confirmation shows "This pickup was already confirmed" instead of an error.
- Email/SMS copy should repeat the reference and code rules without exposing codes to retailers in list views.

### 3.8 Retailer catalogue and CSV import

- Workspace tabs: Reservations (waiting pickup, recent activity), Catalogue, Store profile. Keep the stock metric trio.
- Catalogue: cards with photo, name, type, price, SKU, status (Active / Inactive / Sold out), stock metrics, "Edit lot", "Deactivate". Top actions: "Add lot" primary, "Import CSV" secondary. On mobile open add/edit as a full-screen sheet or modal with 44 px controls and sticky Save.
- Add/edit lot form: name, flooring type, price per sq ft, sq ft per box, boxes on hand, deal tag, image URL with preview, description, SKU, active toggle. Validate inline; show held-stock protection message when on-hand is below held.
- CSV import: short instructions, required headers (name, flooring_type, price_per_sqft, sqft_per_box, on_hand_boxes, deal_tag, image_url), optional headers (description, sku, slug), "Download template" link, file input with file name/size, max 1 MB note. Result panel: created / updated / skipped counts and errors as a list with row number and message; offer "Fix and re-upload". Keep errors readable on mobile (no wide table).
- Deactivate with active holds: explanation dialog "3 boxes are held on this lot. Cancel or complete pickups first." No silent failure.

### 3.9 Admin management tabs

- Tabs: Overview (existing KPIs), Stores, Accounts, Ledger. Persist tab in URL query for back button and tests.
- Stores: list cards/table with city, address, phone, hours, active lots, status; "Add store" and "Edit store" modal forms; deactivate confirmation.
- Accounts: list with name, email, role badge, store, Active/Suspended; "Create retailer or admin account" form (role, store required for retailer); edit, reset password, suspend with confirmation. Explain "Cannot suspend your own account" and "At least one active admin is required" inline rather than as raw 409.
- Ledger: filters (status, payment status, store) as selects/chips; rows include payment badge and customer email; Export CSV button visible on mobile; mobile uses cards. Refund action uses confirmation dialog with exact amount and state.
- Keep "How the 5% works" explainer on Overview; move long explainers below tabs or details.

## 4. Exact UI patterns for the builder

- Header: single row, 56-64 px on mobile. Logo left, compact Sign in (guest) or avatar menu, menu button with `aria-expanded`/`aria-controls`. Drawer full height, focus trapped, closes on Escape/route change, 44 px rows, body scroll locked. Desktop: links left/centre, account menu right.
- Tabs/sections: URL-backed query or nested routes; render as `nav` with links and `aria-current="page"` or real `role=tablist` with `role=tab`, `aria-controls`, `tabpanel`, arrow keys. Mobile: horizontally scrollable pill bar with 44 px height and no clipped labels.
- Cards and tables: <=760 px single column cards; 761-1080 px two columns for offers/lots; desktop 3-4. Data tables become mobile card lists with visible labels (not pseudo-element only). Primary metric right aligned; status top right; CTA full width at card bottom.
- Button hierarchy: one primary filled accent per screen or card; secondary ghost outline; tertiary text link; destructive only in confirmation. Labels are verb + outcome: "Find flooring", "View deal", "Reserve 22 boxes for $110", "Pay $110 deposit", "Show pickup code", "Confirm pickup", "Save changes". Full width on mobile. Minimum 44 px height (48 px for form submits). Never hide the primary action behind an icon only.
- Copy tone: plain, warm, specific. Use glossary terms (lot, offer, whole-box total, deposit, balance, pickup pass, reference, held, available). Sentence case. Errors state what happened and the next step. No "Simulate", "Demo", "Prototype", "Submit".
- Status badges: text + color, never color alone. `pending_payment` = "Awaiting payment" (amber), `reserved` = "Reserved" (forest), `completed` = "Picked up" (green), `cancelled` = "Cancelled" (neutral), `expired` = "Expired" (neutral). Payment badges: Paid, Deposit due in store, Refund pending, Refunded, Failed.
- Forms: single column on mobile, two columns for short pairs on desktop; visible labels always; helper text and field error below input linked with `aria-describedby`; `aria-invalid` on error; error summary with `role=alert` and focus to first invalid field; inputs/selects 16 px, 48-52 px high; validate on submit and clear errors on change; disable submit only while busy with spinner plus verb ("Paying...", "Saving...").
- Sticky mobile actions: fixed bottom bar with gradient/solid surface, `padding-bottom: env(safe-area-inset-bottom)`, shows key number (total/deposit) and primary button; offset toasts and drawers above it; pages add bottom padding equal to bar height; hide sticky bar when keyboard is open on inputs inside modals.
- Payment state messaging: show status in three places: top banner on reservation, status badge on cards, and timeline step. Use countdown with absolute time fallback. Never imply payment succeeded before webhook/refresh confirms.
- Confirmation dialogs: for cancel reservation, mark sold out, deactivate lot/store/account, refund, and any destructive action. Question title, exact consequence and amounts, safe action first ("Keep reservation"), destructive button repeats the verb ("Cancel reservation and refund $110"). No backdrop-click close for destructive dialogs; return focus to trigger; close button 44 px hit area.
- Toasts: success/info auto-dismiss 4.5 s; error toast `role=alert` and stays until dismissed; close hit area 44 px; pause auto-dismiss on hover/focus; bottom centred above sticky bars and bottom nav; never the only feedback for form errors.
- Focus and motion: skip link to `#main`; on route change move focus to main h1 (`tabIndex=-1`) and set `document.title`; visible focus on every control including inputs; respect reduced motion (existing block); no hover-only information.

## 5. Prioritized checklist for builder and reviewer

### P0 (must be true before W-03 is done)

- [ ] Production build removes or gates all demo chrome: role switcher, demo guide/reset, prototype footer, demo accounts and README hint, "Simulate QR scan", "Continue as retailer/admin", demo reservation copy, hard-coded hero card.
- [ ] Production navigation for guest, customer, retailer, admin with single-row mobile header and menu/drawer or bottom nav; all role routes reachable.
- [ ] Tap targets >= 44 px (header controls, tabs, close buttons, back/footer links, sm buttons, selects) and mobile type scale (16 px inputs/base, no text under 12 px).
- [ ] Contrast tokens fixed (muted, amber, input borders, placeholders) and verified.
- [ ] Sticky mobile primary action on offer detail/reservation; pickup code is the first thing shown after reservation is paid/active.
- [ ] Payment lifecycle UI: pending_payment countdown, pay/retry, return-from-checkout loading, paid, failed, expired, refund_pending, refunded, manual-provider wording.
- [ ] Pickup code UI for customer (large code, copy, QR fallback) and retailer (code entry, validation, confirm dialog, idempotent retry message).
- [ ] Auth pages: login with refresh flow, register with terms and password checklist, forgot password, reset password, show/hide password, linked errors, no demo content.
- [ ] Account and My reservations with filters, state-aware actions and empty state.
- [ ] Retailer catalogue CRUD and CSV import with row errors; Admin Stores, Accounts, Ledger tabs, filters, export and refund confirm.
- [ ] States and accessibility: loading with visible status text, empty with real next step, 401/403/429/network shopper copy; skip link, route-change focus and title, modal focus return and no backdrop close on destructive, error toast role=alert, aria-invalid/describedby on forms, valid auth tab pattern, mobile card list instead of broken table semantics.

### P1 (production polish, should land with W-03 or immediately after)

- [ ] Public pages: store directory, store page, how it works, for stores, FAQ, contact, terms, privacy, accessibility; footer links.
- [ ] Home landing: real featured lots, city/type browse chips, trust row backed by real timestamps, for-stores band.
- [ ] Per-route document title and meta description; canonical links; noindex on account/checkout/admin.
- [ ] Tabs/sections persisted in URL; store/admin long pages split into tabs; copy reviewed against glossary for consistent "Picked up"/"Reserved"/"Awaiting payment" wording.
- [ ] Toast/bar coordination with safe-area and keyboard; reduced-motion pass on new screens.

### P2 (nice to have)

- [ ] Skeleton loading where latency is noticeable; lazy-load images below fold, priority on hero; friendly empty-state icons.
- [ ] Optional saved stores or recent searches only if the API supports it; visual regression snapshots at mobile widths.

### Acceptance checks at 390 px and 360 px (reviewer runs these)

1. No horizontal overflow: `document.documentElement.scrollWidth <= window.innerWidth` on `/`, `/offers`, `/offers/:id`, `/reservation/:ref`, `/account`, `/account/reservations`, `/login`, `/register`, `/forgot-password`, `/reset-password`, `/stores`, `/stores/:slug`, `/how-it-works`, `/for-stores`, `/faq`, `/terms`, `/privacy`, `/retailer` (all tabs), `/admin` (all tabs) at 390x844 and 360x800.
2. All interactive elements render a hit box >= 44 x 44 px (inline text links inside paragraphs may be 24 px with >= 8 px spacing). Measured by script over `a, button, input, select, textarea, [role=tab]`.
3. No clipped or truncated labels: header fits one row, brand/store/status names are not ellipsized, no button text clipped.
4. Primary actions visible: search on home reaches submit within 1.5 viewport heights; offer detail and reservation show sticky primary action; pickup code visible in first viewport after payment.
5. Header mobile menu opens, traps focus, closes on Escape and route change, and all role links are present.
6. Keyboard path: skip link first, logical tab order, visible focus on every control, dialogs trap and restore focus, destructive dialogs ignore backdrop click.
7. Contrast: normal text >= 4.5:1, large text >= 3:1, control borders >= 3:1, status badges pass; spot-check muted meta, reserved pill, placeholders.
8. Forms: invalid submit shows field text error, `aria-invalid=true`, focus moves to first error; server error shown in `role=alert`; no layout jump clips content.
9. 200 percent zoom and 320 CSS px width keep all actions usable. Sticky bars, bottom nav, toasts and modals never overlap and respect bottom safe area. Reduced motion disables animations and smooth scrolling with no lost content.
10. Production string scan: no "Demo", "prototype", "Simulate", "sample", "README", or hard-coded lot data in built output.
11. End-to-end: search > sign in > reserve > pay (or manual label) > pickup code > retailer confirm > My reservations shows Picked up.

## 6. Top 10 changes to make first

1. Replace demo chrome with real role-aware navigation (single-row mobile header, drawer or bottom nav, account menu).
2. Fix mobile fundamentals: 44 px targets, 16 px inputs/body, readable labels, safe-area sticky actions.
3. Fix contrast tokens and control borders so normal text and inputs pass AA.
4. Make pickup code first-class on the customer pass and add retailer code verification with clear errors.
5. Build payment states and messaging end to end, including manual provider wording and refund/expired handling.
6. Put a sticky Reserve/Pay bar on mobile offer detail and reservation screens.
7. Ship account + My reservations with filters, state-aware actions and helpful empty states.
8. Add retailer catalogue CRUD, CSV import with row errors, and admin Stores/Accounts/Ledger tabs with export and guarded destructive actions.
9. Complete auth lifecycle UI: forgot/reset, show password, terms, linked errors, and shopper-friendly 401/403/429/network copy.
10. Add public trust pages (stores, store detail, how it works, for stores, FAQ, contact, terms, privacy) plus accessibility pass (skip link, route focus, modal/toast fixes, table-to-cards).
