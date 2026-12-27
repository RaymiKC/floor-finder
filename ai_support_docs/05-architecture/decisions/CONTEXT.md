# Architecture decisions (L5 context)

One file per durable decision, using [10-templates/adr-template.md](../../10-templates/adr-template.md). Use [ADR-0001-react-fastapi-postgres.md](ADR-0001-react-fastapi-postgres.md) as a filled example.

## Decision index

| ADR | Decision | Status | Date |
| --- | --- | --- | --- |
| [ADR-0001](ADR-0001-react-fastapi-postgres.md) | React, FastAPI, PostgreSQL stack | accepted, verified | 2026-12-26 |
| [ADR-0002](ADR-0002-jwt-rbac-security.md) | JWT auth, RBAC, store scoping, admin-only reset, hardening | accepted, implemented, verified; extended by ADR-0006 | 2026-12-26 |
| [ADR-0003](ADR-0003-mcp-over-rest.md) | MCP server as bearer-authenticated adapter over REST | accepted, implemented, verified; extended by ADR-0006 | 2026-12-26 |
| [ADR-0004](ADR-0004-icm-adoption.md) | Adopt ICM folder and progressive context architecture | accepted | 2026-12-26 |
| [ADR-0005](ADR-0005-dummy-database-environment.md) | Local dummy PostgreSQL on port 5434 with env-only credentials | accepted, implemented, verified | 2026-12-26 |
| [ADR-0006](ADR-0006-production-hardening.md) | Production hardening: Stripe payments, pickup codes, refresh sessions, migrations, deployment | accepted, implemented; review fixes verified; production deployment and live Stripe/SMTP verification pending | 2026-12-26 |
| [ADR-0007](ADR-0007-platform-settings.md) | Platform administrator settings panel with encrypted write-only secrets and audit | accepted, implemented, reviewed; security v3 PASS, code v3 accept with follow-ups (SF1-SF4 fixed) | 2026-12-26 |

## Rules

- Open an existing ADR before proposing a change to its area. Supersede with a new ADR instead of rewriting history.
- Status values: `proposed`, `accepted`, `in progress`, `superseded by ADR-XXXX`, `rejected`.
- Facts about current implementation live in `05-architecture/`. ADRs explain why a choice was made and its consequences.
- New ADR numbering is sequential. Filenames are `ADR-000X-lowercase-hyphen.md`.
