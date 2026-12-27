# Data model

SQLAlchemy 2 models in `backend/app/models.py`. Schema is created by `init_db()` on startup. There is no migration tool in the prototype. All entities below are `verified` on 2026-12-26.

## Entities

### StoreLocation (`store_locations`)

| Field | Type | Notes |
| --- | --- | --- |
| id | integer PK | |
| slug | string(80) unique | e.g. `westside-mississauga` |
| store_name | string(120) | Westside Floors, Oak & Grain, Studio Plank |
| city | string(80) | Mississauga or Brampton |
| address | string(200) | sample address |
| phone | string(40) | sample phone |

Relationships: one location has many lots. One location may have many retailer users.

### FlooringLot (`flooring_lots`)

| Field | Type | Notes |
| --- | --- | --- |
| id | integer PK | |
| slug | string(120) unique | location slug plus image key |
| location_id | FK `store_locations.id` | cascade delete, indexed |
| name | string(120) | product name, e.g. Natural Oak |
| flooring_type | string(80) | Engineered hardwood, Vinyl plank, Laminate |
| price_per_sqft | numeric(8,2) | check: non-negative |
| sqft_per_box | integer | default and seed 25, check: positive |
| on_hand_boxes | integer | check: non-negative |
| image_url | string(200) | `/images/flooring/<key>.webp` |
| deal_tag | string(40) | Clearance or Overstock |
| last_stock_checked_at | timestamptz | updated on stock changes |

Derived: `held_boxes` equals sum of `quantity_boxes` for `reserved` reservations on the lot. `available_boxes = max(0, on_hand_boxes - held_boxes)`.

### Reservation (`reservations`)

| Field | Type | Notes |
| --- | --- | --- |
| id | integer PK | |
| reference | string(20) unique | `FF-<sequence>` |
| lot_id | FK `flooring_lots.id` | on delete restrict, indexed |
| customer_user_id | FK `users.id` nullable | on delete set null, indexed |
| status | string(20) | check in `reserved`, `completed`, `cancelled` |
| customer_name | string(120) | snapshot from the reserving user |
| area_sqft | numeric(10,2) | requested area |
| waste_percent | numeric(5,2) | requested waste |
| sqft_with_waste | numeric(10,2) | computed |
| quantity_boxes | integer | check: positive |
| project_total | numeric(10,2) | whole-box total |
| deposit_amount | numeric(10,2) | 5 percent, rounded half-up |
| balance_amount | numeric(10,2) | total minus deposit |
| commission_amount | numeric(10,2) nullable | set once on completion |
| created_at, completed_at, cancelled_at | timestamptz | lifecycle timestamps |

Index: `(lot_id, status)`. The reference is unique.

### DemoSequence (`demo_sequences`)

| Field | Type | Notes |
| --- | --- | --- |
| name | string(60) PK | `reservation_reference` |
| next_value | integer | starts at 10245, incremented per reservation, reset by demo reset |

### User (`users`)

| Field | Type | Notes |
| --- | --- | --- |
| id | integer PK | |
| email | string(254) unique | stored lowercase for comparison |
| full_name | string(120) | display name |
| hashed_password | string(255) | Argon2 hash, never plaintext |
| role | string(20) | check in `customer`, `retailer`, `admin` |
| location_id | FK `store_locations.id` nullable | on delete set null, set for retailer accounts |
| is_active | boolean | inactive users cannot sign in |
| created_at | timestamptz | |

Relationship: optional store location for retailers. Password hashes and token values are never documented or logged; only the public demo-only seed password appears in `README.md`.

## Relationships

```text
StoreLocation 1---* FlooringLot 1---* Reservation
StoreLocation 1---* User (retailer only)
User 1---* Reservation (customer_user_id, nullable)
DemoSequence (standalone counter)
```

## Reservation state machine

```text
reserved --cancel (owner)--> cancelled
reserved --confirm sale (owning retailer)--> completed
cancelled --confirm--> rejected 409
completed --cancel--> rejected 409
completed --confirm again--> no-op, returns completed sale
```

State transitions and stock effects are owned by [business-rules.md](../04-project-context/business-rules.md).

## Constraints and concurrency

- Check constraints: non-negative on-hand and price, positive box coverage, positive reservation quantity, valid status, valid role.
- Row locks (`SELECT ... FOR UPDATE`) on lot, reservation, and sequence during reservation create, stock edits, sold-out, confirmation, and reset-sensitive flows.
- Reservation create rolls back and leaves the sequence untouched when stock is insufficient.
- Seed data lives in `backend/app/seed_data.py`. Values are summarized in [demo-data.md](../04-project-context/demo-data.md).
- Tests use a separate database via `TEST_DATABASE_URL`, reset demo state between tests, and delete non-demo users before and after each test so the suite is re-runnable on the same database.

## Known schema limits

- No migration framework. Schema changes rely on fresh databases or manual steps. Production migrations are planned.
- The in-memory rate limiter is per API process, not shared across workers.
- `Reservation.customer_user_id` is nullable for legacy rows and set to null if a user is deleted. New authenticated reservations set it.
