# Business rules

Single source of truth for FloorFinder domain rules. `backend/app/services.py`, `catalogue_service.py`, and `admin_service.py` implement these; tests in `backend/tests/` verify them. Change this file and the code together.

## Constants (`verified`)

| Constant | Value | Source |
| --- | --- | --- |
| Box coverage | 25 sq ft per box, stored per lot as `sqft_per_box` | `seed_data.py` |
| Deposit and commission rate | 5 percent (`DEPOSIT_RATE = 0.05`) | `seed_data.py` |
| Currency | CAD, before tax | `seed_data.py` |
| Starting reservation reference | `FF-10245` (`STARTING_REFERENCE = 10245`) | `seed_data.py` |
| Reference sequence name | `reservation_reference` | `seed_data.py` |
| Allowed waste options | 0, 5, 10, 15, 20 percent | `seed_data.py` |
| Cities | Mississauga, Brampton | `seed_data.py` |
| Flooring types | Engineered hardwood, Vinyl plank, Laminate | `seed_data.py` |
| Unpaid hold lifetime | `RESERVATION_HOLD_MINUTES`, default 30, minimum 30, plus a 60-second Stripe expiry buffer | `config.py`, `services.py` |
| Pickup code | 8 characters from `ABCDEFGHJKLMNPQRSTUVWXYZ23456789` (no I, O, 0, 1), unique | `services.py` |
| QR payload | `floorfinder-pickup:{reference}:{pickup_code}` | `services.py` |

## Quote math (`verified`)

1. `sqft_with_waste = area_sqft * (1 + waste_percent / 100)`.
2. `required_boxes = max(1, ceil(sqft_with_waste / sqft_per_box))`, using ceiling rounding.
3. `project_total = required_boxes * sqft_per_box * price_per_sqft`.
4. `deposit_amount = round_half_up(project_total * 0.05, cents)`.
5. `balance_amount = project_total - deposit_amount`.
6. Money is rounded half-up to cents. Area must be greater than 0 and at most 100,000 sq ft. Waste is 0 to 50 percent.

Sample: 500 sq ft, 10 percent waste, 25 sq ft per box, $4.00 per sq ft:

- `sqft_with_waste` = 550. `required_boxes` = ceil(550 / 25) = 22.
- `project_total` = 22 * 25 * 4.00 = $2,200.00. Deposit = $110.00. Balance = $2,090.00.

## Search, stores, and offers (`verified`)

- Public endpoints return only active lots (`FlooringLot.is_active`) from active stores (`StoreLocation.is_active`). Search filters by city, flooring type, minimum availability, and sorts by `price` or `availability`.
- A lot appears in results only if `available_boxes >= required_boxes` for the whole project from one store.
- `available_boxes = max(0, on_hand_boxes - held_boxes)`. `held_boxes` is the sum of `quantity_boxes` for active holds: `reserved` reservations plus `pending_payment` reservations whose `expires_at` is null or later than now. `expired`, `cancelled`, and `completed` reservations do not hold stock.
- Offer detail returns the same quote math with `lowest_total` and `can_reserve` flags. Quote and offer lookups never reserve stock.
- `/api/meta` returns cities, flooring types, waste options, box coverage, deposit rate, currency, counts, and active stores. Store detail returns the store profile and its active lots; unknown or inactive stores return 404 `store_not_found`.

## Reservation lifecycle (`verified`)

States: `pending_payment`, `reserved`, `completed`, `cancelled`, `expired`. Payment states: `unpaid`, `paid`, `refund_pending`, `refunded`, `not_required`, `failed`. Providers: `manual`, `stripe`. All are constrained in the database.

Active holds are `reserved` plus `pending_payment` before `expires_at` (or with no `expires_at`).

Expiry: `expire_stale_reservations` moves `pending_payment` rows whose payment status is `unpaid` or `failed` and whose `expires_at <= now` to `expired`, clearing `checkout_url`. Expiry runs lazily at the start of reservation create/list/pay/cancel, reservation read, public store detail, retailer inventory, pickup confirmation, admin overview/ledger, and demo reset paths. There is no background scheduler yet.

Create reservation:

- Customer-only. Runs in a transaction with row-level locks on the lot and reference sequence, and expires stale holds first.
- Rejects with 404 `offer_not_found` for missing, inactive, or inactive-store lots, and 409 `insufficient_stock` when `required_boxes > available_boxes`. No sequence value or reservation row is kept on failure.
- Assigns `FF-<next_value>` and increments the sequence, starting at `FF-10245`. Generates a unique 8-character pickup code.
- Stores customer name, area, waste, sqft with waste, quantity, total, deposit, balance. `commission_amount` starts as null.
- **Manual provider (`PAYMENTS_PROVIDER=manual`):** creates `reserved` / `not_required`, provider `manual`, with no `expires_at`; deposit is collected in store. Sends the reservation-created notification.
- **Stripe provider:** creates `pending_payment` / `unpaid`, provider `stripe`, `expires_at = now + max(30, hold minutes) + 60 seconds`, and a Stripe Checkout Session for the deposit in CAD. Stores the Checkout Session id in `payment_reference` and the URL in `checkout_url`. A provider failure returns 502 `payment_provider_error` and rolls back the reservation and sequence.

Pay reservation (Stripe only):

- Owning customer only; others get 404. Manual mode returns 409 `manual_payment`.
- Allowed for `pending_payment` with `unpaid` or `failed`, or `expired` with `unpaid`. Returns 409 `already_paid` for `reserved` or `completed`, `reservation_cancelled` for cancelled, and `not_payable` for other states.
- Re-checks stock excluding the reservation's own hold, expires the previous Checkout Session via Stripe when one exists, sets `expires_at` to now plus hold minutes plus 60 seconds, creates a new Checkout Session, and returns `{checkout_url, expires_at}`.

Stripe webhook:

- Verifies the raw body signature before parsing. Invalid or missing signatures return 400 `invalid_signature`; unknown event types return 200.
- `checkout.session.completed` requires `payment_status=paid`, `amount_total` equal to the reservation deposit in cents, and `currency=cad`; otherwise the event is acknowledged without state change. A retried or mismatched payment is never applied.
- For `pending_payment`, completion moves the reservation to `reserved` / `paid`, sets `paid_at`, stores the PaymentIntent (or session id) in `payment_reference`, clears `checkout_url`, and notifies the customer.
- For `expired` with `unpaid` or `failed` payment, completion rechecks available stock excluding the reservation. If the lot is active and stock covers the quantity, it becomes `reserved` / `paid` and notifies; otherwise it stays `expired` with `payment_status=paid`, `payment_reference`, `paid_at`, and `checkout_url` cleared so the payment is visible and refundable.
- For `cancelled` with `unpaid` or `failed` payment (Stripe provider), completion records `payment_status=paid`, `payment_reference`, and `paid_at` on the cancelled reservation without holding stock, so it can be refunded. No deposit-paid notification is sent for these late payments.
- `checkout.session.expired` moves `pending_payment` with payment `unpaid` or `failed` to `expired` and clears `checkout_url` only when the event session id equals the reservation's current `payment_reference`. Expiry events for superseded sessions are ignored.

Cancel reservation:

- Owning customer only; others receive 404. Admin and retailer roles cannot cancel.
- `pending_payment` to `cancelled`, sets `cancelled_at`, clears `checkout_url`, releases the hold. The Stripe Checkout Session is not expired upstream in this release ([KI-042](../07-memory/known-issues.md)); a later completion is recorded as `paid` on the cancelled reservation as described above.
- `reserved` with manual payment or `not_required`: `cancelled`, sets `cancelled_at`, releases the hold.
- `reserved` with Stripe `paid` or `refund_pending`: requests a refund of the deposit. Success sets `cancelled` / `refunded` with `cancelled_at` and `refunded_at`. Failure sets `payment_status = refund_pending` and keeps the reservation `reserved`, returning 502 `payment_refund_failed` so the customer can retry.
- `cancelled` or `expired` with Stripe `paid` or `refund_pending` (late payment): requests a refund and sets `refunded` / `refunded_at` on success; failure sets `refund_pending` and returns 502. Other cancelled or expired calls are harmless and idempotent.
- A `completed` sale cannot be cancelled: 409 `completed_sale`.
- Successful cancellation or refund notifies the customer.

Admin refund:

- Admin only. Refunds a `paid` or `refund_pending` Stripe reservation and cancels it on success (`cancelled` / `refunded`, sets `refunded_at`). This includes cancelled or expired reservations with a late payment. A `refunded` reservation is a no-op. A `completed` sale returns 409 `completed_sale`; other states return 409 `not_refundable`. Provider failure sets `refund_pending` and returns 502 `payment_refund_failed`.

Pickup confirmation:

- Retailer in the assigned store only. Either by pickup code (`POST /api/retailer/pickups/confirm`) or by reference plus pickup code (`POST /api/retailer/reservations/{reference}/confirm`). Codes are compared after trimming and upper-casing.
- By code: finds the reservation by `pickup_code` within the retailer's store; no match returns 404 `reservation_not_found`. By reference: a lot outside the store returns 404 `reservation_not_found`; a wrong code returns 403 `invalid_pickup_code`.
- Requires `reserved` plus `payment_status` in `paid` or `not_required`. `pending_payment` returns 409 `payment_pending`; `expired`, `cancelled`, and other states return 409; insufficient on-hand stock returns 409 `stock_mismatch`.
- On completion: decrements `on_hand_boxes` by `quantity_boxes`, updates `last_stock_checked_at`, sets `status = completed`, `completed_at`, `pickup_verified_at`, and `commission_amount = deposit_amount`. Repeating confirmation on a completed reservation is idempotent: no second stock decrement, no second commission. Successful completion notifies the customer.
- Retailer responses for reservations omit `pickup_code` and `qr_code_svg`.

## Retailer stock and catalogue rules (`verified`)

- Update on-hand boxes: rejected with 409 `held_stock_protected` if the new value is below held boxes. Valid range is 0 to 100,000. Updates `last_stock_checked_at`.
- Mark sold out: sets `on_hand_boxes` to held boxes, leaving available at 0 and protecting active holds. Updates `last_stock_checked_at`.
- Create lot: name and flooring type 2 to 120/80 characters after whitespace cleanup; `price_per_sqft > 0` and at most 100,000, rounded to cents; `sqft_per_box` 1 to 1000 (default 25); `on_hand_boxes` 0 to 100,000; `image_url` must be an http(s) URL or a site-relative path starting with a single `/`; `deal_tag` required; optional `description` and `sku`; `is_active` default true. SKU is unique per store (`sku_taken`). Slug is generated from the store and name.
- Update lot: partial updates; on hand cannot drop below held (`held_stock_protected`); setting `is_active=false` with active holds returns 409 `active_holds`; SKU conflicts return 409 `sku_taken`.
- Deactivate lot: soft delete via `is_active=false`; active holds return 409 `active_holds`.
- CSV import: UTF-8 text (BOM allowed), max 1 MB (413 `file_too_large`). Required headers: `name`, `flooring_type`, `price_per_sqft`, `sqft_per_box`, `on_hand_boxes`, `deal_tag`, `image_url`. Optional: `description`, `sku`, `slug`. Missing headers return 400 `invalid_csv`. Blank rows are skipped. Rows are upserted by `sku` within the store, otherwise by `slug` (a slug owned by another store is an error). Updating an existing lot honors held stock protection. Invalid rows are reported in `errors` with row number and skipped. Created lots are active.
- Stock, catalogue, and reservation writes use row locks so concurrent reservations cannot oversell. Retailer access is store-scoped: locations, inventory, lot changes, CSV imports, stock updates, sold-out, and confirmation must belong to the retailer's assigned location.
- Retailer catalogue and stock changes are not restricted by subscription or audit trails; there is no audit log yet.

## Store and admin management (`verified`)

- Stores: admins list all stores, create stores (store_name, city, address, phone, optional slug, description, hours, is_active), and patch profiles. Store slugs are unique (`slug_taken`); generated slugs use `store-name-city` with a numeric suffix when needed. Deactivating a store hides it from public store pages, meta, search, and new reservations while existing data stays.
- Accounts: admins list users and create retailer or admin accounts with an email, full name, optional phone, strong password, and role. A retailer requires `location_id` (`location_required`). Duplicate email returns 409 `email_taken`. Updates can change name, phone, role, location, active state, and optionally password. Admins cannot deactivate themselves (`self_deactivate`) or change their own admin role (`self_demote`), and cannot remove or demote the last active admin (`last_admin`). A password, role, or active-state change revokes the target user's refresh tokens.
- Ledger: admins list reservations newest first with optional exact filters `status`, `payment_status`, and `location_id`, and export the same filtered rows as CSV with columns reference, status, payment_status, commission_state, customer_name, customer_email, offer_id, offer_name, store_name, city, location_id, quantity_boxes, project_total, deposit_amount, balance_amount, commission_amount, created_at, completed_at, cancelled_at. String cells that begin with `=`, `+`, `-`, `@`, a tab, a carriage return, or a leading-whitespace formula marker are prefixed with `'` to neutralize spreadsheet formulas.
- Admin metrics: total reservations; active reservations (`reserved` or `pending_payment`); completed count; cancelled count (includes `cancelled` and `expired`); completed sales total; commission earned; pending commission. Values are summed and rounded half-up. Commission rate shown in admin overview is 0.05, currency CAD.
- Commission states: `earned` on completed (amount from `commission_amount`, falling back to deposit), `pending` on active holds (deposit), `void` on cancelled or expired (zero). Repeating a pickup confirmation never duplicates commission.

## Notifications (`verified`)

- Events: reservation created (manual provider only), deposit paid (Stripe webhook), reservation cancelled (customer cancel or admin refund success), pickup confirmed, and password reset.
- Delivery: SMTP with STARTTLS when `SMTP_HOST` is set, otherwise a structured JSON log entry with event, masked recipient (`first***@domain`), subject, and sensitive flag. STARTTLS verifies the relay certificate with `ssl.create_default_context()`, SMTP login is refused when STARTTLS is disabled, and production and staging require `SMTP_STARTTLS=true` when `SMTP_HOST` is set. The message body, pickup codes, tokens, and passwords are not logged in the fallback. Delivery failures are logged with the masked recipient and event. Delivery is synchronous with a 10-second timeout.
- Pickup codes are included only in messages to the owning customer. Reservation emails include reference, store, product, quantity, deposit, balance due in store, and, when applicable, the pickup code. Password reset emails include a link built from `FRONTEND_URL` and the reset expiry.
- Notifications are best-effort after the transaction commits; they do not roll back state.

## Demo reset (`verified`)

- Registered only when `SEED_DEMO_DATA=true`; production and staging reject demo seeding and have no reset endpoint.
- Admin-only access is enforced by the API router and verified by pytest (`403` for customer and retailer) and the earlier walkthrough.
- Deletes all reservations, restores seeded lot stock and `last_stock_checked_at` for seed slugs, and resets the reference sequence to `10245`. Stores, lots, and user accounts created later are not deleted.

## Access rules (`verified`)

Canonical security and role rules live in [00-governance/security-policy.md](../00-governance/security-policy.md) and [05-architecture/authentication-authorization.md](../05-architecture/authentication-authorization.md). Summary: customers own their reservations, retailers are scoped to one store and cannot see pickup codes, admins manage stores, accounts, ledger, refunds, and demo reset, and public catalog and store data stay readable without login.
