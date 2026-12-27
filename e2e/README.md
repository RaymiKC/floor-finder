# FloorFinder Playwright walkthrough

Automated page-by-page walkthrough of the authenticated FloorFinder prototype.

```powershell
cd e2e
npm install
npm run walkthrough
```

The script:

1. Launches the FastAPI backend (if port 8000 is not already serving) and the Vite frontend (if port 5173 is not already serving).
2. Launches system Chrome through `playwright-core` (set `CHROME_PATH` if Chrome is elsewhere; set `WALKTHROUGH_HEADED=1` to watch).
3. Walks through every page and function: public search, sorting, guest reserve prompt, login and failed-login handling, reservation, retailer stock editing and held-stock protection, role-specific pickup-pass actions for retailer and admin, sold-out, QR scan confirmation, admin referral metrics, idempotent re-confirmation, admin-only reset, customer registration, role guard, Swagger OAuth2 usage, and a complete mobile pass.
4. Saves screenshots and `e2e-report.md` / `e2e-report.json` under `ai_support_docs/09-artifacts/walkthrough/`. Verified 2026-12-26: 64/64 checks passed with no browser console errors.
5. Stops only the services it started.

Prerequisites: the dummy PostgreSQL database is reachable through `backend/.env` (or `DATABASE_URL`), and `backend/.venv` is installed from `backend/requirements-dev.txt`.

Environment overrides:

| Variable | Default | Purpose |
| --- | --- | --- |
| `FLOORFINDER_WEB_URL` | `http://127.0.0.1:5173` | Frontend URL |
| `FLOORFINDER_API_URL` | `http://127.0.0.1:8000` | API origin |
| `FLOORFINDER_DEMO_PASSWORD` | `FloorFinder!Demo2026` | Demo account password |
| `CHROME_PATH` | auto-detected Chrome/Edge | Browser executable |
| `WALKTHROUGH_HEADED` | unset | Set to `1` to show the browser |

The report and screenshots are written to:

```text
ai_support_docs/09-artifacts/walkthrough/
  e2e-report.md
  e2e-report.json
  screenshots/
```
