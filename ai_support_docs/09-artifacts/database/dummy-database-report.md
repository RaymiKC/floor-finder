# Dummy database report

Date: 2026-12-27  
Scope: local PostgreSQL dummy database for the production-ready FloorFinder app (final W-10 platform settings evidence)

## Result

**Status:** verified. The database was migrated through `0002_platform_settings`, reseeded, exercised by the backend tests and Playwright walkthrough, and left in a clean reset state with zero platform settings overrides and zero platform setting audit rows.

| Item | Value |
| --- | --- |
| Engine | PostgreSQL 17.7, local server on port 5434 |
| Demo database | `floorfinder_dummy` |
| Test database | `floorfinder_dummy_test` |
| Setup script | `backend/scripts/setup_database.py` |
| Credentials | supplied at runtime through environment variables and a gitignored `backend/.env`; not recorded here or in the repository |
| App connection | `DATABASE_URL` in `backend/.env` (local only) |
| Tests connection | `TEST_DATABASE_URL` (overrides `DATABASE_URL` in `tests/conftest.py`) |

## Seeded contents (verified)

| Table | Rows | Notes |
| --- | --- | --- |
| `store_locations` | 6 | Three stores in Mississauga and Brampton |
| `flooring_lots` | 12 | Two cities x six products; Natural Oak at Westside Mississauga has 30 boxes at $4.00/sq. ft. |
| `users` | 3 | One customer, one retailer assigned to Westside Mississauga, one admin with `is_platform_admin=true`; passwords stored as Argon2 hashes |
| `reservations` | 0 | Created by the customer flow; reset clears them |
| `demo_sequences` | 1 | `reservation_reference` starts at `10245` |
| `platform_settings` | 0 | Runtime overrides table; clean reset removes restored default rows |
| `platform_setting_audit` | 0 | Append-only platform setting audit table; clean reset leaves no rows |

Verified count query result: `6 | 12 | 3 | 0` (locations, lots, users, reservations), plus 0 `platform_settings` rows and 0 `platform_setting_audit` rows. Demo admin `is_platform_admin=true`.

Demo account identities (emails only):

- `shopper@floorfinder.demo` (customer)
- `retailer@floorfinder.demo` (retailer, Westside Floors - Mississauga)
- `admin@floorfinder.demo` (admin, platform admin)

Passwords are seeded from the demo-only setting documented in README and can be overridden with `DEMO_USER_PASSWORD` before first seed. No plaintext password is stored in PostgreSQL.

## Schema (Alembic migrations through `0002_platform_settings`)

- `store_locations`: address, city, phone, unique slug, description, hours, active flag.
- `flooring_lots`: belongs to a location; name, type, price, box coverage, on-hand boxes, image URL, deal tag, description, SKU (unique per location), active flag, last stock check.
- `users`: unique email, full name, phone, Argon2 hash, role check (`customer`, `retailer`, `admin`), optional location foreign key for retailers, active flag, `is_platform_admin` boolean default false. Migration `0002_platform_settings` promotes **active** existing admin rows only (inactive admins are not promoted); bootstrap admin and demo admin seed set the flag; regular admins default false.
- `reservations`: unique reference, lot, customer user, customer name, status (`pending_payment`, `reserved`, `completed`, `cancelled`, `expired`), payment status/provider/reference/checkout URL, pickup code, project area, waste, boxes, totals, deposit, balance, commission, expiry/paid/refunded/pickup/created/completed/cancelled timestamps.
- `refresh_tokens`: hashed rotating refresh tokens with family id, expiry, revocation and creation timestamps.
- `password_reset_tokens`: hashed one-time reset tokens with expiry and used timestamp.
- `demo_sequences`: simple key/value sequence table used to generate `FF-10245` onward.
- `platform_settings`: key PK, value (Fernet ciphertext for secret keys), `is_secret`, `updated_by_id`, `updated_at`.
- `platform_setting_audit`: id PK, key, action (`updated`/`cleared`), `changed_by_id`, `changed_by_email`, `changed_at` with index and no setting values.

Production uses Alembic (`alembic upgrade head`, run by the backend container entrypoint). Development and test call `init_db()` on startup for convenience; CI runs `alembic upgrade head` against PostgreSQL 17 before pytest. The fresh local database was migrated through `0002_platform_settings` and then seeded. `test_migrations.py` verifies fresh upgrade parity and downgrade for both revisions.

## How it was created

The setup script takes the target database URL and an admin URL from environment variables or arguments, creates the database if missing through a PostgreSQL admin connection, creates tables, seeds sample data, and prints only counts.

```powershell
# Example placeholders only. Use real local credentials in the shell or env, never commit them.
$env:ADMIN_DATABASE_URL = 'postgresql+psycopg://YOUR_ADMIN_USER:YOUR_PASSWORD@localhost:5434/postgres'
$env:DATABASE_URL = 'postgresql+psycopg://YOUR_DB_USER:YOUR_PASSWORD@localhost:5434/floorfinder_dummy'
cd backend
.\.venv\Scripts\python.exe -m scripts.setup_database
```

The script quotes the database identifier with `psycopg.sql.Identifier`, reads credentials only from environment/arguments, and never prints connection URLs or passwords.

## Verification evidence

- Setup script output: migrated fresh `floorfinder_dummy` through `alembic upgrade head` (`0002_platform_settings`), then seeded 6 locations, 12 lots, 3 users, and 0 reservations; demo admin is a platform administrator.
- Backend pytest suite: 112 tests passed against `floorfinder_dummy_test` (including platform settings, corrupt-row fallback/degraded state, and `conflicting_update`); fixtures clean non-demo users and restore seed state between tests.
- Playwright production walkthrough: 290/290 checks passed with 0 unexpected console/page errors and 45 screenshots (generated 2026-12-27T02:21:47.344Z, Chrome 159, 143.2 s), covering customer, retailer, admin, platform settings/RBAC/degraded-safe UI, payment/pickup, CSV import, mobile 390/360, and cleanup.
- MCP live smoke: 19/19 checks passed through the real API and ended with demo reset restoring Natural Oak to 30 available.
- After final verification, `floorfinder_dummy` was reset clean through `0002_platform_settings`: 6 locations, 12 lots, 3 demo users, 0 reservations, 0 `platform_settings` rows, 0 `platform_setting_audit` rows, demo admin `is_platform_admin=true`.

## Reset behavior

`POST /api/demo/reset` is admin-only and only registered when demo seeding is enabled. It:

1. Deletes all reservations.
2. Restores each seed lot's on-hand count and last stock check from seed data.
3. Resets the reservation reference sequence so the next reservation is `FF-10245`.
4. Keeps user accounts (and non-seed lots) intact. Platform setting overrides and platform setting audit rows are also not cleared by demo reset.

After reset, seeded lots return to their starting stock and reservations are cleared. Self-registered users and inactive non-seed lots remain until manually removed. Setting a non-secret platform field back to its environment value clears the stored override (clear-on-env); for final W-10 verification the local dummy database was also reset clean (0 platform setting rows and 0 platform audit rows).

## Security notes and limitations

- Local setup uses the supplied local `postgres` superuser only for convenience. Use a least-privilege application role in any shared or production environment.
- The local `.env` file is gitignored. `.env.example` contains placeholders only.
- Demo credentials and the development JWT secret must be replaced before any public deployment.
- No credentials, tokens, or connection strings are stored in this report, agent memory, tests, or artifacts.
