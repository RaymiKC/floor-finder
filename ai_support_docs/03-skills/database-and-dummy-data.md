# Skill: database and dummy data

## When to load

- Changing SQLAlchemy models, constraints, seed data, or reset behavior.
- Provisioning or validating the dummy PostgreSQL on `localhost:5434`.
- Handling database connection settings or test database isolation.
- Investigating stock, hold, or reservation concurrency.

## Status

- `verified` 2026-12-26: PostgreSQL 17 alpine in Docker Compose with the API and web services; PostgreSQL 17.7 local dummy instance on `localhost:5434` with `floorfinder_dummy` (6 locations, 12 lots, 3 users, 0 reservations) and `floorfinder_dummy_test`. SQLAlchemy 2 models: `store_locations`, `flooring_lots`, `users`, `reservations`, `demo_sequences`. Schema creation runs on startup; seeding runs when `SEED_DEMO_DATA=true`. Pytest uses `TEST_DATABASE_URL` and cleans non-demo users after each test. No migration tool in the prototype.
- Credentials are supplied only by environment variables and a gitignored `backend/.env`, and are never stored in docs, reports, or artifacts.

## Rules

- Credentials never appear in docs, scripts, tests, committed compose files for the dummy environment, or logs. Use environment variables only.
- Final variable names: `DATABASE_URL`, `TEST_DATABASE_URL`, `TARGET_DATABASE_URL`, `ADMIN_DATABASE_URL`. No separate `DUMMY_DATABASE_URL` name was added. Example files carry placeholders, not live values.
- Dummy database is for local demo and agent testing only. Do not load real customer, order, or store data.
- Keep seed deterministic in shape: 6 locations, 12 lots, starting reference `FF-10245`, Natural Oak at Westside Mississauga with 30 boxes at $4.00. Canonical values live in [demo-data.md](../04-project-context/demo-data.md).
- Preserve business invariants in code and schema: non-negative on-hand stock, valid reservation statuses, positive quantity, available = on-hand minus held, holds protected from stock edits and sold-out.
- Concurrency: keep row-level locking on stock and reservation updates so two reservations cannot oversell.
- Seeds must be idempotent on startup. Reset must restore stock, clear reservations, and reset the reference sequence to 10245.
- Tests never point at the dummy or development database. They read `TEST_DATABASE_URL` and isolate state per test.
- No migration step exists today. A production migration tool is `planned`; do not invent one in prototype tasks.

## Checklist

- [x] Dummy database reachable on `localhost:5434` only for local use; connectivity verified without printing credentials.
- [x] `DATABASE_URL` and `TEST_DATABASE_URL` are set through environment, not committed files.
- [x] Seed produces the expected 6 locations, 12 lots, 3 users, and starting reference.
- [x] Reset restores stock, reservations, and sequence.
- [x] Stock edit below held boxes rejected; sold-out preserves holds.
- [x] Reservation creation and confirmation remain idempotent where required.
- [x] Backend tests pass against `TEST_DATABASE_URL` only (44 passed; rerunnable).
- [x] No credentials in reports; name variables only.

## Key files

- Models and seed: `backend/app/models.py`, `backend/app/seed_data.py`, `backend/app/services.py`, `backend/app/database.py`, `backend/app/config.py`.
- Environment: `.env.example`, `docker-compose.yml` (names only; never copy values into docs).
- Facts and decision: [data-model.md](../05-architecture/data-model.md), [demo-data.md](../04-project-context/demo-data.md), [ADR-0005-dummy-database-environment.md](../05-architecture/decisions/ADR-0005-dummy-database-environment.md).
- Tests: `backend/tests/conftest.py`, `backend/tests/test_*.py`.
