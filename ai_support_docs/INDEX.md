# FloorFinder ICM Index (L1)

Route a task to the smallest useful set of files. Open only what the route names, then follow one-way references as needed.

## Progressive context map (L0 to L5)

| Layer | Purpose | Files |
| --- | --- | --- |
| L0 | Global governance and entry | [AGENTS.md](AGENTS.md), `00-governance/` |
| L1 | Navigation and stable project facts | This file, `04-project-context/CONTEXT.md`, `05-architecture/CONTEXT.md`, [07-memory/current-state.md](07-memory/current-state.md) |
| L2 | Agent instructions and skills | `01-orchestration/`, `02-agents/`, `03-skills/` |
| L3 | Workflow checklists | `06-workflows/` |
| L4 | Task knowledge and live state | `08-tasks/active/`, `07-memory/lessons-learned.md`, `07-memory/known-issues.md`, `07-memory/session-handoffs/`, `09-artifacts/` |
| L5 | Detailed references on demand | `05-architecture/decisions/`, `04-project-context/demo-data.md`, `10-templates/`, `11-archive/`, application code |

## Routing table

| Task type | Minimal files to load | Agent | Expected output |
| --- | --- | --- | --- |
| Any new task | `AGENTS.md`, this index, `07-memory/current-state.md` | Overseer | Scoped task brief and route |
| Plan or split work | `01-orchestration/overseer-playbook.md`, `02-agents/overseer.md`, `08-tasks/CONTEXT.md` | Overseer | Task board updates, assignments, review log |
| Feature delivery | `06-workflows/feature-delivery.md`, `02-agents/builder.md`, relevant facts in `04-project-context` and `05-architecture` | Builder, with Reviewer and Tester | Code change, tests, updated docs, review result |
| Architecture or design choice | `05-architecture/CONTEXT.md`, relevant ADR, `10-templates/adr-template.md` | Architect | New or amended ADR |
| Auth or security change | `00-governance/security-policy.md`, `05-architecture/authentication-authorization.md`, `03-skills/auth-and-security.md` | Security specialist | Security review plus implementation evidence |
| API contract or data model | `05-architecture/api-contract.md`, `05-architecture/data-model.md` | Architect, Builder | Updated contract, model notes, tests |
| Frontend UI or UX | `03-skills/frontend-design.md`, `02-agents/ui-ux-designer.md`, `04-project-context/business-rules.md` | UI/UX designer, Builder | Screen spec or UI change with responsive check |
| Dummy database work | `03-skills/database-and-dummy-data.md`, `05-architecture/decisions/ADR-0005-dummy-database-environment.md` | Builder | Environment report, seed verification |
| MCP server work | `03-skills/mcp-integration.md`, `05-architecture/mcp-server.md` | Builder, Security specialist | Tool map, auth wiring, test evidence |
| Playwright walkthrough | `06-workflows/walkthrough-validation.md`, `03-skills/playwright-walkthrough.md` | Tester | Walkthrough report and artifacts in `09-artifacts/` |
| Code review | `01-orchestration/quality-gates.md`, `02-agents/reviewer.md` | Reviewer (`code-review`) | Review verdict with findings and severity |
| Security review | `06-workflows/security-review.md`, `02-agents/security-specialist.md` | Security specialist (`security-review`) | Security report with risk ratings |
| Bug fix | `06-workflows/bug-fix.md`, `07-memory/known-issues.md` | Builder, Tester | Reproduced bug, fix, regression test, issue update |
| Documentation update | `06-workflows/documentation-update.md`, `00-governance/documentation-standards.md` | Documentation specialist | Updated docs and link check |
| ICM maintenance | `06-workflows/icm-maintenance.md`, `03-skills/icm-maintenance.md` | Documentation specialist | Clean tree, updated routes, archive note |
| New agent or template | `02-agents/roster.md`, `10-templates/agent-template.md` | Overseer | New agent file registered in roster |
| Evaluate agent output | `01-orchestration/overseer-playbook.md`, `01-orchestration/quality-gates.md`, `10-templates/review-template.md` | Overseer | Evaluation record in task board or `09-artifacts/` |
| Historical context | `11-archive/2026-12-26-icm-adoption-baseline.md`, `07-memory/session-handoffs/` | Any read-only role | Cited background |

## Reading order rule

1. Load L0 always.
2. Load L1 facts that bound the task.
3. Load one agent file and at most two skills.
4. Load one workflow checklist.
5. Load L4 state for active tasks and known issues.
6. Load L5 detail only when the task needs it.

## Canonical fact locations

- Business math and rules: `04-project-context/business-rules.md`
- Product flow and demo script: `04-project-context/product-overview.md` and `demo-data.md`
- API endpoints and security model: `05-architecture/api-contract.md`
- Current verified and in-progress state: `07-memory/current-state.md`
- Active task boards and review log: `08-tasks/active/CONTEXT.md` (no active phase at present)
- Last closed phase board and review log: `11-archive/2026-12-26-auth-mcp-icm-walkthrough.md`
- Produced evidence: `09-artifacts/README.md`
