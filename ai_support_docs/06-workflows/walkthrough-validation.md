# Workflow: walkthrough validation

Use to run and record the Playwright page-by-page and function-by-function walkthrough. Skill detail: [playwright-walkthrough.md](../03-skills/playwright-walkthrough.md). Status of this workstream: `verified` 2026-12-26 (`e2e/walkthrough.mjs`, 64/64 checks, reports and 26 screenshots under `09-artifacts/walkthrough/`).

## Inputs

- Running stack: API, web app, and database. Record URLs, not credentials.
- Demo accounts by email and role from [demo-data.md](../04-project-context/demo-data.md). Passwords provided securely at runtime, never written into scripts or artifacts.
- Expected behavior from [business-rules.md](../04-project-context/business-rules.md) and [api-contract.md](../05-architecture/api-contract.md).
- Tester role: [tester.md](../02-agents/tester.md).

## Steps

### 1. Prepare

- [ ] Confirm services are healthy. Check `/api/health` and the web URL.
- [ ] Confirm which auth state is active: login-based or pre-auth demo switcher. Record it in the report.
- [ ] Reset demo data through the admin-only reset (admin signs out after reset) or start from a verified seeded state.
- [ ] Confirm Playwright is installed for the run without adding unapproved dependencies to shipped manifests.

### 2. Walk pages and functions

Cover every page and every function, and record expected vs actual:

- [ ] Auth: login as customer, retailer, admin; invalid password; role-switch login; registration; logout; protected route redirect; role-restricted navigation; role-specific pickup-pass actions; 401 and 403 handling.
- [ ] Customer search: defaults Mississauga, Engineered hardwood, 500 sq ft, 10 percent waste; sort options; validation.
- [ ] Offers: three covering lots at baseline, Natural Oak lowest at $2,200; open offer detail.
- [ ] Offer detail and reserve: breakdown, 22 boxes, deposit $110, balance $2,090; reserve; pickup pass `FF-10245` with QR; cancel.
- [ ] Retailer: store view, `30 on hand / 22 held / 8 available`; edit quantity below 22 rejected; mark sold out protects hold; simulate QR scan; confirm sale; `8 / 0 / 8`; cross-store access blocked with auth.
- [ ] Admin: referral moves Reserved to Completed; $2,200 sale; $110 commission earned once; repeat confirm no change; admin-only reset; cancelled reservation shows void commission.
- [ ] Responsive: mobile and desktop widths for primary screens.
- [ ] Console and network: capture errors and non-2xx responses; distinguish expected 401 or 403 from failures.

### 3. Capture evidence

- [ ] Save screenshots, traces, or videos under `09-artifacts/` in lowercase-hyphen folders.
- [ ] Record page URL, role, steps, expected, actual, pass or fail, and artifact path.
- [ ] Redact tokens, cookies, authorization headers, passwords, and connection strings from all artifacts and reports.
- [ ] Never edit a screenshot to hide a failure. Re-capture or report the failure.

### 4. Report and update ICM (Definition of Done)

- [ ] Write the report under `09-artifacts/walkthrough/` (`walkthrough-guide.md`, `walkthrough-guide-admin-and-api.md`, `e2e-report.md`, `e2e-report.json`) using the headings from [review-template.md](../10-templates/review-template.md) or a clear pass/fail table.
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
- No secret values appear in artifacts.
- Report is linked and state reflects only verified results.

## Links

- Gate: G3 Test gate and G6 Docs gate in [quality-gates.md](../01-orchestration/quality-gates.md).
- Artifact routing: [09-artifacts/README.md](../09-artifacts/README.md).
