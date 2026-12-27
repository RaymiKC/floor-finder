# Platform settings review remediation (v3)

Date: 2026-12-27 (UTC)  
Owner: Overseer  
Scope: [security-review-v3-platform-settings.md](security-review-v3-platform-settings.md), [code-review-v3-platform-settings.md](code-review-v3-platform-settings.md)

## Security review v3

Final reviewer verdict: **PASS**, no must-fix findings. All three LOW findings were addressed in code and tests, with step-up re-authentication tracked as an accepted follow-up.

| # | Severity | Finding | Remediation | Evidence |
| --- | --- | --- | --- | --- |
| 1 | LOW (7/10) | Concurrent PATCHes can persist/live-apply an invalid combination | PATCH is serialized with `_UPDATE_LOCK`; after commit the effective settings are reloaded and re-validated against `validate_security_settings` | `backend/app/platform_settings_service.py`, backend suite |
| 2 | LOW (8/10) | Over-limit secrets echoed in 422 validation responses | Global `RequestValidationError` handler strips `input` from validation errors and returns `{detail:[{loc,msg,type}], code:"validation_error"}` | `backend/app/main.py`, `test_platform_settings_validation_and_reload` |
| 3 | LOW (8/10) | Platform admin can weaken limits/repoint URLs/replace webhook without step-up confirmation | Rate-limit bounds tightened (login 1-50, IP 1-500, windows 60-86400, register/reset 1-100); production/staging `frontend_url` must match an allowed CORS origin; step-up re-auth remains an accepted follow-up (KI-049) | `backend/app/schemas.py`, `backend/app/platform_settings_service.py`, `docs/DEPLOYMENT.md`, `ADR-0007` |

## Code review v3 should-fix items

Final reviewer verdict: **accept with follow-ups** (0 blockers). All four should-fix items are resolved; remaining nits are documented as accepted invariants or follow-ups.

| Item | Finding | Remediation |
| --- | --- | --- |
| SF1 | Whole-set fallback on an unreadable row misreported `overridden_keys` and allowed misleading PATCHes | `ignored_keys` is exposed in `PlatformSettingsOut`; GET derives `overridden_keys` and secret `overridden` flags from applied runtime keys; PATCH returns `409 platform_settings_degraded` unless the request repairs/clears every ignored key; UI shows a degraded warning, ignored secret status, clear controls, and blocks save until ignored secrets are re-entered or cleared; corrupt-row and degraded tests added |
| SF2 | `get_settings()` lru cache could keep stale settings across a concurrent override change | Settings cache reads, writes, and invalidation are protected by a lock; `cache_clear` compatibility wrapper retained |
| SF3 | Input normalization/validation inconsistent | `PlatformSettingsUpdate` uses `extra="forbid"`; shared secret trimming/blank handling; `frontend_url` rejects whitespace/newlines and strips trailing slashes; env comparisons normalize provider case, URL trailing slash, log-level case, text whitespace, and numeric types; frontend trims comparison values, treats whitespace-only secrets as clean, and preserves unsaved non-secret edits on secret clear |
| SF4 | Contract, runbook, and ADR drift | Updated `production-api-additions.md`, `docs/DEPLOYMENT.md`, and `ADR-0007` for tightened ranges, `platform_admin_protected`, `platform_settings_degraded`, `ignored_keys`, clear-on-env behavior, production CORS-origin rule, migration active-admin backfill, and lock-protected cache; remaining docs/site counts refreshed after final e2e |

## Remaining follow-ups

- Step-up re-authentication for sensitive platform settings changes (KI-049).
- Shared reload/restart automation for multi-instance runtime overrides (KI-043).
- Separate settings encryption key or rotation workflow for provider secrets (KI-044).
- Optional general admin audit log (KI-045).

## Verification

See the task board and `ai_support_docs/07-memory/current-state.md` for final backend, MCP, frontend build, and Playwright walkthrough evidence.
