# Production API and model additions

Companion to [api-contract.md](api-contract.md). This file is the contract for the production-ready phase. Existing public routes stay compatible unless noted. All new protected routes use the existing OAuth2 bearer dependency and role checks.

## Configuration (names only)

| Variable | Behavior |
| --- | --- |
| `PAYMENTS_PROVIDER` | `manual` for local/test, `stripe` for production and staging. Startup fails if production/staging is not `stripe` |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Required when provider is `stripe`; never logged or returned |
| `FRONTEND_URL` | Public web app origin for checkout redirects, reset links, and QR payload base |
| `RESERVATION_HOLD_MINUTES` | Unpaid hold lifetime, default 30, clamped to Stripe's minimum of 30 minutes |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | Access token lifetime, default 15 |
| `REFRESH_TOKEN_EXPIRE_DAYS` | Refresh token lifetime, default 14 |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_FROM`, `SMTP_STARTTLS` | Optional email delivery. With no host, messages are logged without secrets |
| `BOOTSTRAP_ADMIN_EMAIL`, `BOOTSTRAP_ADMIN_PASSWORD`, `BOOTSTRAP_ADMIN_NAME` | One-time admin creation script, not stored in code |
| `TRUSTED_PROXY_IPS` | Existing allowlist for forwarded client IPs |
| `COOKIE_SECURE` | Optional override; secure by default in production and staging |
| `PASSWORD_RESET_MAX_ATTEMPTS`, `PASSWORD_RESET_WINDOW_SECONDS` | Forgot-password (IP and hashed email) and reset-password (IP) limits, defaults 10 per 900 seconds |
| `LOG_LEVEL` | JSON log level, default INFO |

Production and staging fail startup unless: JWT secret is at least 32 chars and not the placeholder, `SEED_DEMO_DATA=false`, `PAYMENTS_PROVIDER=stripe`, Stripe secret and webhook secret are present without placeholder markers (`change_me`, `change-me`, `replace_me`, `replace-me`, `placeholder`, `your_`), `FRONTEND_URL` is https, CORS has no wildcard, and `SMTP_STARTTLS=true` whenever `SMTP_HOST` is set.

Platform administrators can override a safe subset of these settings at runtime through `/api/admin/platform-settings` (see Platform settings below). `DATABASE_URL`, `JWT_SECRET_KEY`, `ENVIRONMENT`, `SEED_DEMO_DATA`, `CORS_ORIGINS`, and `TRUSTED_PROXY_IPS` remain environment-managed and are not editable in the panel.

## Model changes

- `User`: add `phone` (40 chars, nullable), `is_platform_admin` (boolean, default false, server default false; active existing admin rows are set true by migration `0002_platform_settings`, inactive admin rows are not promoted), `updated_at`.
- `StoreLocation`: add `description` (500, nullable), `hours` (200, nullable), `is_active` default true, `updated_at`.
- `FlooringLot`: add `description` (500, nullable), `sku` (60, nullable), `is_active` default true, `updated_at`.
- `Reservation`: add `payment_status` (`unpaid`, `paid`, `refund_pending`, `refunded`, `not_required`, `failed`), `payment_provider` (`manual`, `stripe`), `payment_reference` (255, nullable), `pickup_code` (16, unique, nullable), `expires_at`, `paid_at`, `refunded_at`, `pickup_verified_at`. Status values become `pending_payment`, `reserved`, `completed`, `cancelled`, `expired`.
- `RefreshToken`: id, user_id FK, token_hash unique, expires_at, revoked_at, created_at.
- `PasswordResetToken`: id, user_id FK, token_hash unique, expires_at, used_at, created_at.
- `PlatformSetting` (`platform_settings`): key (string 64, PK), value (text nullable; encrypted ciphertext for secret rows), `is_secret` boolean, `updated_by_id` FK `users.id` on delete set null, `updated_at` timestamptz default now.
- `PlatformSettingAudit` (`platform_setting_audit`): id PK, key (string 64), action (string 20, `updated` or `cleared`), `changed_by_id` FK `users.id` on delete set null, `changed_by_email` string 254 nullable, `changed_at` timestamptz default now, index on `changed_at`.

Active holds are reservations in `pending_payment` or `reserved`. Expired, cancelled, and completed reservations do not hold stock. `expire_stale_reservations` moves unpaid pending holds past `expires_at` to `expired`.

## Auth endpoints

| Method | Path | Access | Behavior |
| --- | --- | --- | --- |
| POST | `/api/auth/login` | public | Existing form login, returns access token and user; sets `ff_refresh` HttpOnly cookie |
| POST | `/api/auth/register` | public | Existing customer registration; sets refresh cookie |
| POST | `/api/auth/refresh` | cookie | Rotates refresh token, returns `TokenResponse`; reuse of a revoked token returns 401 and revokes the family |
| POST | `/api/auth/logout` | cookie | Revokes refresh token and clears cookie; 204 |
| POST | `/api/auth/forgot-password` | public | Always 202 generic detail unless rate limited (429 with `Retry-After`); creates a reset token and emails or logs a link |
| POST | `/api/auth/reset-password` | public | Body `{token, new_password}`; validates strong password, marks token used, revokes refresh tokens; rate limited per IP (429 with `Retry-After`) |
| GET | `/api/auth/me` | authenticated | Existing user output plus `phone` and `is_platform_admin` |
| PATCH | `/api/auth/me` | authenticated | Body `{full_name?, phone?}`; returns updated user |

Cookie: name `ff_refresh`, HttpOnly, SameSite=Lax, Path=`/api/auth`, Secure in production/staging or when `COOKIE_SECURE=true`.

## Payment and reservation lifecycle

- Manual provider: create reservation as `reserved`, `payment_status=not_required`, with `pickup_code`; deposit is collected in store.
- Stripe provider: create reservation as `pending_payment`, `payment_status=unpaid`, `expires_at` (hold minutes, minimum 30, plus a 60-second buffer), `pickup_code`; create a Checkout Session for the deposit in CAD; response includes `checkout_url`.
- Stripe webhook `POST /api/payments/stripe/webhook`: raw body signature check with `STRIPE_WEBHOOK_SECRET`; `checkout.session.completed` requires `payment_status=paid`, `amount_total` equal to the deposit in cents, and `currency=cad`, then moves a pending reservation to `reserved` / `paid` and stores the payment intent; for an `expired` unpaid/failed reservation it rechecks stock and returns to `reserved` / `paid` only if stock is available, otherwise leaves it `expired` / `paid` (refundable); for a `cancelled` unpaid/failed reservation it records `paid` without holding stock (refundable). `checkout.session.expired` marks `expired` only when the event session id matches the current `payment_reference`. Unknown events return 200. Invalid signature returns 400.
- Cancellation: owner customer only. `pending_payment` becomes cancelled without refund and does not call Stripe to expire the Checkout Session upstream; a later payment is recorded as above. Paid reserved becomes cancelled and triggers a refund; refund success sets `refunded`; refund failure sets `refund_pending` and returns 502 `payment_refund_failed` while keeping the reservation reserved. Cancelled or expired reservations with a late `paid`/`refund_pending` payment can be cancelled again to refund.
- `POST /api/reservations/{reference}/pay`: owner customer, pending or expired-unpaid reservation only; expires the previous Checkout Session, creates a new Checkout Session, and returns `{checkout_url, expires_at}` with the 60-second buffer. Manual mode returns 409 `manual_payment`.

| Method | Path | Access | New behavior |
| --- | --- | --- | --- |
| GET | `/api/reservations` | customer | List the caller's reservations, newest first; includes payment and pickup fields |
| POST | `/api/reservations/{reference}/pay` | owner customer | Retry or start Stripe deposit payment |
| POST | `/api/reservations/{reference}/cancel` | owner customer | Existing cancel plus payment and refund rules |
| GET | `/api/reservations/{reference}` | owner, assigned retailer, admin | Adds payment fields, `pickup_code` for customer/admin, `qr_code_svg`; retailer view omits `pickup_code` and QR |

`ReservationOut` adds: `payment_status`, `payment_provider`, `pickup_code` (nullable), `checkout_url` (nullable), `expires_at`, `paid_at`, `refunded_at`, `pickup_verified_at`. `qr_payload` is `floorfinder-pickup:{reference}:{pickup_code}`.

## Pickup verification

| Method | Path | Access | Behavior |
| --- | --- | --- | --- |
| POST | `/api/retailer/pickups/confirm` | assigned retailer | Body `{pickup_code}`; finds the reservation by code within the assigned store; requires `reserved` plus paid or manual payment; completes sale and returns `CompleteSaleResponse`; completed retry is idempotent; pending payment returns 409 `payment_pending` |
| POST | `/api/retailer/reservations/{reference}/confirm` | assigned retailer | Body `{pickup_code}`; same rules for explicit reference; wrong code returns 403 `invalid_pickup_code` |

Retailer inventory reservations omit `pickup_code` and `qr_code_svg`. `pickup_code` is 8 uppercase letters and digits excluding ambiguous characters.

## Retailer catalogue endpoints

| Method | Path | Access | Behavior |
| --- | --- | --- | --- |
| POST | `/api/retailer/locations/{location_id}/lots` | assigned retailer | Create a lot: name, flooring_type, price_per_sqft, sqft_per_box, on_hand_boxes, image_url, deal_tag, optional description, sku, is_active |
| PUT | `/api/retailer/lots/{lot_id}` | assigned retailer | Update lot details and stock. On-hand cannot drop below held. Deactivating with active holds returns 409 `active_holds` |
| DELETE | `/api/retailer/lots/{lot_id}` | assigned retailer | Deactivate (soft delete). Active holds return 409 `active_holds` |
| POST | `/api/retailer/locations/{location_id}/lots/import` | assigned retailer | Multipart `file` CSV. Required headers: name, flooring_type, price_per_sqft, sqft_per_box, on_hand_boxes, deal_tag, image_url. Optional: description, sku, slug. Upserts by sku or slug; returns `{created, updated, skipped, errors:[{row, message}]}`; max 1 MB |

`OfferSummary` adds `description`, `sku`, `is_active`. Search, meta, quote, and public store pages use only active lots from active stores.

## Admin endpoints

| Method | Path | Access | Behavior |
| --- | --- | --- | --- |
| GET, POST | `/api/admin/stores` | admin | List and create stores. Create fields: store_name, city, address, phone, optional slug, description, hours, is_active |
| PATCH | `/api/admin/stores/{store_id}` | admin | Update store profile and active state |
| GET, POST | `/api/admin/users` | admin | List and create retailer or admin accounts. Create: email, full_name, password, role (`retailer` or `admin`), location_id (required for retailer), `is_platform_admin` (only a platform admin can set true; requires `role=admin`). Regular admins default to false |
| PATCH | `/api/admin/users/{user_id}` | admin | Update name, phone, role, location, active state, optional password, and `is_platform_admin`. Only a platform admin can change the flag; cannot deactivate or demote self, remove own platform flag (`409 self_platform_admin`), set platform flag on a non-admin (`422 platform_admin_requires_admin`), or modify a platform-admin account without being a platform admin (`403 platform_admin_protected`). The last active admin/platform admin guard (`409 last_admin`/`last_platform_admin`) remains a defensive invariant alongside these checks. Revokes refresh tokens on password, role, or active change |
| GET | `/api/admin/platform-settings` | platform admin | Effective non-secret runtime values, secret `configured`/`overridden` states, applied `overridden_keys`, `ignored_keys` when stored overrides could not be loaded, and last 50 audit entries (never secret values) |
| PATCH | `/api/admin/platform-settings` | platform admin | Update editable runtime settings, write-only secrets, and `clear_secrets`; validates candidate config, encrypts secrets, writes audit rows, applies in-process runtime overrides immediately; returns `409 platform_settings_degraded` while stored overrides cannot be loaded unless the request repairs or clears every ignored key |
| GET | `/api/admin/reservations` | admin | Ledger list with optional `status`, `payment_status`, `location_id` filters |
| GET | `/api/admin/reservations/export` | admin | CSV download of the filtered ledger; string cells beginning with formula markers are prefixed with `'` |
| POST | `/api/admin/reservations/{reference}/refund` | admin | Refund a paid or refund_pending Stripe reservation (including cancelled or expired holds with a late payment) and cancel it; returns updated reservation |

`AdminReferral` adds `customer_email` and `payment_status`. `UserOut` and `AdminUserOut` include `is_platform_admin`.

## Platform settings

`require_platform_admin` requires `role=admin` and `is_platform_admin=true`; all other users, including regular admins, receive 403. The bootstrap admin, demo admin seed, and active admin rows promoted by migration `0002_platform_settings` have the flag. Platform-admin changes take effect immediately because protected requests re-read the user row.

- **Request values:** `PlatformSettingsUpdate` accepts any subset of: `payments_provider` (`manual`/`stripe`), `frontend_url` (http/https URL), `reservation_hold_minutes` (30-1440), `smtp_host`, `smtp_port` (1-65535), `smtp_username`, `smtp_from`, `smtp_starttls`, `login_max_attempts` (1-50), `login_ip_max_attempts` (1-500), `login_window_seconds` (60-86400), `register_max_attempts` (1-100), `register_window_seconds` (60-86400), `password_reset_max_attempts` (1-100), `password_reset_window_seconds` (60-86400), `log_level` (`DEBUG`/`INFO`/`WARNING`/`ERROR`). Unknown fields are rejected (`extra="forbid"`).
- **Normalization and clear-on-env:** text values are trimmed as appropriate; `frontend_url` strips surrounding whitespace and trailing slashes, rejects embedded whitespace/newlines, and must be http(s); secrets strip blanks and whitespace-only secrets are treated as unset. Setting a non-secret field back to its environment default deletes the stored override and records a `cleared` audit row; comparisons normalize provider case, URL trailing slash, log level case, text whitespace, and numeric types.
- **Write-only secrets:** `stripe_secret_key`, `stripe_webhook_secret`, and `smtp_password` are accepted on PATCH, stored encrypted, and returned only as `configured` and `overridden` booleans. `clear_secrets` deletes stored overrides so environment values apply again. Updating and clearing the same secret in one request returns `422 conflicting_update`.
- **Validation:** candidate settings are merged over environment defaults and checked by `validate_security_settings`; invalid production/staging settings or placeholder Stripe values return `422 invalid_configuration`. Production and staging still require Stripe, HTTPS `frontend_url`, and SMTP STARTTLS when an SMTP host is configured. In production or staging, a panel update to `frontend_url` must match an allowed CORS origin (after trimming trailing slashes); otherwise it returns `422 invalid_configuration` because `CORS_ORIGINS` stays deployment-managed. PATCH is serialized with an update lock and re-validates effective settings after commit; over-limit/invalid inputs return 422 with global validation details `{loc, msg, type}` and `code="validation_error"` (submitted `input` values are stripped so secrets are not echoed).
- **Encryption and fallback:** secrets use Fernet with a key derived from `JWT_SECRET_KEY` via domain-separated SHA-256 (`floorfinder-platform-settings:`). If any stored row cannot be decrypted or parsed (for example after rotating `JWT_SECRET_KEY` or a corrupted row), all stored overrides fall back to environment defaults for safety. GET then reports the applied `overridden_keys` (empty), lists the failing keys in `ignored_keys`, and shows `configured`/`overridden` from the effective settings; PATCH returns `409 platform_settings_degraded` unless the request repairs or clears every ignored key. The UI shows a degraded warning and clear/repair controls.
- **Audit:** each changed key writes one `platform_setting_audit` row with key, action (`updated` or `cleared`), actor id/email, and timestamp; no values are stored. GET returns the last 50 entries ordered newest first; the UI displays the recent 20.
- **Runtime application:** overrides are loaded into process-wide settings at API startup, saved to `platform_settings`, and applied immediately in process after PATCH, including `configure_logging(get_settings().log_level)`. Settings cache reads/updates are lock-protected so concurrent requests cannot keep a stale configuration. Multi-instance deployments need restart/rollout or a future shared reload. Overrides are not written back to environment files. Demo reset does not clear platform settings overrides or audit rows.
- **Response shape:** `PlatformSettingsOut` has `values` (`PlatformSettingsValues`), `secrets` (`PlatformSecretsOut` with `stripe_secret_key`, `stripe_webhook_secret`, `smtp_password`, each `{configured, overridden}`), `overridden_keys` (sorted list of applied runtime override keys), `ignored_keys` (sorted list of stored keys not loaded due to failure), and `history` (`PlatformSettingAuditOut` rows).

## Public store and discovery endpoints

| Method | Path | Access | Behavior |
| --- | --- | --- | --- |
| GET | `/api/stores` | public | Active stores with lot counts, description, hours |
| GET | `/api/stores/{slug}` | public | Active store detail and its active lots |
| GET | `/api/meta` | public | Existing fields plus active store and city data |

## Notifications

Email delivery when SMTP is configured, otherwise structured log output. STARTTLS verifies the relay certificate with `ssl.create_default_context()`, SMTP login is refused without STARTTLS, and production/staging require `SMTP_STARTTLS=true` when `SMTP_HOST` is set. Delivery is synchronous with a 10-second timeout. Events: reservation created (manual), deposit paid (Stripe webhook, not late cancelled/expired payments), reservation cancelled, pickup confirmed (customer), password reset. Messages include reference, store, quantity, deposit, and pickup code only for the owning customer. No secrets or tokens in logs.

## Health and operations

- `GET /api/health` stays a simple liveness check.
- `GET /api/ready` checks database connectivity and returns `{status}` in production/staging; development and test also include `version`, `environment`, and `payments_provider` for diagnostics.
- Every response gets `X-Request-ID`; structured logs include request id, method, path, status, and duration. Web Nginx uses a query-free access log format and CSP `img-src 'self' data: https:`; production web publishes `127.0.0.1:${WEB_PORT:-8080}:80`.
- Migrations: Alembic revisions in `backend/alembic/versions/` (`0001_initial_schema`, `0002_platform_settings`); production entrypoint runs `alembic upgrade head`. Revision `0002_platform_settings` adds the platform admin flag, settings table, and audit table, and promotes active existing admins.
- Bootstrap admin: `python -m scripts.bootstrap_admin` reads `BOOTSTRAP_ADMIN_*`, is idempotent, and creates or promotes an active admin with `is_platform_admin=true`.
