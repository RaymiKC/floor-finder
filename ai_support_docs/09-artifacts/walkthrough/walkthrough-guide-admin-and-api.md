# FloorFinder walkthrough guide (retailer, admin, API and mobile)

Pages 1 to 6 are in [walkthrough-guide.md](walkthrough-guide.md). Evidence: [e2e-report.md](e2e-report.md) (290/290 checks) and [`screenshots/`](screenshots) (45 PNG files, 2026-12-27).

## Page 7 - Retailer workspace (`/retailer`)

**Purpose:** confirm pickups with the customer one-time code and manage the assigned store's catalogue. Requires the retailer role. The demo retailer sees only **Westside Floors - Mississauga** as a fixed Assigned store (no store switcher when one location is assigned).

| Area | Control / data | Expected result |
| --- | --- | --- |
| Pickups tab | Pickup code input + Confirm pickup | Normalizes to 8 uppercase letters/digits, ignores spaces, calls `POST /api/retailer/pickups/confirm` |
| Pickups tab | Wrong code | Inline error `That code does not match a reservation at Westside Floors. Check the code and try again.` (HTTP 404) |
| Pickups tab | Correct code | Receipt card shows reference and boxes, customer first name, lot, sale value, deposit line, balance due, stock remaining and `Sale complete. Commission was recorded once on this pickup.` |
| Pickups tab | Repeat confirmation | Idempotent 200 for a completed reservation; commission and stock do not change again |
| Waiting for pickup | Active holds | Reference, status and payment badges, lot with boxes held, customer, deposit note, sale/deposit/balance, Enter pickup code (reserved holds), View details |
| Recent activity | Past reservations | Reference, lot/boxes, status and payment badges, sale value, picked up/cancelled time |
| Reservation view | `/reservation/{ref}` as retailer | Shows `Pickup codes are shown to the customer only.` with Open retailer workspace; no pickup code, QR or customer cancel action |
| Catalogue tab | Lot cards | Deal tag, status pill (Active, Sold out, Inactive), type, price, SKU, description, On hand / Held / Available metrics, hold note, last checked |
| Catalogue tab | Edit quantity | Whole numbers only; values below held boxes are rejected with `N boxes are held for active reservations and stay protected. Choose N or more.` |
| Catalogue tab | Mark sold out | Confirmation dialog; drops available stock to 0 while keeping held boxes protected; disabled when already unavailable |
| Catalogue tab | Deactivate / Reactivate | Deactivation is disabled with an explanation while boxes are held; otherwise soft-deletes (Inactive, hidden from shopper search and store page); Reactivate restores |
| Catalogue tab | Add lot | Dialog fields: Lot name, Flooring type, Price per sq. ft. (CAD), Sq. ft. per box, Boxes on hand, Deal tag, Image URL (http(s) or `/` path), Description, SKU, Active; inline validation; submit `Add lot` |
| Catalogue tab | Edit lot | Same fields pre-filled; `Save changes`; held stock still cannot go below held boxes |
| Catalogue tab | Import CSV | Required headers `name, flooring_type, price_per_sqft, sqft_per_box, on_hand_boxes, deal_tag, image_url`; optional `description, sku, slug`; Download template; max 1 MB; upserts by SKU or slug |
| Import result | Counts and errors | Shows Created, Updated, Skipped and Errors counts; invalid rows listed by row number with message while valid rows are saved |
| Store profile tab | Store details | Read-only name, city, address, phone, hours, description, active lot count, View public store page, Contact support |

## Page 8 - Admin workspace (`/admin`)

Requires the admin role. Tabs are URL-backed: Overview, Stores, Accounts, Ledger, plus Platform settings (`?tab=settings`) for platform administrators only.

| Area | Expected result |
| --- | --- |
| Overview KPIs | Reservations (total, active/picked up), Completed sales, Commission earned (5% of completed sales), Pending commission |
| After FF-10245 completes | 1 reservation (0 active, 1 picked up), $2,200 completed sales, $110 earned commission, $0 pending |
| Overview lists | Latest reservations with badges and totals; `5%` commission model explanation |
| Stores tab | Store cards with Active/Inactive status, address, phone, hours, active lot count; Add store; Edit store (name, city, address, phone, slug, hours, description, active); Deactivate store / Reactivate |
| Accounts tab | All accounts with role badge, Platform admin badge where set, and Active/Suspended status; Create account (retailer or admin, retailer needs a store); Edit account (name, email, phone, role, store, active, Platform administrator checkbox for admins, only changeable by platform admins); Reset password; self-demotion/suspension and removing the last admin/platform admin are blocked; regular admins cannot modify, reset, deactivate, or demote platform-admin accounts (`403 platform_admin_protected`) |
| Ledger tab | Filters by reservation status, payment status and store; desktop table and mobile cards; row shows referral, customer, store, sale value/deposit, commission with Earned/Pending/Not earned, status/payment badges, created/picked up |
| Ledger actions | `View` opens the reservation; `Refund` appears only when payment status is `paid` or `refund_pending` and the reservation is not completed. Manual in-store deposits (`not_required`) offer no refund action |
| Export CSV | Downloads `floorfinder-reservations.csv` (reference, status, payment_status, commission_state, customer name/email, store, totals, commission, timestamps) respecting current filters |
| Idempotent confirm | Repeating the retailer pickup confirmation via API returns 200 and leaves commission at $110, sales at $2,200 and completed count at 1 after reload |

### Platform settings tab (`/admin?tab=settings`)

Visible and usable only by platform administrators (the demo admin is seeded with `is_platform_admin=true`). Evidence: `desktop-27-platform-settings.png` and `mobile-390-12-platform-settings.png`.

| Area | Expected result |
| --- | --- |
| Visibility | Platform admin sees the Platform settings tab and can open `/admin?tab=settings`; a regular non-platform admin visiting `/admin?tab=settings` falls back to Overview with no Platform settings tab or panel, and API GET/PATCH `/api/admin/platform-settings` return 403 `Platform administrator access is required.` |
| Sections and fields | Payments (Payment provider select, Public web URL, Stripe secret key, Stripe webhook signing secret), Reservation holds (Hold duration minutes), Email notifications (SMTP host, port, username, SMTP password, From address, STARTTLS checkbox), Rate limits and logging (login/register/password-reset limits, windows and log level), Recent setting changes |
| Stripe secret state | Stripe key fields show `Not set`, `Configured by environment` or `Configured in panel` from the API `configured`/`overridden` flags; the inputs stay empty password fields and the API returns only those two booleans, never a value |
| Update flow | Hold duration 45 and Login attempts per account 7 save with `Platform settings saved. New requests use them immediately.`; inputs show 45 and 7, the login field shows the `Saved in panel` override tag, API GET reflects 45/7, and audit history lists both updated keys with `admin@floorfinder.demo` |
| Write-only SMTP secret | Saving a synthetic SMTP password returns 200 with `configured=true` and `overridden=true`; the value never appears in the PATCH response, GET response, page DOM or rendered text, the input clears, the field shows `Configured in panel`, and history records `smtp_password` without the value |
| Clear stored override | Clearing the SMTP override returns the field to its environment state (`Not set` locally), removes the Clear button, shows `SMTP password stored override cleared. The environment value applies again.` and adds a `cleared` audit entry without the secret |
| Restore | Setting hold duration back to 30 and Login attempts per account back to 5 clears their stored overrides (clear-on-env) and adds `cleared` audit entries; API GET confirms environment defaults and cleared SMTP secret; audit history keeps update and clear entries |
| Degraded fallback | If a stored row cannot be decrypted or parsed, all overrides fall back to environment defaults; GET returns applied `overridden_keys` empty and failing `ignored_keys`, the panel shows a degraded warning and ignored-secret status, and PATCH returns `409 platform_settings_degraded` until every ignored key is re-entered or cleared |
| Validation behavior | Unknown fields are rejected (`extra="forbid"`); `frontend_url` trims whitespace/trailing slashes and rejects embedded newlines; blank secrets are treated as unset; production/staging `frontend_url` must match an allowed CORS origin; over-limit/invalid values return 422 with submitted input stripped; sensitive changes rely on the platform-admin role (step-up re-auth is accepted follow-up KI-049) |

## Demo mode and demo reset

- Production UI (`VITE_DEMO_MODE=false`): no demo guide button, role switcher, demo accounts or demo footer text; the admin page has no demo reset control.
- Demo-mode pass (`VITE_DEMO_MODE=true` on port 5174): role switcher and `Open demo guide` are visible; guest guide shows `Five screens. One sample order.` and `Demo reset is available when signed in as Admin.`; login shows three demo role cards with `Use email`; signed-in admin sees `Reset demo`.
- The automated run resets data through the admin-only API `POST /api/demo/reset` (available when demo seeding is enabled in development/test). Reset restores seed lot stock, clears reservations and commission, and returns the next reference to `FF-10245`.
- Reset does not remove registered validation customers or soft-deleted non-seed lots. The walkthrough deactivates its `E2E` test lots before reset so shoppers never see them.

## Page 9 - Access guards

- Guests visiting `/retailer`, `/admin`, `/account`, `/account/reservations` or `/reservation/{ref}` are redirected to `/login?next=...`.
- A signed-in user with the wrong role sees `This area needs an admin account.` or `This area needs a retailer account.` with Switch account and Back to my workspace.
- Server-side dependencies still enforce 401/403 on every request; hiding UI is not authorization.
- Observation for follow-up: signing out from a guarded route can race with `RequireRole` and land on `/login?next=...` instead of `/` because `handleLogout` navigates after `logout()` clears the user (`frontend/src/components/AppShell.tsx` lines 259-265, `frontend/src/components/RequireRole.tsx` lines 29-31). The walkthrough helper handles both outcomes; it is a minor UX consistency issue.

## API function checklist (curl or HTTP client)

Set the token in a variable and never paste tokens into reports or screenshots.

```powershell
$login = Invoke-RestMethod -Method Post -Uri 'http://127.0.0.1:8000/api/auth/login' `
  -ContentType 'application/x-www-form-urlencoded' `
  -Body @{ username = 'shopper@floorfinder.demo'; password = $env:FLOORFINDER_DEMO_PASSWORD }
$headers = @{ Authorization = "Bearer $($login.access_token)" }
Invoke-RestMethod -Uri 'http://127.0.0.1:8000/api/auth/me' -Headers $headers
```

| Function | Endpoint | Access |
| --- | --- | --- |
| Register / login | `POST /api/auth/register`, `POST /api/auth/login` | Public; sets `ff_refresh` cookie |
| Refresh / logout | `POST /api/auth/refresh`, `POST /api/auth/logout` | Refresh cookie |
| Forgot / reset password | `POST /api/auth/forgot-password`, `POST /api/auth/reset-password` | Public; generic 202 for forgot |
| Profile | `GET/PATCH /api/auth/me` | Any authenticated |
| Search / quote / stores | `GET /api/offers/search`, `GET /api/offers/{id}`, `GET /api/stores`, `GET /api/stores/{slug}`, `GET /api/meta` | Public |
| Reservations | `POST /api/reservations`, `GET /api/reservations`, `GET /api/reservations/{ref}`, `POST /api/reservations/{ref}/cancel`, `POST /api/reservations/{ref}/pay` | Owner customer; retailer/admin view omits pickup code |
| Retailer inventory and lots | `GET /api/retailer/locations`, `GET /api/retailer/locations/{id}/inventory`, `POST /api/retailer/locations/{id}/lots`, `PUT/DELETE /api/retailer/lots/{id}`, `PUT /api/retailer/lots/{id}/stock`, `POST /api/retailer/lots/{id}/sold-out` | Assigned retailer |
| CSV import | `POST /api/retailer/locations/{id}/lots/import` (multipart `file`) | Assigned retailer |
| Pickup confirmation | `POST /api/retailer/pickups/confirm`, `POST /api/retailer/reservations/{ref}/confirm` with `pickup_code` | Assigned retailer |
| Admin overview / stores | `GET /api/admin/overview`, `GET/POST /api/admin/stores`, `PATCH /api/admin/stores/{id}` | Admin |
| Admin users | `GET/POST /api/admin/users`, `PATCH /api/admin/users/{id}` | Admin; platform admin flag changes are platform-admin only |
| Platform settings | `GET/PATCH /api/admin/platform-settings` | Platform administrator (`role=admin` and `is_platform_admin=true`); non-platform admins receive 403 |
| Admin ledger | `GET /api/admin/reservations`, `GET /api/admin/reservations/export`, `POST /api/admin/reservations/{ref}/refund` | Admin |
| Demo reset | `POST /api/demo/reset` | Admin; registered only when `SEED_DEMO_DATA=true` |
| Health / readiness | `GET /api/health`, `GET /api/ready` | Public |

Swagger UI at `/docs` (OAuth2 password flow) is available in development and test and disabled in production and staging. Never screenshot a live Curl block containing a bearer token.

## Mobile behavior (verified at 390x844 and 360x800)

- Routes checked for horizontal overflow: guest `/`, `/offers`, `/offers/2`, `/stores`, `/stores/westside-mississauga`, `/how-it-works`, `/for-stores`, `/faq`, `/contact`, `/terms`, `/privacy`, `/login`, `/register`, `/forgot-password`, `/reset-password`; customer `/`, `/offers`, `/offers/2`, `/account`, `/account/reservations`, `/reservation/FF-10245`; retailer `/retailer`, `/retailer?tab=catalogue`, `/retailer?tab=store`, `/account`; admin `/admin`, `/admin?tab=stores`, `/admin?tab=accounts`, `/admin?tab=ledger`, `/admin?tab=settings`, `/account`, `/stores`.
- Platform settings at 390 and 360: 36 interactive controls meet the 44px minimum and the panel, history rows and notice have no horizontal overflow.
- Tap targets: visible buttons, links (excluding inline prose links), inputs, selects, tabs and checkbox labels measure at least 44 px on key screens.
- Header menu button opens the drawer (`role=dialog`, `aria-expanded=true`); Escape closes it and returns focus to the menu button.
- Customer bottom navigation shows Search, Stores, Reservations and Account; retailer and admin keep drawer navigation.
- Offer detail and reservation pages show a sticky bottom action bar (guest reserve prompt, reservation directions/copy action) with a 44 px+ primary button.
- Admin ledger switches from table to stacked cards; desktop sticky bar stays hidden.

## Notes for the next run

- The report separates expected browser non-2xx responses (guest refresh 401, wrong password 401, invalid pickup code 404, invalid reset token 400) from the zero console-error assertion. Non-platform admin 403 checks for `/api/admin/platform-settings` are API-level checks.
- The walkthrough registers a unique `walkthrough.<timestamp>@floorfinder.demo` customer per run for registration and refresh-cookie evidence; demo reset does not delete it.
- The walkthrough also creates a unique non-platform validation admin (`walkthrough.admin.<timestamp>@floorfinder.demo`, not a platform admin) and suspends it in cleanup after confirming the 403 responses and tab fallback.
- Platform settings changed during the run are restored to the seeded defaults (30 hold minutes, 5 login attempts) and the synthetic SMTP secret override is cleared. Setting non-secret fields back to their environment defaults clears the stored overrides and records `cleared` audit rows, so restored defaults do not remain marked `Saved in panel`. The audit history keeps update and clear entries during the run; the local dummy DB was reset clean after the final run (0 `platform_settings` rows, 0 `platform_setting_audit` rows).
- The synthetic SMTP password and validation passwords are local script fixtures only and are never written to reports, guides or screenshots.
- Screenshot filenames are production-relevant (`desktop-*`, `desktop-demo-*`, `mobile-390-*`, `mobile-360-*`) and the folder is refreshed at the start of each run.
