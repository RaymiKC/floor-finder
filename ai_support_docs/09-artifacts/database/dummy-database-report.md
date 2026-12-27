# Dummy database report

Date: 2026-12-26  
Scope: local PostgreSQL dummy database for the authenticated FloorFinder prototype

## Result

**Status:** verified. The database was created, seeded, connected to the API, exercised by the backend tests and Playwright walkthrough, and left in a clean seeded state.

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
| `users` | 3 | One customer, one retailer assigned to Westside Mississauga, one admin; passwords stored as Argon2 hashes |
| `reservations` | 0 | Created by the customer flow; reset clears them |
| `demo_sequences` | 1 | `reservation_reference` starts at `10245` |

Verified count query result: `6 | 12 | 3 | 0` (locations, lots, users, reservations).

Demo account identities (emails only):

- `shopper@floorfinder.demo` (customer)
- `retailer@floorfinder.demo` (retailer, Westside Floors - Mississauga)
- `admin@floorfinder.demo` (admin)

Passwords are seeded from the demo-only setting documented in README and can be overridden with `DEMO_USER_PASSWORD` before first seed. No plaintext password is stored in PostgreSQL.

## Schema created by `init_db()`

- `store_locations`: address, city, phone, unique slug.
- `flooring_lots`: belongs to a location; name, type, price, box coverage, on-hand boxes, image URL, deal tag, last stock check.
- `users`: unique email, full name, Argon2 hash, role check (`customer`, `retailer`, `admin`), optional location foreign key for retailers, active flag.
- `reservations`: unique reference, lot, customer user, status check (`reserved`, `completed`, `cancelled`), project area, waste, boxes, totals, commission, timestamps.
- `demo_sequences`: simple key/value sequence table used to generate `FF-10245` onward.

Schema creation uses SQLAlchemy metadata on startup. Alembic migrations are not part of this prototype.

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

- Setup script output: created and seeded `floorfinder_dummy` and `floorfinder_dummy_test`; 6 locations, 12 lots, 3 users, 0 reservations.
- Backend pytest suite: 44 tests passed against `floorfinder_dummy_test` and the suite is re-runnable on the same database because fixtures clean non-demo users (see `backend/tests/`).
- Playwright walkthrough: 64/64 checks passed; it created reservations, completed the sample sale, verified reset restored stock and cleared referrals, and registered a temporary customer. Temporary walkthrough customers were removed from `floorfinder_dummy` after the run; the final demo database has 3 users and 0 reservations.
- MCP live smoke: 19/19 checks passed through the real API and ended with reset restoring Natural Oak to 30 available.

## Reset behavior

`POST /api/demo/reset` is admin-only. It:

1. Deletes all reservations.
2. Restores each lot's on-hand count and last stock check from seed data.
3. Resets the reservation reference sequence to `10245`.
4. Keeps user accounts and their password hashes intact.

After reset, the demo database returns to `6` locations, `12` lots, `3` seeded users, and `0` reservations (any self-registered users remain until manually removed).

## Security notes and limitations

- Local setup uses the supplied local `postgres` superuser only for convenience. Use a least-privilege application role in any shared or production environment.
- The local `.env` file is gitignored. `.env.example` contains placeholders only.
- Demo credentials and the development JWT secret must be replaced before any public deployment.
- No credentials, tokens, or connection strings are stored in this report, agent memory, tests, or artifacts.
