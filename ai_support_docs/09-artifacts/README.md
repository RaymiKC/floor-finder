# Artifacts index

Evidence produced by phase work. As of 2026-12-26, all artifacts below are `produced` and were verified. Planned future artifacts stay `planned` in this table until real files exist.

## Produced artifacts

| Artifact | Task | Owner role | Actual path | Status | Evidence summary |
| --- | --- | --- | --- | --- | --- |
| Walkthrough guide | T-09 | Tester | [walkthrough/walkthrough-guide.md](walkthrough/walkthrough-guide.md), [walkthrough-guide-admin-and-api.md](walkthrough/walkthrough-guide-admin-and-api.md) | produced | Page-by-page and function-by-function guide split into two files under 200 lines each, covering all pages, API functions, MCP tools, and mobile behavior |
| E2E report | T-09 | Tester | [walkthrough/e2e-report.md](walkthrough/e2e-report.md), [e2e-report.json](walkthrough/e2e-report.json) | produced | Playwright 64/64 checks passed, 0 console errors, Chrome 159, API and Vite on loopback |
| Dummy database report | T-06 | Builder | [database/dummy-database-report.md](database/dummy-database-report.md) | produced | PostgreSQL 17.7 on 5434; `floorfinder_dummy` 6 locations, 12 lots, 3 users, 0 reservations; env-only credentials |
| Security review | T-08 | Security specialist | [reviews/security-review.md](reviews/security-review.md) | produced | 0 critical; 2 high fixed; 1 medium fixed; 3 low fixed or accepted local-demo risks; controls verified |
| Code review | T-03, T-04, T-07 | Reviewer | [reviews/code-review.md](reviews/code-review.md) | produced | 9 findings fixed or documented; suite rerun after fixes |
| Overseer evaluation | T-11 | Overseer | [reviews/overseer-evaluation.md](reviews/overseer-evaluation.md) | produced | Per-task verdicts T-01 to T-12 and gates G1 to G7; accepted for local prototype |
| MCP integration report | T-07 | Builder, Tester | [walkthrough/mcp-integration-report.md](walkthrough/mcp-integration-report.md), [mcp-integration-report.json](walkthrough/mcp-integration-report.json) | produced | Live MCP stdio to API 19/19 checks across guest, customer, retailer, admin |
| Walkthrough media | T-09 | Tester | `walkthrough/screenshots/` (26 PNG files) | produced | Desktop, Swagger, and mobile captures with no tokens exposed |

## Evidence already present in the repo

| Evidence | Location | Note |
| --- | --- | --- |
| Presentation screenshots | `docs/screenshots/` | 19 refreshed desktop and mobile captures from the authenticated walkthrough |
| Backend tests | `backend/tests/` | 44 pytest tests passed against PostgreSQL 17; re-runnable on the same test DB |
| Frontend build | `frontend/` | `tsc --noEmit` and Vite production build pass |
| MCP tests | `mcp_server/tests/` | 135 unit and stdio tests passed |
| Playwright walkthrough | `e2e/walkthrough.mjs` | 64 checks produced the e2e report and screenshots |
| Proposal and scope | `docs/PROPOSAL.md` | Commercial estimates plus prototype hardening addendum |

## Planned artifacts

None open for the closed 2026-12-26 phase. New phases add rows here before producing files.

## Filing rules

1. Use lowercase-hyphen filenames. Prefer one report file per artifact type and append dated sections for reruns.
2. Start each report with: date, author role, task id, scope, environment recorded by service or URL only.
3. Record commands and real outcomes. Failures stay visible with reproduction steps.
4. Redact secrets before saving: no passwords, tokens, cookies, authorization headers, connection strings, or `.env` content.
5. Link the artifact from the task board, [current-state.md](../07-memory/current-state.md), and this table. Change status to `produced` only when the file exists.

## Required report headings

Use these headings for any new report in this folder:

- Summary
- Scope and environment
- Method or commands
- Results (pass or fail, expected vs actual)
- Findings or defects with severity
- Evidence and links
- Open items and next actions
- Redaction check: "No secrets included"
