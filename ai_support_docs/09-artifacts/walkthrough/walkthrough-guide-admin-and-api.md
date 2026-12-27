# FloorFinder walkthrough guide (continued)

Pages 1 to 6 are in [walkthrough-guide.md](walkthrough-guide.md).

## Page 7 - Admin workspace (`/admin`)

**Purpose:** track referrals and commission. Requires the admin role.

**Functions:**

| Area | What to read | Expected result |
| --- | --- | --- |
| KPI cards | Reservations, Completed sales, Commission earned, Pending commission | After FF-10245 completes: 1 reservation, $2,200 completed, $110 earned, $0 pending |
| Referral activity | Ledger row: referral, store, sale value, commission, status, created time | FF-10245 shows Completed and Earned $110 |
| Idempotency | Repeat the retailer confirmation (API or MCP) and reload admin | Commission remains $110; sales remain $2,200; one referral row |
| Commission model | Sample equation | 22 x 25 x $4.00 = $2,200 -> $110 deposit -> $110 earned once at pickup |
| Open retailer workspace | Opens login for retailer role | Admin cannot enter the retailer workspace without switching accounts |
| Demo guide reset | Open Demo guide and choose Reset demo -> Yes, reset | Restores stock, clears reservations, resets next reference to FF-10245, and signs out |

## Page 8 - Access restricted and route guards

**Purpose:** enforce role boundaries in the browser as a convenience on top of server-side authorization.

**Functions:**

- Visiting `/retailer` or `/admin` as a guest redirects to `/login?next=...`.
- Signing in with the wrong role shows **This area needs an admin/retailer account.** with **Switch account** and **Back to my workspace**.
- Switch account opens login with an explanation; signing in with the correct role replaces the session and returns to the requested page.
- The server still enforces every rule if a caller bypasses the UI.

## Page 9 - Swagger UI (`http://127.0.0.1:8000/docs`)

**Purpose:** inspect and execute every API endpoint interactively. Available in development and test; disabled in production and staging.

1. Open `/docs`.
2. Click **Authorize**.
3. Enter `admin@floorfinder.demo` and the demo password (or another role, depending on the endpoint you want to test).
4. Click **Authorize**, then **Close**.
5. Expand **Admin -> GET /api/admin/overview**.
6. If prompted, click **Try it out** (the API config enables try-it-out by default).
7. Click **Execute**.

**Expected result:** status `200` with JSON containing `metrics`, `commission_earned`, `pending_commission`, `referrals`, `commission_rate`, and `currency`.

Notes:

- Public endpoints (`/api/meta`, `/api/offers/search`, `/api/offers/{offer_id}`, `/api/auth/register`, `/api/auth/login`) work without authorizing.
- Protected endpoints show a lock icon and return `401` without a token or `403` for the wrong role.
- Do not copy bearer tokens into screenshots, reports, or chat.

## API function checklist (curl or HTTP client)

Set an environment variable for the token so it is not placed in shell history files:

```powershell
$login = Invoke-RestMethod -Method Post -Uri 'http://127.0.0.1:8000/api/auth/login' `
  -ContentType 'application/x-www-form-urlencoded' `
  -Body @{ username = 'shopper@floorfinder.demo'; password = $env:FLOORFINDER_DEMO_PASSWORD }
$headers = @{ Authorization = "Bearer $($login.access_token)" }
Invoke-RestMethod -Uri 'http://127.0.0.1:8000/api/auth/me' -Headers $headers
```

| Function | Endpoint | Role |
| --- | --- | --- |
| Register customer | `POST /api/auth/register` | Public |
| Login | `POST /api/auth/login` | Public |
| Current profile | `GET /api/auth/me` | Any authenticated |
| Search | `GET /api/offers/search` | Public |
| Quote | `GET /api/offers/{id}` | Public |
| Reserve | `POST /api/reservations` | Customer |
| View pickup pass | `GET /api/reservations/{reference}` | Owner, assigned retailer, admin |
| Cancel | `POST /api/reservations/{reference}/cancel` | Customer owner |
| Retailer inventory | `GET /api/retailer/locations/{id}/inventory` | Assigned retailer |
| Edit stock | `PUT /api/retailer/lots/{id}/stock` | Assigned retailer |
| Sold out | `POST /api/retailer/lots/{id}/sold-out` | Assigned retailer |
| Confirm sale | `POST /api/retailer/reservations/{reference}/confirm` | Assigned retailer |
| Admin overview | `GET /api/admin/overview` | Admin |
| Reset demo | `POST /api/demo/reset` | Admin; route registered only when `SEED_DEMO_DATA=true` |

## MCP function checklist

The MCP server exposes the same capabilities over stdio. Obtain a bearer token through `/api/auth/login`, set `FLOORFINDER_API_TOKEN`, and start `python -m floorfinder_mcp.server` from `mcp_server/` (see `mcp_server/README.md`).

| Tool | Role / mode | Function |
| --- | --- | --- |
| `get_meta`, `search_offers`, `get_offer` | Public, always available | Catalog search and quoting |
| `get_my_profile`, `get_reservation` | Authenticated, read-only | Profile and reservation lookup |
| `get_retailer_locations`, `get_retailer_inventory`, `get_admin_overview` | Authenticated, read-only | Store and admin reporting |
| `create_reservation`, `cancel_reservation` | Customer, writes enabled | Manage own reservation |
| `update_stock`, `mark_sold_out`, `confirm_sale` | Retailer, writes enabled | Store operations |
| `reset_demo` | Admin, writes enabled | Restore sample data |

The API enforces every role and ownership check. Write tools are not even registered unless `FLOORFINDER_MCP_ALLOW_WRITES=1`.

## Mobile behavior

At 390 px wide:

- The header moves the role switcher to a second row and compacts the account controls.
- Search, login, offers, reserve, pickup pass, retailer, and admin pages stack into a single column with no horizontal overflow.
- The referral ledger becomes stacked cards instead of a table.
- Dialogs fit within the viewport.

Verified by the Playwright mobile pass (`64/64` checks total).
