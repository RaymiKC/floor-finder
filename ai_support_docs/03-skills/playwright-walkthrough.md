# Skill: Playwright walkthrough

## When to load

- Running or designing the page-by-page and function-by-function browser walkthrough.
- Writing or updating Playwright tests for customer, retailer, admin, or login flows.
- Capturing screenshots, traces, or network evidence for an artifact.

## Status

- `verified` 2026-12-26: `e2e/walkthrough.mjs` passes 64/64 checks with 0 browser console errors, launches API and Vite when ports are free, drives system Chrome via `playwright-core`, and writes reports plus 26 screenshots under `09-artifacts/walkthrough/`.

## Rules

- Walk every page and function, not only the happy path. For each page record: URL, role, steps, expected result, actual result, pass or fail, screenshot path.
- Use demo accounts by email and role. Password defaults to the public demo-only value in `README.md` and can be overridden with `FLOORFINDER_DEMO_PASSWORD`. Never write real passwords or tokens into reports or screenshots.
- Reset demo data through the admin-only reset (admin signs out after reset) or begin from a verified seeded state. Confirm demo identities in [demo-data.md](../04-project-context/demo-data.md).
- Cover at least:
  - Auth: login as customer, retailer, admin; invalid login; role-switch login; registration; protected route redirect; wrong-role screen; logout; role-specific pickup-pass actions.
  - Customer: meta defaults, search Mississauga / engineered hardwood / 500 / 10%, offers list, offer detail quote, reserve 22 boxes, pickup pass `FF-10245`, QR, cancellation.
  - Retailer: assigned store, inventory `30 on hand / 22 held / 8 available`, edit quantity protection, sold out protection, QR scan simulation, confirm sale to `8 / 0 / 8`.
  - Admin: referral reserved to completed, $2,200 sale, $110 commission earned once, repeated confirm no change, admin-only reset.
  - Swagger: OAuth2 authorize and Execute against a protected endpoint; never screenshot the Curl block with the bearer token.
  - Responsive: desktop and mobile layouts for primary screens with no horizontal overflow.
- Capture console errors, failed network requests, and non-2xx responses. Record expected 401 and 403 responses where designed.
- Artifacts live under `09-artifacts/` in lowercase-hyphen folders: guide, e2e report, JSON report, and screenshots. Add traces or videos only when produced.
- Redact tokens, cookies, authorization headers, passwords, and database connection strings from reports and media.
- A failing step is reported as failed with reproduction detail. Never mark pass without evidence.

## Checklist

- [x] Environment recorded by URL and service names, not credentials.
- [x] Demo data reset before the run.
- [x] Login and each role flow covered.
- [x] Every page and primary function has expected vs actual with evidence.
- [x] Console and network errors captured.
- [x] Desktop and mobile checks done.
- [x] Screenshots and report written to `09-artifacts/walkthrough/`.
- [x] No secret values in artifacts or report.
- [x] Task board and current state updated with result.

## Key files

- Procedure: [06-workflows/walkthrough-validation.md](../06-workflows/walkthrough-validation.md).
- Fact sources: [product-overview.md](../04-project-context/product-overview.md), [demo-data.md](../04-project-context/demo-data.md), [business-rules.md](../04-project-context/business-rules.md), [api-contract.md](../05-architecture/api-contract.md).
- Output routing: [09-artifacts/README.md](../09-artifacts/README.md).
- Evidence: [walkthrough-guide.md](../09-artifacts/walkthrough/walkthrough-guide.md), [e2e-report.md](../09-artifacts/walkthrough/e2e-report.md).
- App routes and UI: `frontend/src/App.tsx`, `frontend/src/pages/`, `frontend/src/components/AppShell.tsx`; script `e2e/walkthrough.mjs`.
