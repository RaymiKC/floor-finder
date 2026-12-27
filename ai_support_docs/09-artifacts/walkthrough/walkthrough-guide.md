# FloorFinder walkthrough guide (page by page, function by function)

This guide explains how to use every page and function in the authenticated FloorFinder prototype. Demo passwords and local database credentials are intentionally not stored here; use the demo accounts section in [`README.md`](../../../README.md#demo-accounts) and your local gitignored `backend/.env`.

Evidence for this guide:

- Automated Playwright report: [`e2e-report.md`](e2e-report.md) (64/64 checks)
- Screenshots: [`screenshots/`](screenshots)
- MCP live integration report: [`mcp-integration-report.md`](mcp-integration-report.md) (19/19 checks)
- Security and code review: [`09-artifacts/reviews/`](../reviews/)

## Before you start

1. Start the stack:
   - Docker: set `$env:JWT_SECRET_KEY` to a random value of at least 32 characters, run `docker compose up --build`, then open `http://localhost:8080`. Compose binds ports to `127.0.0.1`.
   - Local: start the API on `http://127.0.0.1:8000` and Vite on `http://127.0.0.1:5173` as described in the README.
2. Open Swagger at `http://127.0.0.1:8000/docs` in development or test if you want to exercise endpoints directly. API docs are disabled when `ENVIRONMENT` is `production` or `staging`.
3. Demo accounts (all use the demo-only seed password documented in the README):

| Role | Email | What it can access |
| --- | --- | --- |
| Customer | `shopper@floorfinder.demo` | Public catalog, own reservations |
| Retailer | `retailer@floorfinder.demo` | Assigned store: Westside Floors - Mississauga |
| Admin | `admin@floorfinder.demo` | Referral metrics, ledger, admin reset |

You can also register a new customer from the login page.

## Page 1 - Public home and search (`/`)

**Purpose:** introduce FloorFinder and capture a project search. This page is public.

**Functions:**

| Control | How to use it | Expected result |
| --- | --- | --- |
| Pickup city | Choose `Mississauga` or `Brampton` | Filters offers by store city |
| Flooring type | Choose `Engineered hardwood`, `Vinyl plank`, or `Laminate` | Filters offers by type |
| Area (sq. ft.) | Enter a positive number, default `500` | Used in box math |
| Extra for waste | Choose `0%`, `5%`, `10%`, `15%`, or `20%`, default `10%` | Added before rounding up to whole boxes |
| Find flooring | Submit the form | Empty or invalid area shows an inline error; valid search opens `/offers` |
| Sign in | Header link for guests | Opens `/login?next=...` |
| Demo guide | Header compass button | Opens the five-step walkthrough; reset is hidden for guests and non-admins |
| Role switcher | Customer / Retailer / Admin buttons | Customer opens public home; Retailer and Admin send guests to login for that role |

**Sample search:** Mississauga, Engineered hardwood, 500 sq. ft., 10% waste. Result: 550 sq. ft. with waste, rounded up to 22 boxes at 25 sq. ft. per box.

## Page 2 - Compare offers (`/offers`)

**Purpose:** show only lots that can cover the entire project from one store.

**Functions:**

| Control | How to use it | Expected result |
| --- | --- | --- |
| Edit search / summary chips | Review city, type, area, waste, and boxes needed; click Edit search | Returns to page 1 with the current values prefilled |
| Sort by | Choose `Lowest total` or `Most stock available` | Reorders cards; URL sort parameter updates |
| Offer card | Read photo, deal tag, available boxes, price per sq. ft., box calculation, whole-box total, stock check time, deposit note | Lowest total is badged; only lots with `available >= required boxes` appear |
| View deal | Open a lot | Goes to `/offers/{id}` with the quote values |
| Empty state | Search for an area that no single lot can cover | Explains why no offer appears and offers Adjust search |

**Sample result:** three engineered hardwood lots cover 22 boxes. **Natural Oak** is lowest at $4.00/sq. ft. = **$2,200** total, **$110** deposit, **$2,090** balance. Smoked Walnut is $2,557.50 and Nordic Ash is $2,750.

## Page 3 - Offer detail and reserve (`/offers/{id}`)

**Purpose:** show the selected lot, store pickup details, stock protection, and the full price breakdown before reserving.

**Functions:**

| Control | How to use it | Expected result |
| --- | --- | --- |
| Back to offers | Return to the offers grid | Preserves search parameters |
| Detail tiles | Read pickup address, available boxes, last stock check, box coverage | Reflects live stock |
| Order summary | Review area, waste, coverage, boxes, price per sq. ft., total, deposit, balance | Sample: 500 sq. ft. + 10% = 550 sq. ft. = 22 boxes, $2,200 / $110 / $2,090 |
| Primary button (guest) | Click Sign in to reserve $110 | Redirects to /login with this offer as the return path |
| Primary button (customer) | Click Reserve 22 boxes for $110 | Creates a reservation and opens the pickup pass |
| Primary button (retailer or admin) | Click Switch to a customer account | Signs in again as a customer because reservations are customer-only |
| Insufficient stock | Open a lot whose available boxes are below the requirement | Warning explains the shortfall and disables reserving |
| Stock conflict on submit | Reserve when stock changed in another session | Shows the safe API error and refreshes the quote |

## Page 4 - Login and registration (`/login`)

**Purpose:** authenticate a customer, retailer, or admin, or create a new customer account.

**Functions:**

| Control | How to use it | Expected result |
| --- | --- | --- |
| Sign in tab | Enter email and password and submit | On success, returns to `next` or the role workspace; shows user chip in the header |
| Create customer account tab | Enter full name, email, password, confirm password | Creates a customer, signs in, and opens the public home |
| Demo account cards | Click **Use email** on a role card | Fills that demo email and focuses the password field |
| Wrong password | Submit an incorrect password | Shows generic `Incorrect email or password.`; repeated failures trigger 429 rate limiting |
| Role switch notice | Arrive from another role with `?reason=role` | Explains that signing in replaces the current session |
| Signed-in banner | Visit `/login` while signed in | Shows current account, Open workspace, and Sign out |
| Password rules (register) | Use at least 10 characters with uppercase, lowercase, a number, and a symbol | Weak passwords are rejected with a clear error |

**After sign-in:** the header shows initials, name, role, assigned store (for retailers), and a Sign out button. The header role switcher sends a signed-in user to login when the target role is different.

## Page 5 - Pickup pass and reservation (`/reservation/{reference}`)

**Purpose:** confirm the hold and provide the in-store pickup code. Requires authentication; customers see only their own reservations.

**Functions:**

| Control | How to use it | Expected result |
| --- | --- | --- |
| Pickup pass | Show QR code, reference, store address, and status | Sample reference is `FF-10245`; QR encodes `https://floorfinder.ca/scan/FF-10245` |
| Order summary | Review boxes, area, price calculation, total, deposit, balance | Matches the quote |
| Progress timeline | Track Reserved online, Pay balance and pick up, Sale complete | Updates with status |
| Continue as retailer (customer, reserved) | Opens login for the retailer role, then returns to the retailer workspace with this reference | Retailer can scan and confirm the pickup |
| Cancel reservation (customer only) | Opens a confirmation dialog; confirm to release the hold | Reservation becomes Cancelled and stock returns; cancelling again is safe |
| Retailer or admin viewing the pass | Open the pass from the retailer workspace or admin overview | Shows Open retailer workspace or Open admin overview; customer cancel is hidden and the API still rejects non-customer cancel with 403 |
| Continue as admin (customer, completed) | Opens login for admin and returns to the referral ledger | Admin sees the completed sale and commission |
| Access control (direct URL) | Sign in as a different customer and open someone else's reference | Server returns 404 to avoid leaking reservation existence |

## Page 6 - Retailer workspace (`/retailer`)

**Purpose:** manage stock for the retailer's assigned store and confirm online holds. Requires the retailer role.

**Functions:**

| Area | Control / data | Expected result |
| --- | --- | --- |
| Header | Assigned store | Shows only Westside Floors - Mississauga for the demo retailer |
| Waiting for pickup | Active hold card | Shows reference `FF-10245`, customer name, boxes held, sale value, deposit, balance |
| Simulate QR scan | Opens the reservation-found dialog with QR and totals | Confirm sale completes the reservation, releases the hold, and updates stock |
| Stock by lot | On hand / Held / Available | Natural Oak starts at 30 / 22 / 8 and becomes 8 / 0 / 8 after pickup |
| Edit quantity | Change boxes on hand | Valid values update counts; any value below held boxes is rejected with a protected-stock message |
| Mark sold out | Confirm on a lot | Sets available and on-hand to the held count (22 held stays protected; an unheld lot drops to 0) |
| Recent activity | Completed or cancelled rows | Completed row offers View commission, which opens admin login |
| Other store access | Call another location or lot directly | Server rejects with 403 (wrong location) or 404 (lot not at assigned store) |


---

Continued in [walkthrough-guide-admin-and-api.md](walkthrough-guide-admin-and-api.md): Page 7 Admin workspace, Page 8 access guards, Page 9 Swagger UI, API and MCP checklists, and mobile behavior.
