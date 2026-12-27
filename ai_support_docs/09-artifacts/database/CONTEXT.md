# Database artifacts (L4 context)

Evidence for the dummy PostgreSQL environment and seed verification.

## Files

- [dummy-database-report.md](dummy-database-report.md): PostgreSQL 17.7 on 5434, seed counts, schema, reset check, env-only credentials.

## Load when

- Verifying the dummy database state before demo or tests.
- Checking that credentials and connection strings are absent from reports.

## Rules

- Reports contain counts and variable names only.
- Re-verify counts against the local database before claiming a new snapshot.

## Links

- DB skill: [database-and-dummy-data.md](../../03-skills/database-and-dummy-data.md).
- ADR: [ADR-0005](../../05-architecture/decisions/ADR-0005-dummy-database-environment.md).
