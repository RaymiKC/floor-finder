# ADR-0005: Local dummy PostgreSQL on port 5434 with env-only credentials

- Status: accepted, implemented and verified on 2026-12-26
- Date: 2026-12-26
- Owners: Architect, Builder, Security specialist
- Related: [database-and-dummy-data.md](../../03-skills/database-and-dummy-data.md), [system-overview.md](../system-overview.md), [security-policy.md](../../00-governance/security-policy.md)

## Context

The new phase needs a dedicated local PostgreSQL instance so agents and the demo can run against an isolated, disposable dataset without disturbing the existing development database on port 5432 or the test database. Credentials must never be committed or written into docs.

## Decision

- Run a dummy PostgreSQL instance on `localhost:5434`, separate from the Compose and development database on 5432.
- Connection details are supplied only through environment variables. Never store the password, full connection URL, or other credentials in files in this repo, including docs, scripts, tests, and artifacts.
- Final names: `TARGET_DATABASE_URL` or `DATABASE_URL` and `ADMIN_DATABASE_URL` for the setup script, `DATABASE_URL` for the API, `TEST_DATABASE_URL` for tests. No separate `DUMMY_DATABASE_URL` name was added.
- `backend/scripts/setup_database.py` creates the target database when missing and seeds sample data. It reads URLs from arguments or environment, never prints connection strings, and reports counts only.
- The dummy database carries sample data only. No real customer, store, or order data.
- Reset remains the admin-only API action and restores seed state. Recreating the dummy database should produce the same seeded shape.

## Consequences

- Positive: isolation from development and test data, reproducible demos, safe parallel agent runs, and no credential sprawl in the repo.
- Tradeoffs: local setup needs a locally running PostgreSQL on 5434 and environment configuration per shell. Agents must not assume default credentials exist in files.
- Security rules: screenshots, reports, and logs must not show connection strings. The setup script's `hide_password=False` render is an internal call and must never be echoed or logged.
- Verification needed: instance reachability, schema and seed counts (6 locations, 12 lots, 3 demo users), reset behavior, and backend tests against the dummy or test database as intended.

## Alternatives considered

- Reuse the existing development database on 5432: risks mixing state and corrupting demos.
- SQLite for dummy runs: diverges from PostgreSQL locking and types used by real flows.
- Committing a seeded SQL dump with credentials: rejected on security grounds.
- Docker-only dummy database: acceptable to revisit if Compose gains a dummy service, but env-only credentials remain required.

## Status notes

Implemented and verified on 2026-12-26 against PostgreSQL 17.7 on `localhost:5434`: `floorfinder_dummy` holds 6 locations, 12 lots, 3 users, 0 reservations, and the sequence at 10245; `floorfinder_dummy_test` backs the 44-test suite and is re-runnable because fixtures clean non-demo users. Credentials live only in local gitignored environment files. Setup script output prints counts only. Report: [dummy-database-report.md](../../09-artifacts/database/dummy-database-report.md).
