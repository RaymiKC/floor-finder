# Skill: Playwright walkthrough

## When to load

- Running or designing the page-by-page and function-by-function browser walkthrough.
- Writing or updating Playwright tests for public, customer, retailer, admin, auth, or payment-state flows.
- Capturing screenshots, traces, or network evidence for an artifact.

## Status

- `verified` 2026-12-27 UTC: production-flow walkthrough PASSED 290/290 checks with 0 unexpected console/page errors and 45 screenshots in [e2e-report.md](../09-artifacts/walkthrough/e2e-report.md) (generated 2026-12-27T02:21:47.344Z, Chrome 159, 143.2 s), including `desktop-27-platform-settings.png` and `mobile-390-12-platform-settings.png`. Live MCP smoke PASSED 19/19 in [mcp-integration-report.md](../09-artifacts/walkthrough/mcp-integration-report.md).
- The report covers the production UI (`VITE_DEMO_MODE=false`) and a demo-mode pass (`VITE_DEMO_MODE=true`), launches API and web servers, drives system Chrome via `playwright-core`, and writes desktop and mobile screenshots under `09-artifacts/walkthrough/screenshots/`.
- Prior phase: `e2e/walkthrough.mjs` recorded 64/64 checks in [overseer-evaluation.md](../09-artifacts/reviews/overseer-evaluation.md) and the archived phase board.

## Rules

- Walk every page and function, not only the happy path. For each page record: URL, role, steps, expected result, actual result, pass or fail, screenshot path.
- Use demo accounts by email and role only in demo mode. Password defaults to the public demo-only value in `README.md` and can be overridden with `FLOORFINDER_DEMO_PASSWORD`. Never write real passwords, tokens, reset links, or pickup codes into reports or screenshots.
- Run the production UI pass with `VITE_DEMO_MODE=false` to assert demo chrome is absent, and a separate demo-mode pass with `VITE_DEMO_MODE=true` to verify demo guidance and admin reset.
- Reset demo data through the admin-only reset (admin signs out after reset) or begin from a verified seeded state. Deactivate or clean test lots; reset does not delete registered test customers or non-seed lots.
- Cover at least:
  - Auth: login as customer, retailer, admin; invalid login; registration; refresh cookie attributes; no access token in `localStorage` or `sessionStorage`; reload restores session; logout; protected route redirect; wrong-role screen; forgot/reset password states.
  - Public: search defaults, offers, offer detail, store directory and store detail, how-it-works, for-stores, FAQ, contact, terms, privacy.
  - Customer: account profile, reserve 22 boxes, pickup pass `FF-10245` with pickup code, QR, manual "Deposit due in store" state, My reservations filters, cancellation.
  - Retailer: assigned store, `30 on hand / 22 held / 8 available`, hold protection, sold out, pickup code redacted from retailer views, wrong pickup code rejected, correct pickup code completes sale to `8 / 0 / 8`, lot create/edit/deactivate, CSV import.
  - Admin: production chrome without demo controls, overview metrics, `$2,200` sale and `$110` commission once, repeat confirmation idempotent, Stores, Accounts (platform badge and checkbox), Ledger filters and CSV export. Platform admin: Platform settings tab, write-only secret states, clear override, audit history, save validation; regular admin cannot see tab or call settings (403).
  - Demo mode: demo accounts, role switcher, demo guide with pickup-code copy, admin reset control.
  - Responsive: 390x844 and 360x800 for guest, customer, retailer, admin; drawer Escape; sticky actions; 44 px targets; no horizontal overflow.
- Capture console errors, failed network requests, and non-2xx responses. Record expected 401, 403, 404, and 400 responses where designed.
- Artifacts live under `09-artifacts/` in lowercase-hyphen folders: guide, e2e report, JSON report, and screenshots. Add traces or videos only when produced.
- Redact tokens, cookies, authorization headers, passwords, pickup codes, reset links, and database connection strings from reports and media.
- A failing step is reported as failed with reproduction detail. Never mark pass without evidence.

## Checklist

- [x] Environment recorded by URL and service names, not credentials.
- [x] Demo data reset before the run; test lots cleaned after.
- [x] Production UI and demo-mode gating covered.
- [x] Login, public, customer, retailer, and admin flows covered.
- [x] Every page and primary function has expected vs actual with evidence in the report.
- [x] Console and network errors captured.
- [x] Stable passing run PASSED 290/290 recorded in `e2e-report.md`; task board update remains Overseer-owned.
- [x] Full 45-screenshot set written under `09-artifacts/walkthrough/screenshots/`.
- [x] Screenshots and report written to `09-artifacts/walkthrough/`.
- [x] No secret values, access tokens, pickup codes, or reset links in artifacts or report.
- [x] Platform settings browser coverage and screenshots (`desktop-27-platform-settings.png`, `mobile-390-12-platform-settings.png`) verified in the 290/290 run. Add step-up re-auth coverage if KI-049 is implemented.
- [ ] Task board and current state updated with final result (Overseer owns).

## Key files

- Procedure: [walkthrough-validation.md](../06-workflows/walkthrough-validation.md).
- Fact sources: [product-overview.md](../04-project-context/product-overview.md), [demo-data.md](../04-project-context/demo-data.md), [business-rules.md](../04-project-context/business-rules.md), [api-contract.md](../05-architecture/api-contract.md).
- Output routing: [09-artifacts/README.md](../09-artifacts/README.md).
- Evidence: [walkthrough-guide.md](../09-artifacts/walkthrough/walkthrough-guide.md), [e2e-report.md](../09-artifacts/walkthrough/e2e-report.md), [mcp-integration-report.md](../09-artifacts/walkthrough/mcp-integration-report.md).
- App routes and UI: `frontend/src/App.tsx`, `frontend/src/pages/`, `frontend/src/components/AppShell.tsx`; script `e2e/walkthrough.mjs`.
