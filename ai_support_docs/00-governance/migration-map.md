# Migration map

How existing FloorFinder knowledge maps into this ICM tree.

## Original state

- `verified` on 2026-12-26: `ai_support_docs/` did not exist. Agents had no ICM layer.
- Existing knowledge lived in `README.md`, `docs/PROPOSAL.md`, `docs/screenshots/`, code under `backend/` and `frontend/`, and the test suite.
- This tree was created greenfield. No legacy ICM files or folder structure were moved or deleted.
- The full adoption record is [11-archive/2026-12-26-icm-adoption-baseline.md](../11-archive/2026-12-26-icm-adoption-baseline.md).

## Source mapping

| Existing source | New canonical location | Notes |
| --- | --- | --- |
| `README.md` overview and demo walkthrough | [04-project-context/product-overview.md](../04-project-context/product-overview.md), [demo-data.md](../04-project-context/demo-data.md) | Summarized; README stays the public project readme |
| `README.md` business rules | [04-project-context/business-rules.md](../04-project-context/business-rules.md) | Canonical for math and stock rules |
| `README.md` API table | [05-architecture/api-contract.md](../05-architecture/api-contract.md) | Expanded with roles and verified auth |
| `README.md` architecture notes | [05-architecture/system-overview.md](../05-architecture/system-overview.md), [data-model.md](../05-architecture/data-model.md) | Verified against code |
| `README.md` project layout | [05-architecture/system-overview.md](../05-architecture/system-overview.md) | Paths only; code is source of truth for internals |
| `README.md` out of scope list | [04-project-context/product-overview.md](../04-project-context/product-overview.md), [07-memory/current-state.md](../07-memory/current-state.md) | Some items moved into the new auth phase |
| `docs/PROPOSAL.md` commercial scope and phases | [04-project-context/product-overview.md](../04-project-context/product-overview.md), [08-tasks/backlog/post-prototype-production.md](../08-tasks/backlog/post-prototype-production.md) | Commercial figures remain in the proposal, not copied here |
| `docs/screenshots/` | [09-artifacts/README.md](../09-artifacts/README.md) | Baseline screenshots remain in place; new evidence goes in `09-artifacts/` |
| `backend/app/seed_data.py` | [04-project-context/demo-data.md](../04-project-context/demo-data.md) | Seed values summarized without secrets |
| `backend/app/models.py` and `schemas.py` | [05-architecture/data-model.md](../05-architecture/data-model.md) | Field-level detail links to code |
| `backend/tests/` | [07-memory/current-state.md](../07-memory/current-state.md) | Verified coverage; current suite is 112 tests including platform settings (Overseer updates current-state) |
| `docker-compose.yml`, `.env.example` | [05-architecture/system-overview.md](../05-architecture/system-overview.md) | Env var names only, no values that are secret |
| Phase brief (auth, dummy DB, MCP, Playwright, overseer) | `05-architecture/`, `03-skills/`, `06-workflows/` | Verified and closed; board archived at [11-archive/2026-12-26-auth-mcp-icm-walkthrough.md](../11-archive/2026-12-26-auth-mcp-icm-walkthrough.md) |

## What did not move

- Public README, proposal, and screenshots remain the primary public docs; phase updates were applied in place.
- Source code remains authoritative for implementation detail. Docs summarize and point.
- No application behavior was altered by the documentation migration.

## Follow-up rule

When an existing source changes, check the mapping row and update the ICM target if the fact it owns changed. Do not copy whole documents across. Link to the owner.
