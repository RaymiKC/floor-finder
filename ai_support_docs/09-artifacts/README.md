# Artifacts index

Evidence produced by phase work. Snapshot date: 2026-12-27 UTC (final evidence pass). Produced artifacts point to real files. Work still running stays `in progress` or `planned` until the real file exists and is final. Never cite a count that is not recorded in a produced report shown here.

## Produced artifacts

| Artifact | Task | Owner role | Actual path | Status | Evidence summary |
| --- | --- | --- | --- | --- | --- |
| Production readiness review | Phase input | Overseer | [reviews/production-readiness-review.md](reviews/production-readiness-review.md) | produced | End-client and shopper review with 12 prioritized work items P-01 to P-12, product rules, and production assumptions; drives W-01 to W-08 |
| UX and mobile review | W-01 | UI/UX designer | [reviews/ux-mobile-review.md](reviews/ux-mobile-review.md) | produced | 199-line prioritized review of mobile and desktop issues, contrast, tap targets, navigation, account and trust page guidance |
| Production security review | W-06 | Security specialist | [reviews/security-review-v2.md](reviews/security-review-v2.md) | produced; final verdict PASS | Original verdict PASS WITH MUST-FIX ITEMS (0 critical, 0 high, 3 medium, 3 low); after remediation all six findings are verified resolved and the updated final verdict is PASS with no open CRITICAL/HIGH/MEDIUM/LOW findings. Follow-up fixes verified with 106 backend tests and frontend build |
| Production code review | W-07 | Reviewer | [reviews/code-review-v2.md](reviews/code-review-v2.md) | produced; final verdict accept with follow-ups | Original verdict revise: 2 blockers, 12 should-fix, nits. Blockers and should-fix items were fixed; R1-R4 were addressed by the Overseer with 106 backend tests; reviewer re-verified with final verdict accept with follow-ups and no blockers. Accepted limitations remain in `known-issues.md` |
| Production-flow E2E report | W-05 | Tester | [walkthrough/e2e-report.md](walkthrough/e2e-report.md), [e2e-report.json](walkthrough/e2e-report.json) | produced; PASSED 236/236 | Production UI (`VITE_DEMO_MODE=false`) and demo-mode (`VITE_DEMO_MODE=true`) browser runs PASSED 236/236 checks with 43 screenshots, desktop and mobile, zero unexpected console errors. Report generated 2026-12-27T01:33:24Z |
| Walkthrough guide | T-09, W-05 | Tester | [walkthrough/walkthrough-guide.md](walkthrough/walkthrough-guide.md), [walkthrough-guide-admin-and-api.md](walkthrough/walkthrough-guide-admin-and-api.md) | produced; production flows refreshed | Page-by-page and function-by-function guide split into two files under 200 lines each, refreshed for production flows (public pages, auth/account, pickup codes, retailer catalogue/CSV, admin tabs, API/MCP, mobile) with 236/236 e2e evidence and 43 screenshots |
| Dummy database report | T-06 | Builder | [database/dummy-database-report.md](database/dummy-database-report.md) | produced (prior phase) | PostgreSQL 17.7 on 5434; env-only credentials. Production-phase verification on 2026-12-26 reset and migrated `floorfinder_dummy` with the Alembic baseline and reseeded 6 locations, 12 lots, 3 demo users, 0 reservations |
| Security review (v1) | T-08 | Security specialist | [reviews/security-review.md](reviews/security-review.md) | produced (prior phase) | 0 critical; 2 high fixed; 1 medium fixed; 3 low fixed or accepted local-demo risks; controls verified |
| Code review (v1) | T-03, T-04, T-07 | Reviewer | [reviews/code-review.md](reviews/code-review.md) | produced (prior phase) | 9 findings fixed or documented; suite rerun after fixes |
| Overseer evaluation | T-11 | Overseer | [reviews/overseer-evaluation.md](reviews/overseer-evaluation.md) | produced (prior phase) | Per-task verdicts T-01 to T-12 and gates G1 to G7 for the earlier phase; records the prior 64/64 Playwright run |
| MCP integration report | T-07, W-05 | Builder, Tester | [walkthrough/mcp-integration-report.md](walkthrough/mcp-integration-report.md), [mcp-integration-report.json](walkthrough/mcp-integration-report.json) | produced; PASSED 19/19 | Production-flow live MCP stdio to API smoke PASSED 19/19 checks across guest, customer, retailer, and admin, including `confirm_sale` and `confirm_pickup` with pickup codes. Report refreshed 2026-12-27T01:33:55Z |
| Walkthrough media | T-09, W-05 | Tester | `walkthrough/screenshots/` | produced; 43 PNGs | Final production run captured desktop, demo-mode, mobile-390, and mobile-360 screenshots (43 files) matching the PASSED 236/236 e2e report |

## Planned or in-progress artifacts (not yet final)

| Artifact | Task | Owner role | Planned path | Status | Notes |
| --- | --- | --- | --- | --- | --- |
| Production dummy database report refresh | W-02/W-05 | Builder, Tester | updates `database/dummy-database-report.md` | planned | Local reset, Alembic baseline migration, and reseed are verified; report refresh can be folded into the next pass. The existing report still describes the prior-phase startup schema path |

## Evidence already present in the repo

| Evidence | Location | Note |
| --- | --- | --- |
| Presentation screenshots | `docs/screenshots/` | 35 curated production screenshots (23 desktop, 12 mobile) for the GitHub Pages site; full 43-file set remains in `09-artifacts/walkthrough/screenshots/` |
| Backend tests | `backend/tests/` | 106 pytest tests pass against PostgreSQL 17; re-runnable on the same test DB; includes `test_migrations.py` |
| Frontend build | `frontend/` | `tsc --noEmit && vite build` passes; production default `VITE_DEMO_MODE=false` |
| MCP tests | `mcp_server/tests/` | 136 unit and stdio tests pass |
| Playwright walkthrough | `e2e/walkthrough.mjs` | Final report PASSED 236/236 checks with 43 screenshots; prior phase 64/64 is in `reviews/overseer-evaluation.md` |
| Deployment runbook | `docs/DEPLOYMENT.md` | Single-host production topology, loopback web port, TLS/HSTS edge, secrets and placeholder rejection, SMTP STARTTLS, Stripe webhook behavior, backups, rollback, and accepted caveats |
| Proposal and scope | `docs/PROPOSAL.md` and `docs/proposal.html` | Commercial estimates reframed around the delivered production-ready build and remaining launch/scale scope |

## Filing rules

1. Use lowercase-hyphen filenames. Prefer one report file per artifact type and append dated sections for reruns.
2. Start each report with: date, author role, task id, scope, environment recorded by service or URL only.
3. Record commands and real outcomes. Failures stay visible with reproduction steps.
4. Redact secrets before saving: no passwords, tokens, cookies, authorization headers, connection strings, pickup codes, or `.env` content.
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
