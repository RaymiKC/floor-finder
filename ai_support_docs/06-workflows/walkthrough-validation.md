# Workflow: walkthrough validation

Use to run and record the Playwright page-by-page and function-by-function walkthrough. Skill detail: [playwright-walkthrough.md](../03-skills/playwright-walkthrough.md).

Status of this workstream: production-flow report at [e2e-report.md](../09-artifacts/walkthrough/e2e-report.md) recorded PASSED 290/290 checks with 0 unexpected console/page errors and 45 screenshots (production and demo-mode runs, including platform settings desktop/mobile), and live MCP smoke PASSED 19/19 in [mcp-integration-report.md](../09-artifacts/walkthrough/mcp-integration-report.md). The prior phase recorded 64/64 checks in [overseer-evaluation.md](../09-artifacts/reviews/overseer-evaluation.md) and the archived phase board. Task board and `current-state.md` updates remain Overseer-owned.

## Inputs

- Running stack: API, web app, and database. Record URLs, not credentials.
- Demo accounts by email and role from [demo-data.md](../04-project-context/demo-data.md). Passwords provided securely at runtime, never written into scripts or artifacts.
- Expected behavior from [business-rules.md](../04-project-context/business-rules.md), [api-contract.md](../05-architecture/api-contract.md), [production-api-additions.md](../05-architecture/production-api-additions.md), and the production readiness review.
- Tester role: [tester.md](../02-agents/tester.md).

## Steps

### 1. Prepare

- [ ] Confirm services are healthy. Check `/api/health` and `/api/ready` and the web URL.
- [ ] Run with the production UI build default (`VITE_DEMO_MODE=false`) and, in a separate pass or server, demo mode (`VITE_DEMO_MODE=true`) to verify demo chrome is gated. Record which mode each check uses.
- [ ] Confirm the API is in development or test with `PAYMENTS_PROVIDER=manual` for local flows, or record Stripe test-mode configuration if a Stripe pass is run.
- [ ] Reset demo data through the admin-only reset (admin signs out after reset) or start from a verified seeded state. Remember reset restores seeded stock and clears reservations but does not delete registered test customers or non-seed lots; deactivate or clean test lots.
- [ ] Confirm Playwright is installed for the run without adding unapproved dependencies to shipped manifests.

### 2. Walk pages and functions

Cover every page and every function, and record expected vs actual:

- [ ] Public chrome: search landing defaults, header Sign in, no demo switcher or demo guide in production mode, validation, search results, sorting, offer detail, sticky mobile action.
- [ ] Public pages: `/stores` directory and city filter, `/stores/:slug` active lots and pickup details, `/how-it-works`, `/for-stores`, `/faq`, `/contact`, `/terms`, `/privacy`.
- [ ] Auth: login and wrong password; registration; refresh cookie attributes (`HttpOnly`, `SameSite=Lax`, path `/api/auth`, non-secure in local development); no access token in `localStorage` or `sessionStorage`; reload restores session through `/api/auth/refresh`; logout; protected route redirect; role guards; forgot-password generic response; reset-password invalid-token state.
- [ ] Customer: account profile save; reserve 22 boxes at Natural Oak `$2,200` total, `$110` deposit, `$2,090` balance; pickup pass `FF-10245` with 8-character pickup code, QR, manual "Deposit due in store" state; My reservations filters and actions; cancellation.
- [ ] Retailer: assigned store only; active hold `30 on hand / 22 held / 8 available`; pickup code hidden from retailer views; edit below held rejected; deactivate blocked by active holds; wrong pickup code rejected; correct pickup code completes sale to `8 / 0 / 8`; create/edit/stock/sold-out/deactivate test lot; CSV import valid and invalid rows; store profile tab.
- [ ] Admin: production workspace hides demo chrome; Overview metrics; completed `$2,200` sale with `$110` earned commission; idempotent repeat confirmation leaves values unchanged; Stores and Accounts tabs (platform badge/checkbox); Ledger filters and CSV export (formula-safe); refund action only for paid Stripe holds.
- [ ] Platform settings (platform-admin-only): Platform settings tab visible only to platform admins; regular admin gets 403 from API and cannot see tab and cannot edit platform-admin accounts (`403 platform_admin_protected`); write-only secret configured/overridden states never reveal values; clear override and clear-on-env work; degraded fallback shows `ignored_keys` and blocks save (`409 platform_settings_degraded`) until repaired or cleared; audit rows show key/action/actor/time without values; invalid configuration and production CORS-origin mismatch rejected; validation errors strip submitted secrets; save applies in-process.
- [ ] Demo-mode pass (`VITE_DEMO_MODE=true`): demo accounts, role switcher, demo guide with pickup-code copy, admin reset control.
- [ ] Responsive: 390x844 and 360x800 for guest, customer, retailer, and admin routes; drawer Escape handling; sticky actions; 44 px targets; no horizontal overflow.
- [ ] Console and network: capture errors and non-2xx responses; distinguish expected 401, 403, 404, and 400 responses from failures.

### 3. Capture evidence

- [ ] Save screenshots, traces, or videos under `09-artifacts/` in lowercase-hyphen folders.
- [ ] Record page URL, role, steps, expected, actual, pass or fail, and artifact path.
- [ ] Redact tokens, cookies, authorization headers, passwords, pickup codes, reset links, and connection strings from all artifacts and reports.
- [ ] Never edit a screenshot to hide a failure. Re-capture or report the failure.

### 4. Report and update ICM (Definition of Done)

- [ ] Write the report under `09-artifacts/walkthrough/` (`e2e-report.md`, `e2e-report.json`; refresh guide files when flows change) using the headings from [review-template.md](../10-templates/review-template.md) or a clear pass/fail table.
- [ ] Link the report in [09-artifacts/README.md](../09-artifacts/README.md) and the task board.
- [ ] File defects in [known-issues.md](../07-memory/known-issues.md) or the backlog with repro steps.
- [ ] Update [current-state.md](../07-memory/current-state.md) with verified results only.
- [ ] Run [icm-maintenance.md](icm-maintenance.md) if docs changed.

## Outputs

- Walkthrough report with per-page and per-function results.
- Artifacts and defect list.
- Updated state and artifact index.

## Done when

- Every page and function in scope has expected vs actual and evidence.
- Failures have reproduction steps and severity.
- No secret values, access tokens, pickup codes, or reset links appear in artifacts.
- Report is linked and state reflects only verified results.

## Links

- Gate: G3 Test gate and G6 Docs gate in [quality-gates.md](../01-orchestration/quality-gates.md).
- Artifact routing: [09-artifacts/README.md](../09-artifacts/README.md).
- Current report: [e2e-report.md](../09-artifacts/walkthrough/e2e-report.md).
- Skill: [playwright-walkthrough.md](../03-skills/playwright-walkthrough.md).
