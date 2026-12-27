# API contract

Canonical endpoint list for the FloorFinder REST API. Base path is `/api` unless noted. Code lives in `backend/app/routers/` and `backend/app/schemas.py`. Status: `verified` by 112 PostgreSQL-backed backend tests (including platform settings), 136 MCP tests, frontend production build, live MCP smoke PASSED 19/19, and production Playwright e2e PASSED 290/290 with 45 screenshots. Security review v2 and platform settings security review v3 final verdicts are PASS; code review v2 and platform settings code review v3 are accepted with follow-ups and no blockers (SF1-SF4 fixed; step-up re-auth accepted follow-up KI-049). Remaining accepted limitations are tracked in [known-issues.md](../07-memory/known-issues.md). Confirm with OpenAPI at `/openapi.json` in development or test before relying on field details. Detailed production payloads and config live in the companion [production-api-additions.md](production-api-additions.md).

## Authentication model

- Scheme: OAuth2 password flow with short-lived JWT bearer access tokens (default 15 minutes). Swagger Authorize uses `POST /api/auth/login` as the token URL.
- Sessions: `POST /api/auth/login` and `POST /api/auth/register` also set the rotating refresh token in the `ff_refresh` cookie (`HttpOnly`, `SameSite=Lax`, `Path=/api/auth`, `Secure` in production/staging or when `COOKIE_SECURE=true`). `POST /api/auth/refresh` rotates it and returns a new access token; reusing a revoked token returns 401 `refresh_token_reused` and revokes the token family. `POST /api/auth/logout` revokes the cookie and clears it (204).
- Protected calls send `Authorization: Bearer <access_token>`. Missing, invalid, or expired tokens return 401 with `WWW-Authenticate: Bearer`.
- Roles: `customer`, `retailer`, `admin`. Wrong role returns 403. `require_platform_admin` additionally requires `is_platform_admin=true` on an admin account for `/api/admin/platform-settings`; regular admins receive 403 `platform_admin_required`. Retailer cross-store access returns 403. Unauthorized reservation lookups return 404 to avoid leaking references.
- Details: [authentication-authorization.md](authentication-authorization.md) and [security-policy.md](../00-governance/security-policy.md).

## Public endpoints

No bearer token required.

| Method | Path | Purpose | Status |
| --- | --- | --- | --- |
| GET | `/` | API name, health and readiness links; docs links only when API docs are enabled | verified |
| GET | `/api/health` | Liveness check, returns `{"status": "ok"}` | verified |
| GET | `/api/ready` | Database connectivity; returns only `status` in production/staging; development/test also include `version`, `environment`, `payments_provider`; 503 when the database fails | verified |
| GET | `/api/meta` | Cities, flooring types, waste options, box coverage, deposit rate, currency, counts, active stores | verified |
| GET | `/api/stores` | Active stores with address, phone, description, hours, active lot count | verified |
| GET | `/api/stores/{slug}` | Active store detail with its active lots; unknown or inactive returns 404 `store_not_found` | verified |
| GET | `/api/offers/search` | Search active lots by city, type, area, waste, sort | verified |
| GET | `/api/offers/{offer_id}` | Quote one active lot for area and waste | verified |
| POST | `/api/auth/login` | OAuth2 password form login; returns access token and user, sets `ff_refresh` cookie | verified |
| POST | `/api/auth/register` | Create customer account; returns access token and user, sets `ff_refresh` cookie; existing email returns 409 | verified |
| POST | `/api/auth/refresh` | Rotate refresh cookie, return `TokenResponse`; missing, expired, or reused token returns 401 | verified |
| POST | `/api/auth/logout` | Revoke refresh cookie and clear it; 204 | verified |
| POST | `/api/auth/forgot-password` | Always 202 with generic detail; creates a hashed reset token and emails or logs a link for active accounts; rate limited per IP and hashed email (`PASSWORD_RESET_MAX_ATTEMPTS` default 10 per `PASSWORD_RESET_WINDOW_SECONDS` default 900) with 429 and `Retry-After` | verified |
| POST | `/api/auth/reset-password` | Body `{token, new_password}`; validates strong password, marks token used, revokes refresh sessions; rate limited per IP with 429 and `Retry-After` | verified |
| POST | `/api/payments/stripe/webhook` | Raw body signature check; `checkout.session.completed` requires `payment_status=paid`, exact deposit `amount_total` in cents, and `currency=cad`; `checkout.session.expired` applies only when the session id matches the current `payment_reference`; unknown event 200; invalid signature 400 | verified |

Search query: `city`, `flooring_type`, `area_sqft` (default 500, > 0, <= 100000), `waste_percent` (default 10, 0 to 50), `sort` = `price` or `availability`. Offer query: `area_sqft`, `waste_percent`.

Login request: `application/x-www-form-urlencoded` with `username` (email) and `password`. Register request: JSON `email`, `full_name` (2 to 120 chars after whitespace cleanup), `password` (10 to 128 chars, must satisfy strength rules). Both return `access_token`, `token_type` = `bearer`, `expires_in` (seconds), and `user` = `{id, email, full_name, role, location, phone}`.

## Authenticated endpoints

| Method | Path | Allowed role | Scope and behavior | Status |
| --- | --- | --- | --- | --- |
| GET | `/api/auth/me` | any signed-in | Current user profile, phone, and assigned location for retailers | verified |
| PATCH | `/api/auth/me` | any signed-in | Update `full_name` and `phone`; returns updated user | verified |
| GET | `/api/reservations` | customer | List the caller's reservations, newest first, with payment and pickup fields | verified |
| POST | `/api/reservations` | customer | Create reservation owned by caller. Body: `offer_id`, `area_sqft`, `waste_percent`. Manual provider returns 201 `reserved` / `not_required`; Stripe returns 201 `pending_payment` / `unpaid` with `checkout_url`. 409 `insufficient_stock` | verified |
| GET | `/api/reservations/{reference}` | owner customer, assigned-store retailer, admin | Pickup pass, payment fields, `pickup_code` and QR for customer/admin; retailer view omits pickup code and QR. Others get 404 `reservation_not_found` | verified |
| POST | `/api/reservations/{reference}/pay` | owning customer | Start or retry Stripe deposit payment for `pending_payment` or unpaid `expired`; expires the previous Checkout Session and returns `{checkout_url, expires_at}` with a 60-second expiry buffer. Manual mode returns 409 `manual_payment` | verified |
| POST | `/api/reservations/{reference}/cancel` | owning customer | Cancels `pending_payment` or `reserved`; paid Stripe holds trigger a refund, and cancelled or expired reservations that received a late payment can be cancelled again to refund. Completed returns 409 `completed_sale`; refund failure returns 502 `payment_refund_failed`; repeating cancel is idempotent. Others get 404 | verified |
| GET | `/api/retailer/locations` | retailer | List of the caller's assigned location only | verified |
| GET | `/api/retailer/locations/{location_id}/inventory` | retailer | Inventory and reservations for the caller's store; pickup codes and QR redacted. Other store returns 403 | verified |
| POST | `/api/retailer/locations/{location_id}/lots` | retailer | Create a lot: name, flooring_type, price_per_sqft, sqft_per_box, on_hand_boxes, image_url, deal_tag, optional description, sku, is_active. Duplicate SKU in the store returns 409 `sku_taken` | verified |
| POST | `/api/retailer/locations/{location_id}/lots/import` | retailer | Multipart `file` CSV, max 1 MB. Required headers: name, flooring_type, price_per_sqft, sqft_per_box, on_hand_boxes, deal_tag, image_url. Optional: description, sku, slug. Upserts by SKU or slug; returns `{created, updated, skipped, errors}` | verified |
| PUT | `/api/retailer/lots/{lot_id}` | retailer | Update lot details and stock. On hand cannot drop below held (409 `held_stock_protected`); deactivating with active holds returns 409 `active_holds`. Other store lot returns 404 | verified |
| DELETE | `/api/retailer/lots/{lot_id}` | retailer | Deactivate (soft delete); active holds return 409 `active_holds` | verified |
| PUT | `/api/retailer/lots/{lot_id}/stock` | retailer | Body `on_hand_boxes` (0 to 100000). Rejects below held with 409 `held_stock_protected`. Other store lot returns 404 | verified |
| POST | `/api/retailer/lots/{lot_id}/sold-out` | retailer | Sets on hand to held quantity. Other store lot returns 404 | verified |
| POST | `/api/retailer/pickups/confirm` | retailer | Body `{pickup_code}`; finds the reservation by code within the assigned store, requires `reserved` plus paid or manual payment, completes sale. Completed retry is idempotent; pending payment returns 409 `payment_pending`; unknown code at the store returns 404 | verified |
| POST | `/api/retailer/reservations/{reference}/confirm` | retailer | Body `{pickup_code}`; completes the caller's store reservation (idempotent, commission once). Wrong code returns 403 `invalid_pickup_code`; cancelled or expired returns 409 | verified |
| GET | `/api/admin/overview` | admin | Metrics and referral ledger with payment status and customer email | verified |
| GET, POST | `/api/admin/stores` | admin | List all stores and create a store (store_name, city, address, phone, optional slug, description, hours, is_active). Duplicate slug returns 409 `slug_taken` | verified |
| PATCH | `/api/admin/stores/{store_id}` | admin | Update store profile and active state | verified |
| GET, POST | `/api/admin/users` | admin | List accounts and create a retailer or admin account (password, role, location_id required for retailer, optional `is_platform_admin`; only a platform admin can set true and it requires `role=admin`). Existing email returns 409 `email_taken` | verified |
| PATCH | `/api/admin/users/{user_id}` | admin | Update name, phone, role, location, active state, optional password, and `is_platform_admin` (flag change requires a platform admin). Rejects self-deactivate (`self_deactivate`), self-demote (`self_demote`), removing own platform flag (`self_platform_admin`), platform flag on non-admin (`platform_admin_requires_admin`), removing the last active admin/platform admin (`last_admin`/`last_platform_admin`), and regular admins modifying/resetting/deactivating/demoting a platform-admin account (`403 platform_admin_protected`). Revokes refresh tokens on password, role, or active change | verified |
| GET | `/api/admin/platform-settings` | platform admin | Effective non-secret runtime settings, secret `configured`/`overridden` states, applied `overridden_keys`, `ignored_keys` when stored overrides could not be loaded, and last 50 audit entries; never returns secret values | verified |
| PATCH | `/api/admin/platform-settings` | platform admin | Update editable runtime settings (`extra="forbid"`, tightened bounds), write-only secrets (`stripe_secret_key`, `stripe_webhook_secret`, `smtp_password`), and `clear_secrets`; validates candidate config (production/staging `frontend_url` must match a `CORS_ORIGINS` origin), encrypts secrets, records audit rows (no values), applies runtime overrides under lock and re-validates after commit, clears non-secret overrides when set back to environment defaults; returns `409 platform_settings_degraded` while stored overrides cannot be loaded unless the request repairs or clears every ignored key | verified |
| GET | `/api/admin/reservations` | admin | Ledger list with optional `status`, `payment_status`, `location_id` filters | verified |
| GET | `/api/admin/reservations/export` | admin | CSV download of the filtered ledger (`floorfinder-reservations.csv`) | verified |
| POST | `/api/admin/reservations/{reference}/refund` | admin | Refund a `paid` or `refund_pending` Stripe reservation and cancel it, including cancelled or expired holds with a late payment; CSV export neutralizes spreadsheet formula cells. Completed returns 409 `completed_sale`; other states return 409 `not_refundable`; provider failure returns 502 `payment_refund_failed` | verified |
| POST | `/api/demo/reset` | admin | Restores seeded stock, clears reservations, resets sequence. Registered only when `SEED_DEMO_DATA=true` | verified |

## Response shapes

Request and response models are defined in `backend/app/schemas.py`. Key shapes:

- `OfferSummary`: id, name, flooring_type, image_url, deal_tag, price_per_sqft, sqft_per_box, store_name, city, address, location_id, on_hand_boxes, held_boxes, available_boxes, last_stock_checked_at, description, sku, is_active.
- `OfferQuote`: OfferSummary plus required_boxes, sqft_with_waste, project_total, deposit_amount, balance_amount, lowest_total, can_reserve.
- `ReservationOut`: reference, status, payment_status, payment_provider, customer_name, offer subset, area_sqft, waste_percent, sqft_with_waste, quantity_boxes, project_total, deposit_amount, balance_amount, pickup_code (nullable), checkout_url (nullable), qr_payload (nullable), qr_code_svg (nullable data URI), expires_at, paid_at, refunded_at, pickup_verified_at, created_at, completed_at, cancelled_at. `qr_payload` is `floorfinder-pickup:{reference}:{pickup_code}`.
- `PayResponse`: checkout_url, expires_at.
- `StoreSummary` and `StoreDetail`: StoreDetail adds active lots; `StoreOut` adds `is_active`, `updated_at`, `lot_count`.
- `RetailerInventoryResponse`: location, lots, reservations.
- `CompleteSaleResponse`: reservation and updated lot summary.
- `AdminOverview`: metrics (total, active, completed, cancelled including expired, completed sales total, commission earned, pending commission), referrals with commission_state, payment_status, customer_email, commission_rate, currency.
- `UserOut`: `id`, `email`, `full_name`, `role`, `location`, `phone`, `is_platform_admin`.
- `AdminUserOut`: UserOut plus `is_active`, `created_at`.
- `PlatformSettingsOut`: `values` (`PlatformSettingsValues`), `secrets` (`stripe_secret_key`, `stripe_webhook_secret`, `smtp_password` each `{configured, overridden}`), `overridden_keys` sorted applied keys, `ignored_keys` sorted stored keys not loaded due to decrypt/parse failure, `history` (last 50 `PlatformSettingAuditOut` with id, key, action, changed_by_email, changed_at).
- `PlatformSettingsValues`: payments_provider, frontend_url, reservation_hold_minutes, smtp_host, smtp_port, smtp_username, smtp_from, smtp_starttls, login_max_attempts, login_ip_max_attempts, login_window_seconds, register_max_attempts, register_window_seconds, password_reset_max_attempts, password_reset_window_seconds, log_level.
- `LotImportResult`: created, updated, skipped, errors `[{row, message}]`.

## Errors

| Status | Meaning | Shape |
| --- | --- | --- |
| 400 | Invalid Stripe signature, invalid CSV, invalid or expired reset token | `{"detail": ...}` or `{"detail": ..., "code": ...}` |
| 401 | Missing, invalid, expired, or reused token; bad login | `{"detail": ..., "code": ...}` or `{"detail": ...}` |
| 403 | Wrong role, wrong store, wrong pickup code (`invalid_pickup_code`), platform-admin required (`platform_admin_required`), or regular admin modifying a platform-admin account (`platform_admin_protected`) | `{"detail": ..., "code": ...}` |
| 404 | Missing or hidden resource (`reservation_not_found`, `offer_not_found`, `store_not_found`, `user_not_found`) | `{"detail": ..., "code": ...}` |
| 409 | Business conflict: stock, holds, sale state, payment state, deactivation, duplicate email/slug/SKU, admin self, last-admin, self-platform-admin, last-platform-admin, or degraded platform settings (`platform_settings_degraded`) | `{"detail": ..., "code": ...}` |
| 413 | CSV file larger than 1 MB (`file_too_large`) | `{"detail": ..., "code": ...}` |
| 422 | Validation error (`code="validation_error"` with `{loc, msg, type}` details; submitted `input` stripped), missing retailer location (`location_required`), invalid platform configuration (`invalid_configuration`), conflicting secret update/clear (`conflicting_update`), or platform flag on non-admin (`platform_admin_requires_admin`) | `{"detail": [{"loc": ..., "msg": ..., "type": ...}], "code": "validation_error"}` or `{"detail": ..., "code": ...}` |
| 429 | Rate limit on login, register, forgot-password, or reset-password | `{"detail": ...}` with `Retry-After` header |
| 502 | Payment provider or refund failure (`payment_provider_error`, `payment_refund_failed`) | `{"detail": ..., "code": ...}` |

Other codes seen in services include `insufficient_stock`, `held_stock_protected`, `completed_sale`, `active_holds`, `sku_taken`, `slug_taken`, `email_taken`, `payment_pending`, `already_paid`, `reservation_cancelled`, `reservation_expired`, `reservation_not_ready`, `not_payable`, `not_refundable`, `refund_pending`, `self_deactivate`, `self_demote`, `last_admin`, `platform_admin_required`, `platform_admin_requires_admin`, `platform_admin_protected`, `self_platform_admin`, `last_platform_admin`, `platform_settings_degraded`, `invalid_configuration`, `conflicting_update`, `validation_error`, `manual_payment`.

## OpenAPI and routing

- Tags: Authentication, Customer, Retailer, Admin, Payments, Demo, System.
- Swagger UI at `/docs` with persisted authorization, try-it-out, and request duration enabled in development and test. ReDoc at `/redoc`. All three docs routes (`/docs`, `/redoc`, `/openapi.json`) are disabled when `ENVIRONMENT` is `production` or `staging`.
- CORS allows configured explicit origins with credentials enabled (for the refresh cookie), methods GET, POST, PUT, PATCH, DELETE, OPTIONS, and headers `Authorization`, `Content-Type`, `X-Request-ID`, exposing `X-Request-ID`.
- Every response gets `X-Request-ID`. Security headers are set in `backend/app/main.py`: nosniff, frame deny, referrer no-referrer, permissions policy, cross-origin opener policy, no-store cache, and HSTS on HTTPS. The web app's Nginx config adds a Content-Security-Policy (`img-src 'self' data: https:`), `server_tokens off`, a query-free access log format, and proxies `/api/` with `$proxy_add_x_forwarded_for`. HSTS behind the production TLS proxy is set at the edge.
- Structured JSON request logs include request id, method, path, status, and duration.
- MCP tool mapping: [mcp-server.md](mcp-server.md).
- Business effects of each write: [business-rules.md](../04-project-context/business-rules.md).
