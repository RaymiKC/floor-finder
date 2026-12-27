# Task board: production-ready FloorFinder

- Phase start: 2026-12-26
- Board owner: Overseer
- Status legend: pending, in progress, ready for review, blocked, done
- Inputs: [production-readiness-review.md](../../09-artifacts/reviews/production-readiness-review.md), [production-api-additions.md](../../05-architecture/production-api-additions.md), [current-state.md](../../07-memory/current-state.md)
- Goal: turn the local demo into a deployable production app with real payments, verified pickups, retailer and admin management, customer accounts, mobile-friendly UX, and production operations.

## Workstreams

| Id | Task | Owner role | Harness agent | Status | Write scope | Acceptance check |
| --- | --- | --- | --- | --- | --- | --- |
| W-01 | Mobile and friendly UX review of current app, plus design guidance for new pages | UI/UX designer | `ui-ux-designer` | done | `ai_support_docs/09-artifacts/reviews/ux-mobile-review.md` | Prioritized findings with concrete screens, mobile issues, and accessibility fixes |
| W-02 | Backend production build: models, migrations, payments, pickup codes, catalogue, admin, accounts, auth lifecycle, email, config, logging, health, backend tests | Builder | `general-purpose` | done | `backend/**`, `.env.example` | Backend tests pass; fresh migration works; API matches contract |
| W-03 | Frontend production build: auth refresh, account and reservation history, checkout and payment states, pickup code, retailer catalogue and import, admin management, public trust pages, mobile navigation and friendly UX | Builder | `general-purpose` | done | `frontend/**` | `npm run build` passes; pages match contract; mobile layout reviewed |
| W-04 | Production operations: production compose, non-root runtime expectations, CI workflow, deployment guide, production env template | Builder | `general-purpose` | done | `docker-compose.yml`, `docker-compose.prod.yml`, `.github/workflows/ci.yml`, `.env.production.example`, `docs/DEPLOYMENT.md` | Compose config valid; CI passes; runbook covers deploy, migrations, backup, secrets, Stripe webhook |
| W-05 | Automated browser coverage for production flows and mobile widths | Tester | `tester` | done | `e2e/**`, `ai_support_docs/09-artifacts/walkthrough/**` | Playwright passes desktop and 390 px mobile, including new flows |
| W-06 | Security review of auth, cookies, payments, webhook, pickup codes, CSV import, RBAC, admin controls, secrets, deployment config | Security specialist | `security-review` | done | `ai_support_docs/09-artifacts/reviews/security-review-v2.md` | No open critical or high findings; fixes verified |
| W-07 | Code review of all production changes | Reviewer | `code-review` | done | `ai_support_docs/09-artifacts/reviews/code-review-v2.md` | No blockers; should-fix items fixed or tracked |
| W-08 | Public docs and GitHub Pages refresh | Documentation specialist | `documentation-specialist` | done | `README.md`, `docs/**` | Site describes production app, screenshots updated, links valid |
| W-09 | Platform administrator settings panel: platform-admin role flag, migration `0002_platform_settings`, encrypted runtime overrides, audit history, admin API/UI, validation/normalization, fallback/degraded handling, backend tests | Builder | `general-purpose` | done | `backend/**`, `frontend/**`, `e2e/**` | Backend and MCP suites pass; frontend build passes; platform setting tests cover role guards, encryption, validation, fallback/degraded state and conflict handling |
| W-10 | Platform settings review remediation, browser walkthrough, documentation, memory and site refresh | Overseer with Security Specialist, Reviewer, Tester, Documentation Specialist | `security-review`, `code-review`, `tester`, `documentation-specialist` | done | `ai_support_docs/09-artifacts/reviews/**`, `ai_support_docs/09-artifacts/walkthrough/**`, docs, memory, site | Security review PASS with findings remediated; code review accepted with follow-ups resolved or tracked; e2e green with platform settings coverage; docs/site/memory match verified behavior |

## Dependencies

```text
W-01 -> W-03
W-02 -> W-03 (contract driven; frontend may build in parallel)
W-02, W-03 -> W-04 (compose and CI final checks)
W-02, W-03 -> W-05
W-02, W-03, W-04 -> W-06, W-07
W-01 to W-07 -> W-08
W-08 -> W-09
W-09 -> W-10
```

## Gate plan

| Task | Gate level | Required gates |
| --- | --- | --- |
| W-01 | Light | G1, G4, G6 |
| W-02, W-03, W-04 | Sensitive (auth, payments, deployment) | G1 to G7 |
| W-05 | Standard | G1 to G6 |
| W-06 | Sensitive | G7 |
| W-07 | Standard | G3, G5 |
| W-08 | Light | G1, G4, G6 |
| W-09 | Sensitive (platform-admin RBAC, secrets, runtime configuration) | G1 to G7 |
| W-10 | Standard | G1, G3, G4, G5, G6 |

## Overseer review log

| Date | Task | Reviewer | Verdict | Notes |
| --- | --- | --- | --- | --- |
| 2026-12-26 | W-01 | Overseer | accepted | UX review delivered at `09-artifacts/reviews/ux-mobile-review.md`; 199 lines, ASCII, prioritized P0/P1/P2 items and mobile acceptance checks |
| 2026-12-26 | W-02 | Overseer | ready for review | Backend production build delivered; backend suite independently rerun at 98 passed; local dummy DB reset, migrated with Alembic baseline, and reseeded (6 locations, 12 lots, 3 users); LOG_LEVEL wiring fixed by Overseer |
| 2026-12-26 | W-03 | Overseer | ready for review | Frontend production build delivered; `npm run build` independently verified; production default demo mode corrected to off in builds, demo kept only in Vite dev; mobile audit claimed zero overflow/tap-target violations across 32 routes |
| 2026-12-26 | W-04 | Overseer | ready for review | Production compose, CI, env template, and deployment runbook delivered; compose config valid with placeholder env; Overseer fixed production frontend demo build arg and nginx X-Forwarded-For chain |
| 2026-12-26 | W-06 | Overseer | accepted with fixes | Security review v2 found no critical/high issues; all three MEDIUM items (SMTP TLS verification, Stripe placeholder secrets, CSV formula injection) and LOW items (query-string log leak, webhook field validation, readiness disclosure) were fixed and re-verified by the security specialist; final verdict PASS |
| 2026-12-26 | W-07 | Overseer | accepted with follow-ups | Code review v2 found 2 blockers and 12 should-fix items; both Stripe webhook blockers (payment after cancel, stale session expiry) and should-fix S1-S8 were fixed with tests; S9 (Stripe calls in transactions) and S10 (synchronous SMTP) remain documented limitations; reviewer re-verified fixes and final verdict is accept with follow-ups (no blockers); remaining R1-R4 addressed by Overseer with tests |
| 2026-12-26 | W-05 | Overseer | accepted | Final Playwright run passed 236/236 checks with 0 unexpected console errors at 1440/390/360 px; 43 new screenshots; guides and e2e report refreshed; spawned servers stopped and ports free. Logout redirect race found by tester was fixed and the full run was green after the fix. |
| 2026-12-26 | W-02/W-03/W-04 | Overseer | accepted | Backend suite 106 passed; MCP 136 passed; fresh local DB Alembic migration + seed verified; frontend build passes; production and local compose configs valid; production demo-mode default fixed; nginx proxy/CSP/log hardening applied. |
| 2026-12-26 | W-08 | Overseer | accepted | README, DEPLOYMENT, ICM docs, memory, and GitHub Pages refreshed for production; site locally validated at 1440 and 390 px with 40 images loaded, 0 overflow, 0 console errors, 23 desktop/12 mobile gallery items, filters, lightbox, proposal tables; 700 doc links checked; 35 site screenshots. |
| 2026-12-27 | W-09 | Overseer | accepted | Platform settings backend 112 passed; MCP 136 passed; frontend production build passes; security review v3 PASS (3 LOW findings addressed: locked/re-validated updates, 422 input stripping, tightened bounds plus production CORS-origin rule; step-up re-auth tracked as KI-049); code review v3 accept with follow-ups, SF1-SF4 fixed and documented in `platform-settings-remediation.md`; local dummy DB reset through `0002_platform_settings` with 6 locations, 12 lots, 3 users, 0 reservations, 0 platform rows. |
| 2026-12-27 | W-05/W-10 | Overseer | accepted | Playwright production walkthrough PASSED 290/290 checks, 0 unexpected console/page errors, 45 screenshots, Chrome 159, duration 143.2 s; platform settings desktop/mobile screenshots added to `docs/screenshots` and site gallery (37 curated files: 24 desktop, 13 mobile); docs, README, DEPLOYMENT, ADR-0007, known-issues, walkthrough guides, database report, and site updated and link-checked. |
| 2026-12-27 | W-10 | Overseer | accepted | Release commit `7fcff82` pushed to `main`; CI run `52045057404` success (backend, MCP, frontend build, compose validation); Pages run `52045057407` success; live site HTTP 200 with platform settings content and screenshots. |

## Escalation notes

- No real Stripe or SMTP credentials exist in the workspace. Production config must fail closed; local and test runs use `PAYMENTS_PROVIDER=manual` and logged email.
- Store photos remain URLs in this release; object storage upload is a follow-up.
- Shared rate limiting for multi-instance deployments is documented as a follow-up; in-memory limiter must remain atomic and bounded.
- Keep existing business math and demo behaviour where still useful, but production flows must not depend on demo data.
