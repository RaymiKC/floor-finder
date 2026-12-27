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

## Model changes

- `User`: add `phone` (40 chars, nullable), `updated_at`.
- `StoreLocation`: add `description` (500, nullable), `hours` (200, nullable), `is_active` default true, `updated_at`.
- `FlooringLot`: add `description` (500, nullable), `sku` (60, nullable), `is_active` default true, `updated_at`.
- `Reservation`: add `payment_status` (`unpaid`, `paid`, `refund_pending`, `refunded`, `not_required`, `failed`), `payment_provider` (`manual`, `stripe`), `payment_reference` (255, nullable), `pickup_code` (16, unique, nullable), `expires_at`, `paid_at`, `refunded_at`, `pickup_verified_at`. Status values become `pending_payment`, `reserved`, `completed`, `cancelled`, `expired`.
- `RefreshToken`: id, user_id FK, token_hash unique, expires_at, revoked_at, created_at.
- `PasswordResetToken`: id, user_id FK, token_hash unique, expires_at, used_at, created_at.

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
| GET | `/api/auth/me` | authenticated | Existing user output plus `phone` |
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
| GET, POST | `/api/admin/users` | admin | List and create retailer or admin accounts. Create: email, full_name, password, role (`retailer` or `admin`), location_id (required for retailer) |
| PATCH | `/api/admin/users/{user_id}` | admin | Update name, phone, role, location, active state, optional password. Cannot deactivate or demote self; cannot remove the last admin. Revokes refresh tokens on password, role, or active change |
| GET | `/api/admin/reservations` | admin | Ledger list with optional `status`, `payment_status`, `location_id` filters |
| GET | `/api/admin/reservations/export` | admin | CSV download of the filtered ledger; string cells beginning with formula markers are prefixed with `'` |
| POST | `/api/admin/reservations/{reference}/refund` | admin | Refund a paid or refund_pending Stripe reservation (including cancelled or expired holds with a late payment) and cancel it; returns updated reservation |

`AdminReferral` adds `customer_email` and `payment_status`.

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
- Migrations: Alembic baseline in `backend/alembic/`; production entrypoint runs `alembic upgrade head`.
- Bootstrap admin: `python -m scripts.bootstrap_admin` reads `BOOTSTRAP_ADMIN_*` and is idempotent.
