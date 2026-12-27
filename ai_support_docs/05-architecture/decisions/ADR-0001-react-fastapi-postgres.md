# ADR-0001: React, FastAPI, PostgreSQL stack

- Status: accepted, verified in the delivered prototype
- Date: 2026-12-26
- Owners: Architect, Builder
- Related: [system-overview.md](../system-overview.md), [data-model.md](../data-model.md)

## Context

FloorFinder needed a clickable, presentation-ready prototype that could later grow into a production marketplace. The team needed a stack that supports fast UI iteration, clear API contracts, relational stock and reservation integrity, and a reasonable path to production without a rewrite.

The domain has transactional rules with real money figures: whole-box pricing, a 5 percent deposit that becomes commission, held stock protection, idempotent sale confirmation, and admin accounting. These need server-side enforcement and concurrency control.

## Decision

Use:

- Frontend: React 19 with Vite and TypeScript, React Router, a shared CSS design system, and a small typed API client. No global state library in the prototype.
- Backend: Python FastAPI with SQLAlchemy 2 and psycopg 3. Domain logic in a service layer, Pydantic schemas for input and output, thin routers.
- Database: PostgreSQL. Row-level locks protect stock and reservation updates. Seed data is created on startup.
- Local and demo run: Docker Compose with database, API, and static web services.

## Consequences

- Positive: one typed stack from browser to database, quick tests through FastAPI TestClient, strong relational constraints, easy local setup, and the prototype can host later auth and MCP layers without replacing core services.
- Tradeoffs: no migration framework yet, schema changes need care. Node and Python toolchains both required locally. Compose is for demo use, not production hardening.
- Follow-ups: production migrations, deployment architecture, observability, and payment provider integration are outside this decision and tracked in [08-tasks/backlog/post-prototype-production.md](../../08-tasks/backlog/post-prototype-production.md).

## Alternatives considered

- Static mockup or Figma-only deliverable: rejected for the prototype because real behavior and live presentation were requested.
- Server-rendered monolith: simpler deploy, weaker fit for a future API and MCP reuse.
- NoSQL store: weaker fit for transactional stock holds and relational commission ledger.
- Separate state library on the frontend: unnecessary at prototype scale.

## Links

- Stack detail and env var names: [system-overview.md](../system-overview.md).
- Business rules: [business-rules.md](../../04-project-context/business-rules.md).
