# Code review: auth, frontend, MCP, tests, docs

- Date: 2026-12-26
- Author role: Reviewer (`code-review` subagent)
- Task: T-03, T-04, T-07 review
- Scope: auth backend, frontend auth and pickup pass, MCP server and smoke script, tests, docs

## Summary

The reviewer found nine issues: one medium test-rerun defect, three medium backend rate-limit or proxy defects, three medium frontend/MCP/docs defects, and two low docs or coverage gaps. All nine were addressed or recorded as accepted local-demo risks, and the full verification suite was rerun. Verdict: accepted for the local prototype after fixes.

## Scope and environment

Local working tree on 2026-12-26; PostgreSQL 17 on `localhost:5434`; API and Vite run on loopback; no production deployment.

## Method or commands

- Read-only review of the working tree plus a live pytest rerun against `floorfinder_dummy_test`.
- Re-verified with `pytest` (44), MCP `pytest` (135), live MCP smoke (19/19), `npm run build`, Playwright walkthrough (64/64), and `docker compose config --quiet`.

## Results

| # | Severity | Finding | Resolution |
| --- | --- | --- | --- |
| 1 | Medium | Backend tests not re-runnable: fixed registration emails persisted in the test DB, so a second run failed with 409 | Fixed: autouse fixture deletes non-demo users before and after each test; suite rerun passes 44 |
| 2 | Medium | Per-IP rate limits collapsed behind Nginx/Vite; `X-Forwarded-For` ignored and append mode spoofable | Fixed: `TRUSTED_PROXY_IPS` allowlist, right-to-left resolver, Nginx overwrites with `$remote_addr`, Compose trusts bridge; tests added |
| 3 | Medium | Limiter never evicted stale keys and stored unbounded raw account keys | Fixed: SHA-256 account keys, 50,000 key bound with oldest-key eviction, periodic stale sweep; tests added |
| 4 | Low | Successful login cleared the shared IP bucket | Fixed: success releases only its own attempt from the IP key and clears account history only |
| 5 | Medium | MCP README used JSON against form-only login endpoint and cited a non-existent error string | Fixed: form-urlencoded curl example and accurate troubleshooting row |
| 6 | Medium | Pickup pass showed customer cancel/role-switch actions to retailer and admin sessions | Fixed: role-specific actions in `ReservationPage.tsx`; retailer/admin get workspace link and no cancel; e2e checks added for both roles |
| 7 | Low | `live_smoke.py` appended `/api` twice for a documented `/api` base URL and hard-coded lot id 4 | Fixed: reuses `normalize_api_base_url`, looks up Coastal Oak by name; live smoke run with `/api` base passes 19/19 |
| 8 | Low | Policy and config docs still claimed demo passwords were never documented; status docs stale | Fixed: policy wording reconciled with public demo-only README password; ICM docs synchronized to verified evidence |
| 9 | Low | Test gaps: cross-store confirm, register rate limit, inactive login, proxy IP, limiter eviction/concurrency | Fixed: tests added; backend suite 44 tests |

## Verified sound

- JWT and auth core, registration/login flows, RBAC ownership and store scoping, transaction locking and idempotent commission, dummy database setup script, frontend auth context and route guards, MCP read-only defaults and token redaction.
- `npm run build` passes; no browser console errors during the walkthrough.

## Findings or defects

All findings and resolutions are listed in the table above. No unresolved code defects remain for the local prototype. Accepted risks are tracked in [known-issues.md](../../07-memory/known-issues.md).

## Evidence and links

- [security-review.md](security-review.md)
- [overseer-evaluation.md](overseer-evaluation.md)
- [current-state.md](../../07-memory/current-state.md)
- [e2e-report.md](../walkthrough/e2e-report.md)
- [mcp-integration-report.md](../walkthrough/mcp-integration-report.md)
- Tests: `backend/tests/`, `mcp_server/tests/`, `e2e/walkthrough.mjs`

## Open items and next actions

- Keep production backlog items from the security review in scope for pilot planning.
- Update tests alongside future API, MCP, or schema changes.

## Redaction check

No secrets included. No tokens or credentials are recorded.
