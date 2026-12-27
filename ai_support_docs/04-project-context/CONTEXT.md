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

- `verified` 2026-12-26: the prototype, authentication and demo accounts, dummy database, MCP server, and Playwright walkthrough are built and validated (44 backend tests, 135 MCP tests, 19 live MCP checks, 64 Playwright checks).
- Production deployment hardening is `planned` and tracked in [known-issues.md](../07-memory/known-issues.md) and the backlog.
- Current state and gaps: [07-memory/current-state.md](../07-memory/current-state.md).
