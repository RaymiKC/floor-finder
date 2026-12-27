# Task board: auth, MCP, ICM, and walkthrough phase (closed)

- Phase start: 2026-12-26
- Closed: 2026-12-26
- Board owner: Overseer
- Scope: authentication and RBAC, demo login accounts, dummy PostgreSQL on 5434, MCP server, Playwright walkthrough, Overseer agent, ICM docs
- Status legend: pending, in progress, ready for review, blocked, done
- Final board status: all tasks done; archived as read-only history. Current state is tracked in [current-state.md](../07-memory/current-state.md).

## Workstreams

| Id | Task | Owner role | Status | Depends on | Write scope | Acceptance check | Evidence |
| --- | --- | --- | --- | --- | --- | --- | --- |
| T-01 | Baseline prototype: customer, retailer, admin flows and 20 pytest tests | Builder, Tester | done | none | `backend/`, `frontend/` | Baseline test suite and build reported passing | `README.md`, `backend/tests/` |
| T-02 | ICM documentation architecture in `ai_support_docs/` | Documentation specialist | done | T-01 | `ai_support_docs/` | Structure, links, limits, no secrets, accurate labels | `ai_support_docs/`, [overseer-evaluation.md](../09-artifacts/reviews/overseer-evaluation.md) |
| T-03 | Auth backend: register, login, me, JWT, Argon2, role dependencies, store scoping, ownership, admin-only reset, rate limits, headers, OpenAPI | Builder | done | T-01 | `backend/app/`, `backend/tests/` | Auth tests and full pytest pass; Swagger shows auth scheme | 44 pytest passed; `backend/tests/` |
| T-04 | Auth frontend: login, logout, current user, route guards, role-aware navigation, demo login accounts replacing role switcher | Builder, UI/UX designer | done | T-03 | `frontend/src/` | Build passes; role flows work in browser | `npm run build`; 64/64 Playwright checks |
| T-05 | Auth test coverage: login, register, me, 401, 403, ownership, store scope, rate limits, admin-only reset, updated fixtures | Tester | done | T-03 | `backend/tests/` | Tests fail on unauthenticated or cross-scope access; full suite passes | 44 pytest passed, re-runnable on same DB |
| T-06 | Dummy PostgreSQL on `localhost:5434`, env-only credentials, schema and seed, reset check | Builder | done | T-01 | `backend/scripts/`, env config | Instance reachable, seed counts 6 locations, 12 lots, 3 users; no credentials in files or output | [dummy-database-report.md](../09-artifacts/database/dummy-database-report.md) |
| T-07 | MCP server over authenticated REST API with bearer token, tool map, safe errors, no DB access | Builder | done | T-03, T-06 | `mcp_server/` | Tools verified; protected tools fail closed | 135 MCP tests; 19/19 live; [mcp-integration-report.md](../09-artifacts/walkthrough/mcp-integration-report.md) |
| T-08 | Security review: auth, RBAC, scoping, secrets, rate limits, headers, MCP auth | Security specialist | done | T-03, T-04, T-06, T-07 | report in `09-artifacts/` | `security-review` completed; no open critical or high findings | [security-review.md](../09-artifacts/reviews/security-review.md) |
| T-09 | Playwright page-by-page and function-by-function walkthrough and artifacts | Tester | done | T-03, T-04, T-06 | e2e tests, `09-artifacts/` | Every page and function has expected vs actual and evidence | [e2e-report.md](../09-artifacts/walkthrough/e2e-report.md); 64/64 checks; 26 screenshots |
| T-10 | Update `README.md` and `.env.example` for auth, demo login emails, dummy database variable names, reset authorization | Documentation specialist, parent | done | T-03, T-04, T-06 | Files outside `ai_support_docs/` | Docs match verified behavior; no secret values | `README.md`, `.env.example`, `docker-compose.yml`, `mcp_server/README.md`, `e2e/README.md` |
| T-11 | Overseer evaluation of phase results and gate verdicts | Overseer | done | T-02, T-03, T-04, T-05, T-06, T-07, T-08, T-09 | `08-tasks/`, `09-artifacts/` | Review record per task; gates G1 to G7 recorded | [overseer-evaluation.md](../09-artifacts/reviews/overseer-evaluation.md) |
| T-12 | Post-implementation ICM sync: current state, ADR statuses, contract and MCP docs, known issues, artifact links | Documentation specialist | done | T-03 to T-11 | `ai_support_docs/` | Docs match final verified state; link and secret checks pass | `07-memory/current-state.md`, ADR-0002/0003/0005, `09-artifacts/README.md` |

## Dependencies (as planned)

```text
T-01 -> T-02
T-01 -> T-03, T-06
T-03 -> T-04, T-05, T-07, T-08, T-09
T-04 -> T-08, T-09, T-10
T-06 -> T-07, T-08, T-09, T-10
T-07 -> T-08, T-11
T-03, T-04, T-06, T-07, T-08, T-09 -> T-11
T-11 -> T-12
```

## Gate plan and results

Gate definitions: [quality-gates.md](../01-orchestration/quality-gates.md).

| Task | Gate level | Required gates | Result |
| --- | --- | --- | --- |
| T-02 | Light | G1, G4, G6 plus review | pass |
| T-03, T-04, T-06, T-07 | Sensitive or Standard; auth, DB credentials, and MCP auth are Sensitive | G1 to G6, G7 for Sensitive | pass after fixes |
| T-05, T-09 | Standard | G1 to G6 | pass |
| T-08 | Sensitive | G7 security review report | pass with accepted local-demo risks |
| T-10, T-12 | Light | G1, G4, G6 | pass |

## Overseer review log

| Date | Task | Reviewer | Verdict | Notes and evidence |
| --- | --- | --- | --- | --- |
| 2026-12-26 | T-01 | Baseline record | verified | Prototype delivered and covered by 20 pytest tests per `README.md`; baseline screenshots in `docs/screenshots/` |
| 2026-12-26 | T-02 | Overseer | accepted | 73 files created, 0 line-limit violations, 430 relative links checked, 0 broken, 0 em dashes, all ASCII, 0 secret values; later edits revalidated |
| 2026-12-26 | T-03 | Overseer | accepted | 44 pytest passed against PostgreSQL 17; auth, RBAC, scoping, fail-closed config, proxy IP, atomic limiter covered |
| 2026-12-26 | T-04 | Overseer | accepted | Frontend build passed; 64/64 Playwright checks including login, role switch, registration, guards, role-specific pickup-pass actions, mobile |
| 2026-12-26 | T-05 | Overseer | accepted | Suite re-runnable on same test DB after fixture cleanup; 44 tests passed |
| 2026-12-26 | T-06 | Overseer | accepted | `floorfinder_dummy` on 5434: 6 locations, 12 lots, 3 users, 0 reservations; credentials not recorded |
| 2026-12-26 | T-07 | Overseer | accepted | 135 MCP tests passed; 19/19 live MCP checks with normalized `/api` base; token redaction verified |
| 2026-12-26 | T-08 | Overseer | accepted with follow-ups | Security review: 0 critical, 2 high fixed, 1 medium fixed, 3 low fixed/accepted; production items tracked as KI and backlog |
| 2026-12-26 | T-09 | Overseer | accepted | 64/64 checks, no console errors, 26 screenshots, reports and guide produced |
| 2026-12-26 | T-10 | Overseer | accepted | README, `.env.example`, Compose, MCP and e2e docs synced; Compose requires JWT secret and binds loopback |
| 2026-12-26 | T-11 | Overseer | accepted | Evaluation and gate verdicts recorded in [overseer-evaluation.md](../09-artifacts/reviews/overseer-evaluation.md) |
| 2026-12-26 | T-12 | Overseer | accepted | Current state, ADRs, contract, MCP doc, known issues, artifact index, handoff updated; board archived |

## Closing notes

- All phase tasks accepted for the local prototype. Production deployment is not claimed.
- Accepted local-demo risks and production follow-ups are tracked in [known-issues.md](../07-memory/known-issues.md) and [backlog](../08-tasks/backlog/post-prototype-production.md).
- Archived per [11-archive/CONTEXT.md](CONTEXT.md): this file is read-only history. Start a new board in `08-tasks/active/` for the next phase.
- Redaction check: no secrets included.
