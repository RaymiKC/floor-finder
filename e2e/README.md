# FloorFinder Playwright walkthrough (production flows)

Automated end-to-end walkthrough of the production-ready FloorFinder app against a real API, local dummy PostgreSQL data, and a production-UI Vite build (`VITE_DEMO_MODE=false`).

```powershell
cd e2e
npm install
npm run walkthrough
```

Verified 2026-12-27 (report generated 2026-12-27T02:21:47.344Z): **290/290 checks passed**, 0 unexpected browser console or page errors, 45 screenshots, Chrome 159 via `playwright-core`, duration 143.2 s.

## What the script does

1. Requires ports 8000, 5173 and 5174 to be free, then starts a fresh FastAPI API (`ENVIRONMENT=development`, `PAYMENTS_PROVIDER=manual`, `SEED_DEMO_DATA=true`) and a fresh Vite server (`VITE_DEMO_MODE=false`) so the in-memory login limiter starts clean. Existing listeners fail fast unless `FLOORFINDER_REUSE_SERVERS=1`.
2. Launches system Chrome through `playwright-core` (set `CHROME_PATH` if Chrome is elsewhere; set `WALKTHROUGH_HEADED=1` to watch).
3. Resets demo data through the admin-only API before the run and deactivates any `E2E` test lots.
4. Walks production flows page by page:
   - Public home and search validation, offers list, lowest-total badge, sorting, offer detail, store directory and filter, store detail, how-it-works, for-stores, FAQ, contact, terms, privacy.
   - Production login without demo chrome, wrong-password generic error, customer registration, HttpOnly `ff_refresh` cookie, reload session restore, and no token in localStorage or sessionStorage.
   - Account settings, My reservations, manual-provider reservation, pickup code and QR on the pickup pass, confirmation copy, and account list.
   - Retailer assigned-store scope, active hold, reservation view hiding the pickup code, held-stock protection on stock edit and deactivate, wrong and correct pickup code confirmation, completed state, new lot form (validation, create, edit, stock, sold out, deactivate), CSV import with one valid and one invalid row, and cleanup deactivation.
   - Admin overview metrics, idempotent repeat pickup confirmation, Stores, Accounts and Ledger tabs, CSV export download, and refund control checks.
   - Platform settings (platform administrator only): Payments, Reservation holds, Email notifications, Rate limits and logging, degraded-safe warning/ignored-secret handling, and audit history fields; updates `reservation_hold_minutes` 30 -> 45 and `login_max_attempts` 5 -> 7, checks toast, override tag, audit rows and API GET; sets a synthetic SMTP secret, verifies it never appears in the DOM, PATCH or GET responses, then clears it; checks Stripe secret configured/not-configured state; creates a non-platform admin and verifies 403 and tab fallback; restores hold minutes to 30 and login attempts to 5 (clear-on-env). Captured in `desktop-27-platform-settings.png` and `mobile-390-12-platform-settings.png`.
   - Forgot-password generic response and validation, plus reset-password missing and invalid token states.
   - Demo-mode pass on a second Vite server (`VITE_DEMO_MODE=true`, port 5174) verifying the role switcher, demo guide, demo role cards and admin reset control.
   - Mobile checks at 390x844 and 360x800 across guest, customer, retailer and admin routes (including `/admin?tab=settings`): no horizontal overflow, 44px tap targets on key screens, drawer open and Escape close with focus return, customer bottom navigation, sticky mobile actions on offer detail and reservation, and mobile ledger cards.
5. Removes its temporary CSV, stops every server and browser process it started in a `finally` block (including on failure), and verifies its own ports are free.
6. Writes `e2e-report.md`, `e2e-report.json` and screenshots under `ai_support_docs/09-artifacts/walkthrough/`. Old walkthrough PNGs in that folder are cleared at the start of each run.

## Prerequisites

- Dummy PostgreSQL database reachable through `backend/.env` (or `DATABASE_URL`) and freshly migrated/seeded.
- `backend/.venv` installed from `backend/requirements-dev.txt`.
- `frontend/node_modules` installed (`npm install`), Playwright-core installed in `e2e`.

## Environment overrides

| Variable | Default | Purpose |
| --- | --- | --- |
| `FLOORFINDER_WEB_URL` | `http://127.0.0.1:5173` | Production-UI frontend URL |
| `FLOORFINDER_API_URL` | `http://127.0.0.1:8000` | API origin |
| `FLOORFINDER_DEMO_WEB_PORT` | `5174` | Port for the demo-mode Vite pass |
| `FLOORFINDER_DEMO_WEB_URL` | `http://127.0.0.1:5174` | Demo-mode frontend URL |
| `FLOORFINDER_DEMO_PASSWORD` | `DEMO_USER_PASSWORD` in `backend/.env`, else public README default | Demo account password (never logged) |
| `FLOORFINDER_REUSE_SERVERS` | unset | Set to `1` to reuse an existing API or web server instead of starting fresh |
| `CHROME_PATH` | auto-detected Chrome/Edge | Browser executable |
| `WALKTHROUGH_HEADED` | unset | Set to `1` to show the browser |

The demo Vite server is started with `--bypass-lock` because Vite 8 otherwise refuses a second dev server for the same project.

## Data cleanup

- Test lots created by the walkthrough (`E2E ...` names/SKUs) are deactivated before the run ends, and a best-effort API cleanup runs on failure.
- The admin-only API demo reset restores seed stock, clears reservations, resets the next reference to `FF-10245`, and zeroes commission metrics.
- Demo reset does not delete registered validation customers or soft-deleted non-seed lots. The walkthrough reports its inactive test lots as a known residual and leaves them hidden from shopper search.
- Platform settings are restored to the seeded defaults (30 hold minutes, 5 login attempts) and the synthetic SMTP secret override is cleared. Setting a non-secret field back to its environment default clears the stored override and records a `cleared` audit row, so the panel no longer keeps stale `Saved in panel` markers. The validation non-platform admin account is suspended after the run. The platform settings audit history keeps the update and clear entries during the run; the local dummy DB was reset clean after the final run (0 `platform_settings` rows, 0 `platform_setting_audit` rows).
- The synthetic SMTP fixture and validation passwords live only in the local script fixtures and are never written to reports or guides.
- The report notes expected browser non-2xx responses (guest `/api/auth/refresh` 401, wrong-password 401, invalid pickup code 404, invalid reset token 400) separately from the zero console-error assertion. Non-platform admin 403 checks for `/api/admin/platform-settings` are API-level checks in the run.

## Outputs

```text
ai_support_docs/09-artifacts/walkthrough/
  e2e-report.md
  e2e-report.json
  screenshots/        (45 PNG files: desktop production, demo-mode pass, mobile 390 and 360)
```

Guide: [walkthrough-guide.md](../ai_support_docs/09-artifacts/walkthrough/walkthrough-guide.md) and [walkthrough-guide-admin-and-api.md](../ai_support_docs/09-artifacts/walkthrough/walkthrough-guide-admin-and-api.md).
