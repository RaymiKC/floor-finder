# Business rules

Single source of truth for FloorFinder domain rules. `backend/app/services.py` implements these; tests in `backend/tests/` verify them. Change this file and the code together.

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

## Search and offers (`verified`)

- Search filters by city, flooring type, minimum availability, and sorts by `price` or `availability`.
- A lot appears in results only if `available_boxes >= required_boxes` for the whole project from one store.
- `available_boxes = on_hand_boxes - held_boxes`, floored at 0. `held_boxes` is the sum of `quantity_boxes` for reservations with status `reserved`.
- Offer detail returns the same quote math with `lowest_total` and `can_reserve` flags.
- Quote/offer lookups never reserve stock.

## Reservation lifecycle (`verified`)

States: `reserved`, `completed`, `cancelled`. Status values are constrained in the database.

Create reservation:

- Runs in a transaction with row-level locks on the lot and reference sequence.
- Rejects with 409 `insufficient_stock` when `required_boxes > available_boxes`. No sequence value is consumed on failure.
- Assigns `FF-<next_value>` and increments the sequence, starting at `FF-10245`.
- Stores customer name, area, waste, sqft with waste, quantity, total, deposit, balance. `commission_amount` starts as null.
- Pickup pass includes QR payload `https://floorfinder.ca/scan/{reference}` and an SVG QR data URI generated with segno.
- With auth: a customer reserves only for itself; `customer_user_id` records the owner.

Cancel reservation:

- Only the owning customer (with auth, the acting customer) may cancel. Other callers receive 404 to avoid leaking references.
- `reserved` to `cancelled`, sets `cancelled_at`, releases the hold. Repeating cancel is harmless and idempotent.
- A `completed` sale cannot be cancelled: 409 `completed_sale`.
- Cancelled reservations cannot be confirmed.

Confirm sale (retailer):

- Retailer must own the lot's store location (with auth).
- `reserved` to `completed`: decrements `on_hand_boxes` by `quantity_boxes`, sets `completed_at`, records `commission_amount = deposit_amount`, releases the hold.
- Repeating confirmation is idempotent: no second stock decrement and no second commission.
- Completing a cancelled reservation is rejected.

## Retailer stock rules (`verified`)

- Update on-hand boxes: rejected with 409 `held_stock_protected` if the new value is below held boxes. Valid range is 0 to 100,000. Updates `last_stock_checked_at`.
- Mark sold out: sets `on_hand_boxes` to held boxes, leaving available at 0 and protecting active holds. Updates `last_stock_checked_at`.
- Stock and reservation writes use row locks so concurrent reservations cannot oversell.
- Retailer access is store-scoped under auth: locations, inventory, lot updates, and confirmations must belong to the retailer's assigned location.

## Admin and commission (`verified`)

- Commission is earned only when a sale completes: `commission_state = earned`, amount equals the reservation's deposit recorded at completion.
- Reserved reservations show `commission_state = pending` with the deposit as pending commission.
- Cancelled reservations show `commission_state = void` with zero commission.
- Metrics: total reservations, active (reserved), completed, cancelled, completed sales total, commission earned, pending commission. Values are summed and rounded half-up.
- Commission rate shown in admin overview is 0.05, currency CAD.
- Repeating a sale confirmation never duplicates commission.

## Demo reset (`verified`)

- Restores seeded stock for all lots, clears all reservations, resets the reference sequence to `10245`.
- Admin-only access is enforced by the API router and verified by pytest (`403` for customer and retailer), the Playwright walkthrough (admin reset signs out and restores stock), and the live MCP smoke.
- The route is registered only when `SEED_DEMO_DATA=true`; production and staging reject demo seeding and have no reset endpoint.

## Access rules (`verified`)

Canonical security and role rules live in [00-governance/security-policy.md](../00-governance/security-policy.md) and [05-architecture/authentication-authorization.md](../05-architecture/authentication-authorization.md). Summary: customers own their reservations, retailers are scoped to one store, admins see all and reset demo data, public catalog stays readable without login.
