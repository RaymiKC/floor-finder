# Demo data

Summary of seed data in `backend/app/seed_data.py` and the sample walkthrough. Seed code is authoritative for exact values. Demo logins list email and role. The demo-only seed password is documented in `README.md`; real secrets are never documented.

## Sample locations (6)

| Slug | Store | City | Address | Phone |
| --- | --- | --- | --- | --- |
| `westside-mississauga` | Westside Floors | Mississauga | 1180 Lakeshore Rd E | (905) 555-0142 |
| `oak-grain-mississauga` | Oak & Grain | Mississauga | 245 Queensway W | (905) 555-0186 |
| `studio-plank-mississauga` | Studio Plank | Mississauga | 88 Port St E | (905) 555-0127 |
| `westside-brampton` | Westside Floors | Brampton | 72 Main St N | (905) 555-0193 |
| `oak-grain-brampton` | Oak & Grain | Brampton | 410 Steeles Ave E | (905) 555-0118 |
| `studio-plank-brampton` | Studio Plank | Brampton | 55 Queen St E | (905) 555-0164 |

## Sample products (6 products x 2 cities = 12 lots)

Mississauga base values. Brampton lots add $0.20 per sq ft, add 6 on-hand boxes, and are stock-checked 9 minutes earlier.

| Product | Type | Store | Price per sq ft | On hand | Deal tag | Checked (min ago) |
| --- | --- | --- | --- | --- | --- | --- |
| Natural Oak | Engineered hardwood | Westside Floors | $4.00 | 30 | Clearance | 12 |
| Smoked Walnut | Engineered hardwood | Oak & Grain | $4.65 | 48 | Overstock | 26 |
| Nordic Ash | Engineered hardwood | Studio Plank | $5.00 | 35 | Clearance | 41 |
| Coastal Oak | Vinyl plank | Westside Floors | $2.80 | 60 | Overstock | 17 |
| Honey Oak | Vinyl plank | Oak & Grain | $3.00 | 45 | Clearance | 33 |
| Silver Oak | Laminate | Studio Plank | $2.35 | 50 | Clearance | 49 |

- All lots use 25 sq ft per box. Images map to `/images/flooring/<image-key>.webp` in `frontend/public/images/flooring/`.
- Slugs combine location slug and image key, for example `westside-mississauga-natural-oak`.

## Demo accounts (`verified`)

Seeded in `DEMO_USERS` in `backend/app/seed_data.py`. Login, demo-account sign-in, and registration were verified by the Playwright walkthrough on 2026-12-26.

| Email | Role | Scope | Display name |
| --- | --- | --- | --- |
| `shopper@floorfinder.demo` | customer | Own reservations | Daniela T. |
| `retailer@floorfinder.demo` | retailer | Westside Floors, Mississauga (`westside-mississauga`) | Westside Floors - Mississauga |
| `admin@floorfinder.demo` | admin | All stores, admin overview, demo reset | FloorFinder Admin |

- Passwords come from environment or config at seed time (`DEMO_USER_PASSWORD`). The public demo-only default is in `README.md`; do not add it or any real secret here. Change the demo password through environment configuration before sharing or deploying.
- New customer signups via `POST /api/auth/register` get role `customer`.

## Sample flow values (`verified` at baseline)

Search defaults: Mississauga, Engineered hardwood, 500 sq ft, 10 percent waste.

- Required boxes: 22. Three lots cover 22 boxes at baseline; Natural Oak is lowest at $2,200 total.
- Reserve Natural Oak: 22 boxes, total $2,200.00, deposit $110.00, balance $2,090.00, reference `FF-10245`.
- Retailer (Westside Mississauga): Natural Oak shows 30 on hand, 22 held, 8 available. Attempts to set on hand below 22 are rejected. Sold out sets on hand to 22 while the hold remains.
- Confirm sale: status `completed`; Natural Oak becomes 8 on hand, 0 held, 8 available; completed activity row appears.
- Admin: `FF-10245` shows Reserved then Completed. Sale total $2,200, commission earned $110 once. Repeat confirmation leaves commission at $110.
- Next reservation after the sample takes `FF-10246`. Reset restores seeds and sets the next reference back to `FF-10245`.

## Walkthrough context

- Baseline screenshots are in `docs/screenshots/` (15 files, desktop and mobile).
- New Playwright artifacts go under `09-artifacts/`; expected names are routed in [09-artifacts/README.md](../09-artifacts/README.md).
- Demo steps and product scope: [product-overview.md](product-overview.md). Rules behind the numbers: [business-rules.md](business-rules.md).
