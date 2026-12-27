# 04 Project context (L1 context)

Stable facts about FloorFinder: what it is, how the business works, the sample data, and shared vocabulary. Read the specific file you need; do not load the whole folder for every task.

## Files

- [product-overview.md](product-overview.md): product purpose, users, delivered prototype, current phase, out of scope.
- [business-rules.md](business-rules.md): canonical pricing, stock, reservation, commission, and reset rules.
- [demo-data.md](demo-data.md): seed stores, lots, prices, stock, sample flow, demo accounts (demo-only README password).
- [glossary.md](glossary.md): shared terms for product, data, and ICM.

## Load when

| Need | File |
| --- | --- |
| Explain the product or scope | `product-overview.md` |
| Change or test pricing, stock, reservation, commission | `business-rules.md` |
| Write tests, walkthroughs, or seed changes | `demo-data.md` |
| Unfamiliar term or naming | `glossary.md` |

## Ownership

- `business-rules.md` is the single source of truth for business math and state transitions. Code must match it; docs must link to it.
- `demo-data.md` summarizes `backend/app/seed_data.py`. The seed file is authoritative for exact values.
- API behavior is owned by [05-architecture/api-contract.md](../05-architecture/api-contract.md). Auth rules are owned by [00-governance/security-policy.md](../00-governance/security-policy.md).

## Status

- `verified` 2026-12-27 UTC: production feature set plus platform administrator settings is implemented and covered by 112 backend tests (including `test_platform_settings.py` corrupt-row fallback/degraded and `conflicting_update` cases), 136 MCP tests, frontend production build, production Playwright e2e PASSED 290/290 with 0 unexpected console/page errors and 45 screenshots, live MCP smoke PASSED 19/19, Alembic migrations `0001_initial_schema`/`0002_platform_settings` (active existing admins promoted only), local dummy database clean reset through `0002_platform_settings` (0 platform settings rows, 0 audit rows, demo admin platform admin), and compose config validation.
- Reviews: security review v2 final verdict PASS and code review v2 accept with follow-ups cover the production baseline; platform settings security review v3 final verdict PASS (3 LOW findings addressed) and code review v3 accept with follow-ups and no blockers (SF1-SF4 fixed; [platform-settings-remediation.md](../09-artifacts/reviews/platform-settings-remediation.md)); step-up re-auth accepted follow-up KI-049 ([ADR-0007](../05-architecture/decisions/ADR-0007-platform-settings.md), [known-issues.md](../07-memory/known-issues.md)). The GitHub Pages site, `docs/DEPLOYMENT.md`, source docs, ICM docs, and 37 curated production screenshots are refreshed including platform settings desktop and mobile.
- Accepted limitations and follow-ups: [known-issues.md](../07-memory/known-issues.md). Current state (Overseer-owned): [07-memory/current-state.md](../07-memory/current-state.md).
