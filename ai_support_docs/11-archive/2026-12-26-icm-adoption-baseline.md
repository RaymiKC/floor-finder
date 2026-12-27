# ICM adoption baseline

- Date: 2026-12-26
- Status: baseline record, superseded only by a newer dated archive
- Related: [ADR-0004](../05-architecture/decisions/ADR-0004-icm-adoption.md), [migration-map.md](../00-governance/migration-map.md)

## Original state

- `ai_support_docs/` did not exist before this adoption. There was no legacy ICM tree, routing table, `CONTEXT.md`, agent roster, workflow, or template to migrate.
- This tree was created greenfield on 2026-12-26 by a Documentation subagent. No existing files were moved, renamed, or deleted.
- Project source, `README.md`, `docs/`, and code were not edited by the ICM creation task.

## Project state at adoption

The project was a working pre-auth prototype:

- Frontend: React 19, Vite 8, TypeScript 5.9, React Router 7 with pages Search, Offers, OfferDetail, Reservation, Retailer, Admin; components including AppShell, DemoGuide, Modal, Toast, StatusBadge, Logo, AsyncState; design system in `frontend/src/styles.css`; API client in `frontend/src/lib/api.ts`.
- Backend: FastAPI 0.168, SQLAlchemy 2.0, psycopg 3.3, PostgreSQL; models `StoreLocation`, `FlooringLot`, `Reservation`, `DemoSequence`; routers customer, retailer, admin, demo; domain logic in `services.py`; QR via segno.
- Data: 6 store locations, 12 lots, starting reference `FF-10245`, Natural Oak at Westside Mississauga 30 boxes at $4.00. Sample flow: 22 boxes, $2,200 total, $110 deposit, $2,090 balance, stock `30 / 22 / 8` to `8 / 0 / 8`, commission $110 earned once.
- Tests: 20 pytest tests in `backend/tests/`.
- Auth at adoption: none. All endpoints public, open demo reset, role switcher in the header as a demo control.
- Public docs: `README.md`, `docs/PROPOSAL.md`, 15 screenshots under `docs/screenshots/`.
- Local run: Docker Compose with PostgreSQL on 5432, API on 8000, web on 8080. Vite dev on 5173.

## Preserved sources

| Source | Preserved in place | ICM location that now summarizes it |
| --- | --- | --- |
| `README.md` | Yes, untouched | `04-project-context/`, `05-architecture/` |
| `docs/PROPOSAL.md` | Yes, untouched | Product scope and backlog pointers |
| `docs/screenshots/` | Yes, untouched | Baseline evidence note in `09-artifacts/README.md` |
| `backend/app/`, `backend/tests/` | Yes, untouched by docs task | Code remains authority; summarized in `05-architecture/` and `04-project-context/` |
| `frontend/src/` | Yes, untouched by docs task | Design conventions in `03-skills/frontend-design.md` |
| `docker-compose.yml`, `.env.example` | Yes, untouched | Env variable names in `05-architecture/system-overview.md` |

## Created at adoption

- Root entry and routing: `AGENTS.md`, `INDEX.md`.
- `00-governance`: operating rules, security policy, documentation standards, migration map.
- `01-orchestration`: overseer playbook, handoff protocol, quality gates.
- `02-agents`: roster and 8 role definitions.
- `03-skills`: 6 domain skills.
- `04-project-context`: product overview, business rules, demo data, glossary.
- `05-architecture`: overview, data model, API contract, auth model, MCP design, ADR index, ADRs 0001 to 0005.
- `06-workflows`: feature delivery, bug fix, security review, walkthrough validation, ICM maintenance, documentation update.
- `07-memory`: current state, known issues, lessons learned, session handoffs.
- `08-tasks`: active phase board and production backlog.
- `09-artifacts`: routing README with planned artifacts only.
- `10-templates`: agent, task, ADR, handoff, review.
- `11-archive`: this baseline record.

## Changes already underway at adoption

During the same day, other agents began the auth, dummy database, and MCP phase. The tree records those as `in progress` or `planned` in [current-state.md](../07-memory/current-state.md) with evidence observed in the working tree at snapshot time. None were marked done by the docs task.

## Rules for later archives

- Do not delete history. Supersede with a newer dated record and update pointers.
- Never copy secret values from config, env files, or compose into an archive.
- Keep archive files plain text and one-way linked from current state or task boards.
