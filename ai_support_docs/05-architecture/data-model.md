# Data model

SQLAlchemy 2 models in `backend/app/models.py`. Schema is owned by Alembic migrations `backend/alembic/versions/0001_initial_schema.py` (baseline) and `0002_platform_settings.py`. Production and staging start the API with `alembic upgrade head`; the local `init_db()` helper creates the same metadata for development and test startup. All entities below are `verified` by 112 tests including `test_migrations.py`, which applies both migrations to a fresh database, checks column, index, and unique-constraint parity with the models, inserts rows, and downgrades to base.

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
| description | string(500) nullable | public store description |
| hours | string(200) nullable | public store hours text |
| is_active | boolean | default true; inactive stores are hidden from public pages and search |
| updated_at | timestamptz | default now |

Relationships: one location has many lots. One location may have many retailer users.

### FlooringLot (`flooring_lots`)

| Field | Type | Notes |
| --- | --- | --- |
| id | integer PK | |
| slug | string(120) unique | location slug plus product key |
| location_id | FK `store_locations.id` | cascade delete, indexed |
| name | string(120) | product name, e.g. Natural Oak |
| flooring_type | string(80) | Engineered hardwood, Vinyl plank, Laminate |
| price_per_sqft | numeric(8,2) | check: non-negative |
| sqft_per_box | integer | default 25, check: positive |
| on_hand_boxes | integer | check: non-negative |
| image_url | string(200) | site-relative path or http(s) URL |
| deal_tag | string(40) | Clearance or Overstock |
| description | string(500) nullable | lot description |
| sku | string(60) nullable | unique per store via `uq_flooring_lots_location_sku` |
| is_active | boolean | default true; inactive lots are hidden from search, quotes, and public store pages |
| last_stock_checked_at | timestamptz | updated on stock, lot create, and pickup changes |
| updated_at | timestamptz | default now |

Derived: `held_boxes` is the sum of `quantity_boxes` for active holds on the lot: `reserved` reservations plus `pending_payment` reservations whose `expires_at` is null or in the future. `available_boxes = max(0, on_hand_boxes - held_boxes)`.

### Reservation (`reservations`)

| Field | Type | Notes |
| --- | --- | --- |
| id | integer PK | |
| reference | string(20) unique | `FF-<sequence>` |
| lot_id | FK `flooring_lots.id` | on delete restrict, indexed |
| customer_user_id | FK `users.id` nullable | on delete set null, indexed |
| status | string(20) | check in `pending_payment`, `reserved`, `completed`, `cancelled`, `expired` |
| payment_status | string(20) | check in `unpaid`, `paid`, `refund_pending`, `refunded`, `not_required`, `failed` |
| payment_provider | string(20) | check in `manual`, `stripe` |
| payment_reference | string(255) nullable | Stripe Checkout Session id, later PaymentIntent id |
| checkout_url | string(500) nullable | Stripe Checkout URL while payment is pending |
| pickup_code | string(16) unique nullable | 8-character code from an unambiguous uppercase alphabet |
| expires_at | timestamptz nullable | unpaid hold expiry for Stripe reservations |
| paid_at, refunded_at, pickup_verified_at | timestamptz nullable | payment and pickup lifecycle timestamps |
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

Indexes: `(lot_id, status)`, `(status, expires_at)`, plus FK indexes. `reference` and `pickup_code` are unique.

### User (`users`)

| Field | Type | Notes |
| --- | --- | --- |
| id | integer PK | |
| email | string(254) unique | stored lowercase for comparison |
| full_name | string(120) | display name |
| phone | string(40) nullable | optional profile phone |
| hashed_password | string(255) | Argon2 hash, never plaintext |
| role | string(20) | check in `customer`, `retailer`, `admin` |
| location_id | FK `store_locations.id` nullable | on delete set null, set for retailer accounts |
| is_active | boolean | inactive users cannot sign in and their refresh tokens are rejected |
| is_platform_admin | boolean | default false, server default false; required with `role=admin` for `/api/admin/platform-settings`; active existing admins set true by migration `0002_platform_settings` (inactive admins are not promoted); bootstrap admin and demo admin seed set true; platform-admin accounts are protected from regular-admin edits (`403 platform_admin_protected`) |
| created_at | timestamptz | |
| updated_at | timestamptz | default now |

### RefreshToken (`refresh_tokens`)

| Field | Type | Notes |
| --- | --- | --- |
| id | integer PK | |
| user_id | FK `users.id` | cascade delete, indexed |
| token_hash | string(64) unique | SHA-256 hash of the raw cookie value |
| family_id | string(36) | groups rotated tokens; reuse of a revoked token revokes the family |
| expires_at | timestamptz | default lifetime 14 days |
| revoked_at | timestamptz nullable | set on rotation, logout, reuse detection, password reset, or admin account change |
| created_at | timestamptz | |

Index: `(user_id, family_id)`.

### PasswordResetToken (`password_reset_tokens`)

| Field | Type | Notes |
| --- | --- | --- |
| id | integer PK | |
| user_id | FK `users.id` | cascade delete, indexed |
| token_hash | string(64) unique | SHA-256 hash of the emailed or logged token |
| expires_at | timestamptz | default 60 minutes |
| used_at | timestamptz nullable | set when used or superseded by a newer request |
| created_at | timestamptz | |

### PlatformSetting (`platform_settings`) and PlatformSettingAudit (`platform_setting_audit`)

- `platform_settings`: `key` string(64) PK; `value` text nullable (Fernet ciphertext for secret keys); `is_secret` boolean (true for `stripe_secret_key`, `stripe_webhook_secret`, `smtp_password`); `updated_by_id` FK `users.id` nullable on delete set null; `updated_at` timestamptz default now. Rows override matching environment settings when loaded into process-wide effective settings. If any row fails to decrypt or parse, all stored overrides are ignored and effective values fall back to the environment set until ignored keys are repaired or cleared (`409 platform_settings_degraded` on PATCH). Setting a non-secret field back to its environment default deletes the row (clear-on-env).
- `platform_setting_audit`: `id` integer PK; `key` string(64); `action` string(20) (`updated` or `cleared`); `changed_by_id` FK `users.id` nullable on delete set null; `changed_by_email` string(254) nullable; `changed_at` timestamptz default now with index `ix_platform_setting_audit_changed_at`. Append-only; stores no setting values.

### DemoSequence (`demo_sequences`)

| Field | Type | Notes |
| --- | --- | --- |
| name | string(60) PK | `reservation_reference` |
| next_value | integer | starts at 10245, incremented per reservation, reset by demo reset |

## Relationships

```text
StoreLocation 1---* FlooringLot 1---* Reservation
StoreLocation 1---* User (retailer only)
User 1---* Reservation (customer_user_id, nullable)
User 1---* RefreshToken
User 1---* PasswordResetToken
User 1---* PlatformSetting (updated_by_id, nullable)
User 1---* PlatformSettingAudit (changed_by_id, nullable)
DemoSequence (standalone counter)
```

Password hashes, token hashes, pickup codes, and token values are never documented or logged. Only the public demo-only seed password appears in `README.md`.

## Reservation and payment state machine

```text
Stripe create:  pending_payment / unpaid --webhook completed (paid, exact cents, cad)--> reserved / paid
                                        --webhook expired (current session)-----------> expired / unpaid
                                        --hold expires--------------------------------> expired / unpaid
                                        --owner cancel--------------------------------> cancelled / unpaid
Manual create:  reserved / not_required
Active hold:    reserved, or pending_payment with expires_at in the future or null

expired / unpaid --webhook completed--> reserved / paid if stock available, else expired / paid (refundable)
cancelled / unpaid --webhook completed--> cancelled / paid (no hold, refundable)
reserved / paid (Stripe) --owner pay retry--> previous Checkout Session expired, new pending_payment / unpaid
reserved / paid or not_required --pickup confirm--> completed (commission recorded once)
reserved / paid (Stripe) --owner cancel or admin refund--> refunding
    success --> cancelled / refunded
    failure --> stays reserved / refund_pending (502 payment_refund_failed)
cancelled or expired / paid or refund_pending --owner cancel retry or admin refund--> refunded
completed --cancel or admin refund--> rejected 409
completed --pickup confirm again--> no-op, returns completed sale
cancelled or expired --pickup confirm--> rejected 409
```

Expiry is lazy: `expire_stale_reservations` moves `pending_payment` rows with `payment_status` in `unpaid`, `failed`, a non-null `expires_at`, and `expires_at <= now` to `expired`. It runs on reservation, store, inventory, and admin read/write paths; there is no background scheduler yet. Stripe Checkout `expires_at` is set to the hold window plus a 60-second buffer. `payment_status=failed` is modeled but not currently set by the service layer ([KI-036](../07-memory/known-issues.md)). State transitions and stock effects are owned by [business-rules.md](../04-project-context/business-rules.md).

## Constraints and concurrency

- Check constraints: non-negative on-hand and price, positive box coverage, positive reservation quantity, valid reservation status, valid payment status, valid payment provider, valid user role.
- Unique constraints: reservation reference, pickup code, store slug, lot slug, `(location_id, sku)`, user email, refresh token hash, password reset token hash. `platform_settings.key` is the primary key so each runtime override is one row.
- Platform settings: runtime overrides are row-locked through the shared write transaction on save; secret rows store Fernet ciphertext derived from `JWT_SECRET_KEY`, never plaintext. Audit rows are append-only with an index on `changed_at`. Demo reset does not delete `platform_settings` or `platform_setting_audit` rows.
- Row locks (`SELECT ... FOR UPDATE`) on lot, reservation, refresh token, password reset token, and sequence during reservation create, pay, webhook handling, stock edits, sold-out, cancel/refund, pickup confirmation, catalogue updates, and reset-sensitive flows.
- Reservation create and checkout failure roll back inside the shared write transaction; no sequence value is consumed and no reservation row remains when stock is insufficient or the payment provider errors.
- Seed data lives in `backend/app/seed_data.py`. Values are summarized in [demo-data.md](../04-project-context/demo-data.md). `seed_if_needed` creates locations and lots only when the database has no locations and creates demo users only when there are no users; the sequence is created if missing. The seeded demo admin gets `is_platform_admin=true`; other seeded roles get false.
- Tests use a separate database via `TEST_DATABASE_URL`, reset demo state between tests, and delete non-demo users and test rows before and after each test so the suite is re-runnable on the same database. CI applies `alembic upgrade head` to the PostgreSQL 17 service before running pytest.

## Migrations

- Baseline revision `0001_initial_schema` creates `demo_sequences`, `store_locations`, `flooring_lots`, `users`, `password_reset_tokens`, `refresh_tokens`, and `reservations` with constraints and indexes. `backend/alembic/env.py` resolves `DATABASE_URL` from the environment, falling back to settings.
- Revision `0002_platform_settings` (revises `0001_initial_schema`) adds `users.is_platform_admin` (boolean not null default false), sets active `role='admin'` rows (`is_active=true`) to true, creates `platform_settings` and `platform_setting_audit` with their foreign keys and `changed_at` index, and drops them in downgrade.
- The backend Docker image runs `alembic upgrade head` before uvicorn, applying both revisions. `backend/alembic/env.py` uses `compare_type=True`.
- `test_migrations.py` is the migration check and verifies both revisions, parity, and downgrade. Migrations are forward-only in production per [docs/DEPLOYMENT.md](../../docs/DEPLOYMENT.md); downgrades exist and are tested.
- `backend/scripts/setup_database.py` creates the database when missing, calls `init_db()`, seeds, and prints counts only. `backend/scripts/bootstrap_admin.py` creates or promotes an active admin with `is_platform_admin=true` from `BOOTSTRAP_ADMIN_*` and is idempotent.

## Known schema limits

- SQLite is not supported; setup rejects non-PostgreSQL URLs and the schema relies on PostgreSQL types, constraints, and row locks.
- `Reservation.customer_user_id` is nullable for legacy rows and set to null if a user is deleted. New authenticated reservations set it ([KI-009](../07-memory/known-issues.md)).
- `platform_setting_audit` covers platform settings changes only (key, action, actor, time; no values). There is no general admin/retailer audit-log table and no object-storage metadata table; store and lot images are URLs. Rotating `JWT_SECRET_KEY` makes stored encrypted secret overrides unreadable; they are ignored as a whole set (environment fallback) until re-entered or cleared ([KI-044](../07-memory/known-issues.md)).
