# API contract

Canonical endpoint list for the FloorFinder REST API. Base path is `/api` unless noted. Code lives in `backend/app/routers/` and `backend/app/schemas.py`. All rows below are `verified` on 2026-12-26 by 44 PostgreSQL-backed tests, the 64-check Playwright walkthrough, and 19 live MCP checks. Confirm with OpenAPI at `/openapi.json` before relying on details.

## Authentication model

- Scheme: OAuth2 password flow with JWT bearer tokens. Swagger Authorize uses `POST /api/auth/login` as token URL.
- Protected calls send `Authorization: Bearer <access_token>`. Missing, invalid, or expired tokens return 401 with `WWW-Authenticate: Bearer`.
- Roles: `customer`, `retailer`, `admin`. Wrong role returns 403. Retailer cross-store access returns 403. Unauthorized reservation lookups return 404 to avoid leaking references.
- Details: [authentication-authorization.md](authentication-authorization.md) and [security-policy.md](../00-governance/security-policy.md).

## Public endpoints

No bearer token required.

| Method | Path | Purpose | Status |
| --- | --- | --- | --- |
| GET | `/` | API name and health link; docs and openapi links only when API docs are enabled | verified |
| GET | `/api/health` | Database connectivity check, returns `{"status": "ok"}` | verified |
| GET | `/api/meta` | Cities, flooring types, waste options, box coverage, deposit rate, currency, counts | verified |
| GET | `/api/offers/search` | Search lots by city, type, area, waste, sort | verified |
| GET | `/api/offers/{offer_id}` | Quote one lot for area and waste | verified |
| POST | `/api/auth/login` | Sign in, returns token and user | verified |
| POST | `/api/auth/register` | Create customer account, returns token and user | verified |

Search query: `city`, `flooring_type`, `area_sqft` (default 500, > 0, <= 100000), `waste_percent` (default 10, 0 to 50), `sort` = `price` or `availability`. Offer query: `area_sqft`, `waste_percent`.

Login request: `application/x-www-form-urlencoded` with `username` (email) and `password`. Register request: JSON `email`, `full_name` (2 to 120 chars), `password` (10 to 128 chars, must satisfy strength rules). Both return `access_token`, `token_type` = `bearer`, `expires_in` (seconds), and `user` = `{id, email, full_name, role, location}`.

## Authenticated endpoints

| Method | Path | Allowed role | Scope and behavior | Status |
| --- | --- | --- | --- | --- |
| GET | `/api/auth/me` | any signed-in | Returns current user profile and assigned location for retailers | verified |
| POST | `/api/reservations` | customer | Creates reservation owned by caller. Body: `offer_id`, `area_sqft`, `waste_percent`. Returns 201 with reference and QR. 409 `insufficient_stock` | verified |
| GET | `/api/reservations/{reference}` | owner customer, owning retailer, admin | Pickup pass and status. Others get 404 `reservation_not_found` | verified |
| POST | `/api/reservations/{reference}/cancel` | owning customer | Cancels a reserved reservation. Completed returns 409 `completed_sale`. Idempotent for cancelled. Others get 404 | verified |
| GET | `/api/retailer/locations` | retailer | List of the caller's assigned location only | verified |
| GET | `/api/retailer/locations/{location_id}/inventory` | retailer | Inventory and reservations for the caller's store. Other store returns 403 | verified |
| PUT | `/api/retailer/lots/{lot_id}/stock` | retailer | Body `on_hand_boxes` (0 to 100000). Rejects below held with 409 `held_stock_protected`. Other store lot returns 404 | verified |
| POST | `/api/retailer/lots/{lot_id}/sold-out` | retailer | Sets on hand to held quantity. Other store lot returns 404 | verified |
| POST | `/api/retailer/reservations/{reference}/confirm` | retailer | Completes sale for caller's store only, idempotent, records commission once. Cancelled returns 409 | verified |
| GET | `/api/admin/overview` | admin | Metrics and referral ledger | verified |
| POST | `/api/demo/reset` | admin | Restores seed stock, clears reservations, resets sequence. Registered only when `SEED_DEMO_DATA=true` | verified |

Baseline note: before this phase all of the above were public. Every test and walkthrough step now uses authenticated identities; no protected route relies on open access.

## Response shapes

Request and response models are defined in `backend/app/schemas.py`. Key shapes:

- `OfferSummary`: id, name, flooring_type, image_url, deal_tag, price_per_sqft, sqft_per_box, store_name, city, address, location_id, on_hand_boxes, held_boxes, available_boxes, last_stock_checked_at.
- `OfferQuote`: OfferSummary plus required_boxes, sqft_with_waste, project_total, deposit_amount, balance_amount, lowest_total, can_reserve.
- `ReservationOut`: reference, status, customer_name, offer summary subset, area_sqft, waste_percent, sqft_with_waste, quantity_boxes, project_total, deposit_amount, balance_amount, qr_payload, qr_code_svg (data URI), created_at, completed_at, cancelled_at.
- `RetailerInventoryResponse`: location, lots, reservations.
- `CompleteSaleResponse`: reservation and updated lot summary.
- `AdminOverview`: metrics (totals, counts, completed sales total, commission earned, pending commission), referrals with commission_state, commission_rate, currency.
- `UserOut`: id, email, full_name, role, location or null.

## Errors

| Status | Meaning | Shape |
| --- | --- | --- |
| 401 | Missing, invalid, or expired token; bad login | `{"detail": ...}` |
| 403 | Authenticated but wrong role or wrong store | `{"detail": ...}` |
| 404 | Resource missing or hidden from caller | `{"detail": ..., "code": ...}` |
| 409 | Business conflict: insufficient stock, held stock protected, completed sale, duplicate email | `{"detail": ..., "code": ...}` |
| 422 | Validation error | FastAPI validation detail list |
| 429 | Rate limit on login or register | `{"detail": ...}` with `Retry-After` header |

Codes seen in service errors include `offer_not_found`, `location_not_found`, `reservation_not_found`, `insufficient_stock`, `held_stock_protected`, `completed_sale`.

## OpenAPI and routing

- Tags: Authentication, Customer, Retailer, Admin, Demo, System.
- Swagger UI at `/docs` with persisted authorization, try-it-out, and request duration enabled in development and test. ReDoc at `/redoc`. All three docs routes (`/docs`, `/redoc`, `/openapi.json`) are disabled when `ENVIRONMENT` is `production` or `staging`.
- CORS allows configured origins and methods GET, POST, PUT, OPTIONS with `Authorization` and `Content-Type` headers.
- Security headers are set in `backend/app/main.py`: nosniff, frame deny, referrer no-referrer, permissions policy, cross-origin opener policy, no-store cache, and HSTS on HTTPS. The web app's Nginx config adds a Content-Security-Policy and `server_tokens off`.
- MCP tool mapping: [mcp-server.md](mcp-server.md).
- Business effects of each write: [business-rules.md](../04-project-context/business-rules.md).
