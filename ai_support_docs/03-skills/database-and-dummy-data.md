# Skill: database and dummy data

## When to load

- Changing SQLAlchemy models, constraints, migrations, seed data, or reset behavior.
- Provisioning or validating the dummy PostgreSQL on `localhost:5434`.
- Handling database connection settings or test database isolation.
- Investigating stock, hold, payment, or reservation concurrency.

## Status

- `verified` 2026-12-26: PostgreSQL 17 in Docker Compose (local and production) and PostgreSQL 17.7 local dummy instance on `localhost:5434` with `floorfinder_dummy` (reset, migrated with the Alembic baseline, and reseeded with 6 locations, 12 lots, 3 users, 0 reservations) and `floorfinder_dummy_test`. Credentials are supplied only by environment variables and a gitignored `backend/.env`, never stored in docs, reports, or artifacts.
- SQLAlchemy 2 models: `store_locations`, `flooring_lots`, `users`, `reservations`, `refresh_tokens`, `password_reset_tokens`, and `demo_sequences`. Full fields, constraints, and indexes are owned by [data-model.md](../05-architecture/data-model.md).
- Migrations: Alembic baseline `0001_initial_schema` in `backend/alembic/versions/`. The production backend image runs `alembic upgrade head` before uvicorn. Local `init_db()` creates the same metadata for development and test startup. `test_migrations.py` verifies fresh upgrade column/index/constraint parity and downgrade to base.
- Seeding runs when `SEED_DEMO_DATA=true`; production and staging reject demo seeding. Pytest uses `TEST_DATABASE_URL`, applies migrations in CI, and cleans non-demo users and test rows after each test. Backend suite: 106 passed against PostgreSQL 17.
- SQLite is not supported; `setup_database.py` rejects non-PostgreSQL URLs. Migrations are forward-only in production; the baseline downgrade exists and is tested.

## Rules

- Credentials never appear in docs, scripts, committed compose files for the dummy environment, or logs. Use environment variables only.
- Final variable names: `DATABASE_URL`, `TEST_DATABASE_URL`, `TARGET_DATABASE_URL`, `ADMIN_DATABASE_URL`. No separate `DUMMY_DATABASE_URL` name was added. Example files carry placeholders, not live values.
- Dummy database is for local demo and agent testing only. Do not load real customer, order, or store data.
- Schema changes: update `backend/app/models.py`, add or amend a migration under `backend/alembic/versions/`, update `test_migrations.py` expectations if needed, and update [data-model.md](../05-architecture/data-model.md). Do not rely on `create_all` alone for production.
- Keep seed deterministic in shape: 6 locations, 12 lots, starting reference `FF-10245`, Natural Oak at Westside Mississauga with 30 boxes at $4.00. Canonical values live in [demo-data.md](../04-project-context/demo-data.md).
- Seeds must be idempotent: `seed_if_needed` creates locations/lots only when no locations exist and demo users only when no users exist; the sequence is created when missing.
- Demo reset: deletes all reservations, restores seeded lot stock and `last_stock_checked_at` for seed slugs, and resets the reference sequence to `10245`. It does not delete stores, lots, or users created later.
- Preserve invariants in code and schema: non-negative on-hand and price, valid reservation statuses (`pending_payment`, `reserved`, `completed`, `cancelled`, `expired`), valid payment statuses, valid provider (`manual`, `stripe`), positive quantity, active holds = `reserved` plus unexpired `pending_payment`, available = on-hand minus held, holds protected from stock edits, deactivation, and sold-out.
- Payment and pickup fields: `payment_status`, `payment_provider`, `payment_reference`, `checkout_url`, unique `pickup_code`, `expires_at`, `paid_at`, `refunded_at`, `pickup_verified_at`, and `commission_amount` set once on completion. Expiry is lazy on request paths; there is no scheduler.
- Concurrency: keep row-level locking on lot, reservation, refresh token, password reset token, and sequence updates so two reservations cannot oversell and payment transitions serialize.
- Tests never point at the dummy or development database. They read `TEST_DATABASE_URL` and isolate state per test. CI runs `alembic upgrade head` against the PostgreSQL 17 service before pytest.
- Bootstrap admin: `python -m scripts.bootstrap_admin` reads `BOOTSTRAP_ADMIN_*`, validates the strong password, is idempotent, and never prints the password.

## Checklist

- [x] Dummy database reachable on `localhost:5434` only for local use; connectivity verified without printing credentials.
- [x] `DATABASE_URL` and `TEST_DATABASE_URL` are set through environment, not committed files.
- [x] Seed produces the expected 6 locations, 12 lots, 3 users, and starting reference.
- [x] Reset restores seeded stock, clears reservations, and resets the sequence.
- [x] Alembic baseline applies to a fresh database, matches models, and downgrades in the migration test.
- [x] Stock edit below held boxes rejected; sold-out preserves holds; deactivation blocked by active holds.
- [x] Reservation creation, sale confirmation, and pickup confirmation remain idempotent where required.
- [x] Backend tests pass against `TEST_DATABASE_URL` only (106 passed; rerunnable).
- [x] No credentials in reports; name variables only.

## Key files

- Models and seed: `backend/app/models.py`, `backend/app/seed_data.py`, `backend/app/services.py`, `backend/app/database.py`, `backend/app/config.py`.
- Migrations: `backend/alembic.ini`, `backend/alembic/env.py`, `backend/alembic/versions/0001_initial_schema.py`.
- Scripts: `backend/scripts/setup_database.py`, `backend/scripts/bootstrap_admin.py`.
- Environment: `.env.example`, `.env.production.example`, `docker-compose.yml`, `docker-compose.prod.yml` (names only; never copy values into docs).
- Facts and decisions: [data-model.md](../05-architecture/data-model.md), [demo-data.md](../04-project-context/demo-data.md), [ADR-0005](../05-architecture/decisions/ADR-0005-dummy-database-environment.md), [ADR-0006](../05-architecture/decisions/ADR-0006-production-hardening.md).
- Tests: `backend/tests/conftest.py`, `backend/tests/test_migrations.py`, `backend/tests/test_*.py`.
