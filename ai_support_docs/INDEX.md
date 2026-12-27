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
| Plan or split work | `01-orchestration/overseer-playbook.md`, `02-agents/overseer.md`, `08-tasks/CONTEXT.md` | Overseer | Task board updates, review log |
| Feature delivery | `06-workflows/feature-delivery.md`, `02-agents/builder.md`, relevant facts in `04-project-context` and `05-architecture` | Builder, with Reviewer and Tester | Code change, tests, updated docs, review result |
| Architecture or design choice | `05-architecture/CONTEXT.md`, relevant ADR, `10-templates/adr-template.md` | Architect | New or amended ADR |
| Auth or security change | `00-governance/security-policy.md`, `05-architecture/authentication-authorization.md`, `03-skills/auth-and-security.md`, `09-artifacts/reviews/security-review-v2.md`, `09-artifacts/reviews/security-review-v3-platform-settings.md` | Security specialist | Security review plus implementation evidence |
| API contract or data model | `05-architecture/api-contract.md`, `05-architecture/production-api-additions.md`, `05-architecture/data-model.md` | Architect, Builder | Updated contract, model notes, tests |
| Payments, pickup, or webhook change | `05-architecture/production-api-additions.md`, `05-architecture/authentication-authorization.md`, `04-project-context/business-rules.md`, `07-memory/known-issues.md` | Builder, Security specialist | Payment/pickup contract, tests, risk notes |
| Frontend UI or UX | `03-skills/frontend-design.md`, `02-agents/ui-ux-designer.md`, `04-project-context/business-rules.md` | UI/UX designer, Builder | Screen spec or UI change with responsive check |
| Dummy database or migration work | `03-skills/database-and-dummy-data.md`, `05-architecture/data-model.md`, `05-architecture/decisions/ADR-0005-dummy-database-environment.md` | Builder | Environment report, migration and seed verification |
| MCP server work | `03-skills/mcp-integration.md`, `05-architecture/mcp-server.md` | Builder, Security specialist | Tool map, auth wiring, test evidence |
| Playwright walkthrough | `06-workflows/walkthrough-validation.md`, `03-skills/playwright-walkthrough.md`, `09-artifacts/walkthrough/e2e-report.md` | Tester | Walkthrough report and artifacts in `09-artifacts/` |
| Code review | `01-orchestration/quality-gates.md`, `02-agents/reviewer.md`, `09-artifacts/reviews/code-review-v2.md`, `09-artifacts/reviews/code-review-v3-platform-settings.md` | Reviewer (`code-review`) | Review verdict with findings and severity |
| Security review | `06-workflows/security-review.md`, `02-agents/security-specialist.md`, `09-artifacts/reviews/security-review-v2.md`, `09-artifacts/reviews/security-review-v3-platform-settings.md` | Security specialist (`security-review`) | Security report with risk ratings |
| Production deployment | `docs/DEPLOYMENT.md`, `05-architecture/production-api-additions.md`, `07-memory/known-issues.md` | Overseer, Builder | Deployment runbook and verified config |
| Bug fix | `06-workflows/bug-fix.md`, `07-memory/known-issues.md` | Builder, Tester | Reproduced bug, fix, regression test, issue update |
| Documentation update | `06-workflows/documentation-update.md`, `00-governance/documentation-standards.md` | Documentation specialist | Updated docs and link check |
| ICM maintenance | `06-workflows/icm-maintenance.md`, `03-skills/icm-maintenance.md` | Documentation specialist | Clean tree, updated routes, archive note |
| New agent or template | `02-agents/roster.md`, `10-templates/agent-template.md` | Overseer | New agent file registered in roster |
| Evaluate agent output | `01-orchestration/overseer-playbook.md`, `01-orchestration/quality-gates.md`, `10-templates/review-template.md` | Overseer | Evaluation record in task board or `09-artifacts/` |
| Historical context | `11-archive/2026-12-26-auth-mcp-icm-walkthrough.md`, `11-archive/2026-12-26-icm-adoption-baseline.md`, `07-memory/session-handoffs/` | Any read-only role | Cited background |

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
- API endpoints and production contract: `05-architecture/api-contract.md` and `05-architecture/production-api-additions.md`
- Security model: `05-architecture/authentication-authorization.md` and `00-governance/security-policy.md`
- Current verified and in-progress state: `07-memory/current-state.md` (Overseer-owned)
- Active task board and review log: `08-tasks/active/CONTEXT.md` (production-ready phase, W-01 to W-10 including platform administrator settings)
- Prior closed phase board: `11-archive/2026-12-26-auth-mcp-icm-walkthrough.md`
- Review artifacts: `09-artifacts/reviews/` (production readiness, UX/mobile, security and code review v2, platform settings security/code review v3 and remediation record, prior phase reviews)
- Produced evidence and pending artifacts: `09-artifacts/README.md`
- Deployment runbook: `docs/DEPLOYMENT.md`

## Current snapshot (2026-12-27 UTC, final verified evidence pass)

- Verified: backend 112 tests against PostgreSQL 17 (including platform settings corrupt-row fallback/degraded and `conflicting_update` cases), MCP 136 tests, frontend production build, production Playwright e2e PASSED 290/290 with 0 unexpected console/page errors and 45 screenshots, live MCP smoke PASSED 19/19, Alembic revisions `0001_initial_schema`/`0002_platform_settings`, local dummy database clean reset through `0002_platform_settings` (0 platform settings rows, 0 audit rows, demo admin platform admin), compose config checks.
- Browser walkthrough: [e2e-report.md](09-artifacts/walkthrough/e2e-report.md) PASSED 290/290 checks with 45 screenshots (production and demo-mode runs, desktop and mobile, including platform settings desktop/mobile; generated 2026-12-27T02:21:47.344Z, Chrome 159, 143.2 s). Live MCP report [mcp-integration-report.md](09-artifacts/walkthrough/mcp-integration-report.md) PASSED 19/19 and was refreshed 2026-12-27T01:33:55Z.
- Platform settings: `GET/PATCH /api/admin/platform-settings` require an admin with `is_platform_admin=true` (migration `0002_platform_settings` promotes active existing admins only; regular admins get `403 platform_admin_protected` when editing platform-admin accounts); write-only Stripe/SMTP secrets are Fernet-encrypted with a key derived from `JWT_SECRET_KEY`; audit history stores key/action/actor/time only; PATCH is lock-serialized with post-commit validation, clear-on-env, production `frontend_url` CORS-origin rule, validation errors strip submitted input, and any corrupt stored row triggers whole-set environment fallback with `ignored_keys` and `409 platform_settings_degraded`; runtime overrides apply in-process on the single API instance; `DATABASE_URL`/JWT/CORS/environment/seed/trusted proxies remain environment-managed. See [ADR-0007](05-architecture/decisions/ADR-0007-platform-settings.md).
- Reviews: security review v2 final verdict PASS and code review v2 accept with follow-ups cover the production baseline; platform settings security review v3 final verdict PASS (3 LOW findings addressed) and code review v3 accept with follow-ups and no blockers (SF1-SF4 fixed; [platform-settings-remediation.md](09-artifacts/reviews/platform-settings-remediation.md)); step-up re-auth accepted follow-up KI-049. Remaining accepted limitations and resolved items are tracked in `07-memory/known-issues.md`.
- Docs and site: GitHub Pages site (`docs/index.html`, `docs/proposal.html`, CSS/JS) with platform settings bullets, 37 curated production screenshots including platform settings desktop/mobile, `docs/robots.txt`, `docs/sitemap.xml`, [docs/DEPLOYMENT.md](../docs/DEPLOYMENT.md), README, MCP README, source docs, and ICM docs updated. Task board and `current-state.md` remain Overseer-owned.
- Pending operator tasks: live Stripe and SMTP validation with real credentials, final production domain for the sitemap, step-up re-authentication follow-up (KI-049), shared rate limiting, general audit logging, and object storage.
