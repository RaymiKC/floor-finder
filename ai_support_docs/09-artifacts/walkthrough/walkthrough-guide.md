# FloorFinder walkthrough guide (production flows)

This guide explains every page and primary function in the production-ready FloorFinder app covered by W-05. Demo passwords and local database credentials are never stored here; use the demo accounts in [`README.md`](../../../README.md#demo-accounts) and the local gitignored `backend/.env`.

Evidence (verified 2026-12-27):

- Automated Playwright report: [`e2e-report.md`](e2e-report.md) and [`e2e-report.json`](e2e-report.json) (290/290 checks, 0 unexpected console errors)
- Screenshots: [`screenshots/`](screenshots) (45 PNG files: desktop production, demo-mode pass, mobile 390 and 360, including platform settings)
- Script: `e2e/walkthrough.mjs`, run with `cd e2e; npm run walkthrough`
- MCP live report from the earlier phase: [`mcp-integration-report.md`](mcp-integration-report.md)

## Environment

| Service | Value |
| --- | --- |
| API | `http://127.0.0.1:8000`, `ENVIRONMENT=development`, `PAYMENTS_PROVIDER=manual`, `SEED_DEMO_DATA=true` |
| Production-UI web app | `http://127.0.0.1:5173` with `VITE_DEMO_MODE=false` (no demo guide, role switcher or demo cards) |
| Demo-mode pass | `http://127.0.0.1:5174` with `VITE_DEMO_MODE=true` |
| Database | local dummy PostgreSQL seeded with 6 stores, 12 lots and 3 demo users |
| Browser | system Chrome through `playwright-core` |

The walkthrough starts a fresh API and both Vite servers, fails fast if ports 8000 or 5173 are already listening (override with `FLOORFINDER_REUSE_SERVERS=1`), and stops every process it spawned in a `finally` block, including on failure. The temporary CSV is removed and owned ports are confirmed free before exit.

## Demo accounts

| Role | Email | Access |
| --- | --- | --- |
| Customer | `shopper@floorfinder.demo` | Public catalogue plus own reservations and account |
| Retailer | `retailer@floorfinder.demo` | Assigned store only: Westside Floors - Mississauga |
| Admin | `admin@floorfinder.demo` | Overview, stores, accounts, ledger, admin API reset |

The demo-only password is public in `README.md` and can be overridden with `DEMO_USER_PASSWORD` in `backend/.env`; the script loads it silently. New customers can be registered at `/register`.

## Page 1 - Home and search (`/`)

| Control / area | Expected result |
| --- | --- |
| Defaults | Pickup city `Mississauga`, flooring type `Engineered hardwood`, area `500`, waste `10%` |
| Area validation | Empty or non-positive area shows `Enter a project area greater than 0 sq. ft.`; over 100,000 is also rejected |
| Find flooring | Opens `/offers` with the criteria in the query string |
| Header | Guest sees `Sign in`; production UI hides demo guide, role switcher and demo footer notes |
| Page sections | Hero, search panel, browse chips, featured lots, stores teaser, for-stores band, how-it-works |

## Page 2 - Compare offers (`/offers?city=...`)

| Control / area | Expected result |
| --- | --- |
| Summary | Shows city, type, project area, waste, boxes needed (sample: 22 boxes) and Edit search |
| Sort by | `Lowest total` (default) and `Most stock available` reorder cards and update the URL |
| Offer card | Photo, deal tag, `Lowest total` badge, available boxes, price per sq. ft., box calculation, whole-box total, stock check time, deposit/balance note |
| Sample result | Three engineered hardwood lots in Mississauga; Natural Oak is lowest at $2,200 total, $110 deposit and $2,090 balance |
| View deal | Opens `/offers/{id}` keeping the search criteria |
| Empty state | Explains when no single lot covers the project and offers Adjust search / Browse stores |

## Page 3 - Offer detail and reserve (`/offers/{id}`)

| Control / area | Expected result |
| --- | --- |
| Detail tiles | Pickup store, address, phone, hours, available boxes, held note, last stock check, box coverage and SKU |
| Order summary | Project area, waste, coverage (550 sq. ft.), 22 boxes, total $2,200, 5% deposit $110, balance $2,090 |
| Guest primary action | `Sign in to reserve $110` sends to `/login?next=...`; production login shows no demo cards |
| Customer primary action | `Reserve 22 boxes for $110` creates a manual-provider reservation and opens `/reservation/FF-10245` |
| Non-customer | Retailer/admin see the switch-account notice and cannot reserve |
| Sticky action bar | Hidden on desktop (tested at 1440 px); visible at <=940 px with total, deposit and primary action |
| Insufficient stock | Disabled reserve with a shortfall notice when available boxes are below the required boxes |

## Public trust and store pages

| Route | Expected content and functions |
| --- | --- |
| `/stores` | Heading `Stores near you.`, six seed store cards, city filter chips (All cities, Brampton, Mississauga), address, hours when set, active lot count, View store |
| `/stores/{slug}` | Store hero, Get directions, phone link, active lots list with View offer, whole-box/pickup notice |
| `/how-it-works` | Four simple steps, Your total explained, Holds, pickup codes and refunds |
| `/for-stores` | Store benefits, How it works for your store, catalogue tools, Commission recorded once |
| `/faq` | Grouped `<details>` accordion for shoppers, payments/refunds and stores |
| `/contact` | Email `hello@floorfinder.ca`, response time, pickup-code privacy reminder, store link |
| `/terms`, `/privacy` | Plain-language legal and privacy sections with contact link |

## Page 4 - Login, registration, refresh session and password help

| Control / route | Expected result |
| --- | --- |
| `/login` | Sign in / Create customer account tabs; production shows `Why FloorFinder` aside and no demo accounts or demo note |
| Wrong password | Generic `Incorrect email or password.` (HTTP 401) with no account enumeration |
| `/register` tab | Full name, email, password checklist (10+ chars, upper, lower, number, symbol), confirm password, terms checkbox; creates customer and signs in |
| Refresh cookie | Login and registration set `ff_refresh` HttpOnly, SameSite=Lax, Path `/api/auth`, non-secure in local development; access token stays in memory only |
| Reload | Full page reload calls `POST /api/auth/refresh` (200) and restores the customer header; no token is stored in localStorage or sessionStorage |
| `/forgot-password` | Valid and unknown emails both return HTTP 202 and the same generic message; confirmation shows no reset link or token; invalid email is rejected inline |
| `/reset-password` | Missing token shows `That reset link is invalid or has expired.`; invalid token submit returns 400 and the same safe error state with Request a new link |
| Sign out | Account menu or profile Sign out revokes the refresh session and clears the cookie |

## Page 5 - Account settings and My reservations

| Route | Expected content and functions |
| --- | --- |
| `/account` | Identity card with role badge; Profile form with full name, read-only email and optional phone; Save changes shows `Profile saved.`; Sign out; reset-by-email link |
| `/account/reservations` | All / Active / Past filter chips with counts; reservation cards with status and payment badges, boxes, total, deposit, created date; `Show pickup code` for active holds and `View details` for past holds |

## Page 6 - Reservation and pickup pass (`/reservation/{reference}`)

| Area | Expected result |
| --- | --- |
| Manual provider | New reservation is `reserved` / `payment_status=not_required`; headline `Your flooring is on hold.`; notice says the deposit is collected in store and no online payment is needed |
| Pickup pass | Badges `Reserved` and `Deposit due in store`, 8-character pickup code formatted `XXXX XXXX`, QR code (`data:image/svg+xml`), store address, reference and Get directions |
| Order summary | Reference, quantity, project area, price calculation, total, deposit due in store, balance due in store, manual payment note |
| Progress steps | Reserved online, Pay balance and pick up, Sale complete |
| Customer actions | Get directions, Cancel reservation (dialog copy depends on payment status), View in My reservations; sticky mobile bar offers Get directions or Copy pickup code |
| Retailer/admin view | Pickup code and QR are not rendered; role-specific button opens the retailer workspace or admin ledger; customer cancel is hidden |

Stripe-only states (`pending_payment`, `paid`, `expired`, `refund_pending`, `refunded`) render dedicated headline/step/cancel copy and Pay/Check payment/refund actions when applicable. Local validation uses the manual provider.

## Production-flow checklist (verified 2026-12-27)

- [x] Demo data reset via admin API before the run; seeded defaults restored at the end
- [x] Public search, validation, offers, lowest total, sorting and offer detail
- [x] Store directory, store detail, how-it-works, for-stores, FAQ, contact, terms, privacy
- [x] Production login without demo chrome, wrong password, registration and refresh-cookie reload
- [x] Account settings save and My reservations list
- [x] Manual reservation FF-10245, pickup code, QR, confirmation copy and account entry
- [x] Retailer store scope, pickup code confirmation, stock protection, catalogue CRUD, CSV import and cleanup
- [x] Admin overview, stores, accounts, ledger, CSV export, idempotent pickup confirmation and reset
- [x] Platform settings for the platform administrator: fields, updates and audit history, write-only SMTP secret set/clear, Stripe configured state, non-platform admin 403 and tab fallback, restored defaults
- [x] Forgot-password generic 202 response and reset-password error states
- [x] Demo-mode pass: role switcher, demo guide, demo cards and admin reset control
- [x] Mobile at 390x844 and 360x800: overflow, 44px tap targets, drawer Escape, bottom nav, sticky actions
- [x] No unexpected browser console errors or unhandled page errors

Retailer, admin, platform settings, access guard, API and mobile details continue in [walkthrough-guide-admin-and-api.md](walkthrough-guide-admin-and-api.md).
