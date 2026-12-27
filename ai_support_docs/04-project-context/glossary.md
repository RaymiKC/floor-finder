# Glossary

Shared vocabulary for FloorFinder docs, UI copy, tests, and agent reports. Use these terms consistently.

## Product and domain

| Term | Meaning |
| --- | --- |
| FloorFinder | Marketplace web app where shoppers reserve local flooring stock and stores honour holds at pickup |
| Store | A participating store location (`store_locations`), with slug, address, phone, optional description and hours, and active state |
| Store directory | Public page listing active stores with city filter and active lot counts |
| Lot | One store's stock of one flooring product, with price per sq ft, box coverage, optional SKU and description, active state, and on-hand boxes |
| Offer | A lot quoted for a specific project area and waste allowance |
| Offer summary | Lot, store, price, stock counts, description, SKU, and active state without project-specific totals |
| Offer quote | Offer summary plus required boxes, sqft with waste, total, deposit, balance, and flags |
| Box coverage | Square feet covered by one box, 25 sq ft in sample data |
| Waste allowance | Extra percent added to area for cuts and mistakes, 0 to 50 percent allowed, 0 to 20 offered in UI |
| Required boxes | `max(1, ceil(area * (1 + waste/100) / box coverage))` |
| Whole-box total | Required boxes times box coverage times price per sq ft, in CAD before tax |
| Deposit | 5 percent of whole-box total, rounded half-up to cents. Paid online through Stripe Checkout in Stripe mode, or collected in store in manual mode |
| Balance | Whole-box total minus deposit, paid in store at pickup |
| Pickup pass | Reservation view with reference, pickup code, QR code, store, totals, status, and payment status |
| Reference | Unique reservation code in the form `FF-<number>`, starting `FF-10245` |
| Pickup code | Random unique 8-character code from an unambiguous uppercase alphabet (no I, O, 0, 1) shown to the customer and admin; hidden from retailers; required to confirm pickup |
| QR payload | Payload encoded in the pickup QR code: `floorfinder-pickup:<reference>:<pickup_code>` |
| Pickup confirmation | Retailer action by pickup code (or reference plus code) that completes a reserved, paid or in-store-deposit sale at the retailer's store |
| Pending payment | Reservation state before the Stripe deposit is paid; an active hold until `expires_at` |
| Reserved | Active reservation state that holds stock (paid in Stripe mode, or deposit due in store in manual mode) |
| Completed | Sale confirmed at pickup. Stock decremented, hold released, commission earned |
| Cancelled | Reservation cancelled before pickup. Hold released; commission void; paid Stripe deposits are refunded or marked `refund_pending` |
| Expired | Unpaid `pending_payment` hold past `expires_at` or closed by a Stripe expiry webhook. Does not hold stock |
| Active hold | `reserved` reservations plus `pending_payment` reservations before expiry |
| Payment status | One of `unpaid`, `paid`, `refund_pending`, `refunded`, `not_required` (manual), `failed` |
| Payment provider | `manual` for local/test in-store deposit, `stripe` for Checkout deposits |
| On hand | Total physical boxes recorded for a lot |
| Held | Boxes reserved by active holds |
| Available | On hand minus held, floored at 0 |
| Hold protection | Rule that stock edits, lot updates, and CSV updates cannot drop on hand below held boxes |
| Referral | Admin ledger entry for a reservation and its commission state |
| Commission | FloorFinder fee equal to the deposit, earned once when a sale completes |
| Commission states | `earned` on completed, `pending` on active holds, `void` on cancelled or expired |
| Ledger export | Admin CSV download of filtered reservation and commission rows |
| Demo reset | Admin-only action that restores seeded lot stock, clears reservations, and resets the sequence; available only when demo data is seeded. Does not clear platform settings overrides or audit rows |
| Demo mode | Frontend build flag `VITE_DEMO_MODE` that shows the demo role switcher, demo guide, and demo copy. On in Vite development and local Compose; off in production builds |
| Retailer store scope | A retailer account is bound to one store location and sees only that location |
| Platform administrator | Admin account with `is_platform_admin=true`; can view/update platform settings and grant or change the flag, and platform-admin accounts are protected from regular-admin edits (`403 platform_admin_protected`). Active existing admins are promoted by migration `0002_platform_settings` (inactive admins are not), bootstrap admin and demo admin seed are promoted, and regular admins default false |
| Platform settings | Runtime overrides for selected payments, email, reservation hold, rate-limit, and logging settings, managed by platform admins through Admin > Platform settings or `/api/admin/platform-settings`; PATCH is lock-serialized with post-commit revalidation |
| Platform setting audit | Append-only log of platform setting changes storing key, action (`updated`/`cleared`), actor id/email, and timestamp; never setting values. GET returns last 50 entries; UI shows recent 20 |
| Clear-on-env | Platform settings behavior where saving a non-secret field back to its environment default deletes the stored override and records a `cleared` audit row |
| Platform settings degraded fallback | Safety behavior where any stored override that fails to decrypt or parse causes the whole stored override set to be ignored, effective values fall back to environment defaults, GET reports `ignored_keys`, and PATCH returns `409 platform_settings_degraded` until every ignored key is repaired or cleared |
| Step-up re-authentication | Re-entering credentials before sensitive platform settings changes; not implemented in this release and tracked as accepted follow-up KI-049 |
| Bootstrap admin | One-time script `scripts.bootstrap_admin` that creates or promotes an active admin with `is_platform_admin=true` from `BOOTSTRAP_ADMIN_*` in production |

## Technical and ICM

| Term | Meaning |
| --- | --- |
| Access token | Short-lived HS256 JWT bearer token (15 minutes default) kept in browser memory and sent as `Authorization: Bearer` |
| Refresh token | Rotating random token stored hashed with a family id, delivered in the `HttpOnly` cookie `ff_refresh` with path `/api/auth`; reuse of a revoked token revokes the family |
| Single-flight refresh | Frontend behavior that shares one `/api/auth/refresh` call across parallel 401s and retries the failed request once |
| Stripe webhook | `POST /api/payments/stripe/webhook` receiving raw-body signed events (`checkout.session.completed`, `checkout.session.expired`) |
| Manual provider | Local/test payment mode where the deposit is collected in store and reservations are `reserved` / `not_required` |
| Production-like environment | `production` or `staging`; startup fails unless demo seeding is off, Stripe is configured, `FRONTEND_URL` is https, CORS has no wildcard, and cookies are secure |
| Fail-closed config | Startup validation that rejects missing secrets, placeholders, unsafe environments, and incomplete production configuration; platform settings saves run the same validation (production/staging `frontend_url` must match a `CORS_ORIGINS` origin) |
| Runtime override | Database-backed platform setting loaded into process-wide API settings at startup and applied immediately in process after save behind a lock-protected cache; multi-instance deployments need restart/rollout |
| Write-only secret | Stripe keys and SMTP password accepted by platform settings PATCH and stored Fernet-encrypted; GET returns only `configured` and `overridden` states. Encryption key derives from `JWT_SECRET_KEY`, so rotating the JWT secret makes stored encrypted secrets undecryptable and triggers whole-set environment fallback until re-entered or cleared |
| Environment-managed setting | Deployment configuration that is not editable in the platform settings panel: `DATABASE_URL`, `JWT_SECRET_KEY`, `ENVIRONMENT`, `SEED_DEMO_DATA`, `CORS_ORIGINS`, `TRUSTED_PROXY_IPS` |
| Alembic | Migration tool for the PostgreSQL schema; revisions `0001_initial_schema` (baseline) and `0002_platform_settings` (platform admin flag promoting active admins only, settings, audit) |
| ICM | Interpretable Context Methodology. Folder structure and small routed docs that act as agent architecture |
| L0 to L5 | Progressive context layers: governance, navigation, agent instructions, workflows, task knowledge, detailed references |
| CONTEXT.md | Short router file in a folder, under 80 lines, listing what lives there and when to load it |
| One source of truth | Each fact has one owning file. Other files link to it |
| One-way reference | Broad to specific links. Children do not point back into parent routers |
| Gate | Exit criterion with evidence, for example G1 Scope or G7 Security review |
| Handoff | Written transfer of task state between agents using the handoff template |
| Artifact | Produced evidence such as a report, screenshot, or review stored under `09-artifacts/` |
| ADR | Architecture Decision Record under `05-architecture/decisions/` |
| Dummy database | Local PostgreSQL on `localhost:5434` for demo and agent testing, credentials via env vars only |
| MCP server | Adapter that exposes FloorFinder REST operations as MCP tools using bearer auth |
| Overseer | Agent role that decomposes work, delegates, reviews, evaluates, and integrates |
| Harness subagent type | Runner-level agent kind: `general-purpose`, `code-review`, `security-review`, `explore`, `research` |
| Verified | Observed in code, tests, output, or a produced artifact |
| In progress | Underway, not yet verified |
| Planned | Agreed target, not started |
| Proposed | Suggested, awaiting a decision |
