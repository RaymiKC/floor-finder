from datetime import datetime, timedelta, timezone
from decimal import Decimal

BOX_COVERAGE_SQFT = 25
DEPOSIT_RATE = Decimal("0.05")
CURRENCY = "CAD"
STARTING_REFERENCE = 10245
DEMO_SEQUENCE_NAME = "reservation_reference"

CITY_ORDER = ["Mississauga", "Brampton"]
FLOORING_TYPES = ["Engineered hardwood", "Vinyl plank", "Laminate"]
WASTE_OPTIONS = [0, 5, 10, 15, 20]

DEMO_USERS = [
    {
        "email": "shopper@floorfinder.demo",
        "full_name": "Daniela T.",
        "role": "customer",
        "location_slug": None,
    },
    {
        "email": "retailer@floorfinder.demo",
        "full_name": "Westside Floors - Mississauga",
        "role": "retailer",
        "location_slug": "westside-mississauga",
    },
    {
        "email": "admin@floorfinder.demo",
        "full_name": "FloorFinder Admin",
        "role": "admin",
        "location_slug": None,
    },
]

LOCATION_SEEDS = [
    {
        "slug": "westside-mississauga",
        "store_name": "Westside Floors",
        "city": "Mississauga",
        "address": "1180 Lakeshore Rd E, Mississauga, ON L5E 1G1",
        "phone": "(905) 555-0142",
    },
    {
        "slug": "oak-grain-mississauga",
        "store_name": "Oak & Grain",
        "city": "Mississauga",
        "address": "245 Queensway W, Mississauga, ON L5B 2K9",
        "phone": "(905) 555-0186",
    },
    {
        "slug": "studio-plank-mississauga",
        "store_name": "Studio Plank",
        "city": "Mississauga",
        "address": "88 Port St E, Mississauga, ON L4Z 2A1",
        "phone": "(905) 555-0127",
    },
    {
        "slug": "westside-brampton",
        "store_name": "Westside Floors",
        "city": "Brampton",
        "address": "72 Main St N, Brampton, ON L6X 1M8",
        "phone": "(905) 555-0193",
    },
    {
        "slug": "oak-grain-brampton",
        "store_name": "Oak & Grain",
        "city": "Brampton",
        "address": "410 Steeles Ave E, Brampton, ON L6W 3P8",
        "phone": "(905) 555-0118",
    },
    {
        "slug": "studio-plank-brampton",
        "store_name": "Studio Plank",
        "city": "Brampton",
        "address": "55 Queen St E, Brampton, ON L6V 1A7",
        "phone": "(905) 555-0164",
    },
]

PRODUCT_SEEDS = [
    {
        "name": "Natural Oak",
        "flooring_type": "Engineered hardwood",
        "store_slug": "westside",
        "price": Decimal("4.00"),
        "stock": 30,
        "image_key": "natural-oak",
        "deal_tag": "Clearance",
        "checked_minutes_ago": 12,
    },
    {
        "name": "Smoked Walnut",
        "flooring_type": "Engineered hardwood",
        "store_slug": "oak-grain",
        "price": Decimal("4.65"),
        "stock": 48,
        "image_key": "smoked-walnut",
        "deal_tag": "Overstock",
        "checked_minutes_ago": 26,
    },
    {
        "name": "Nordic Ash",
        "flooring_type": "Engineered hardwood",
        "store_slug": "studio-plank",
        "price": Decimal("5.00"),
        "stock": 35,
        "image_key": "nordic-ash",
        "deal_tag": "Clearance",
        "checked_minutes_ago": 41,
    },
    {
        "name": "Coastal Oak",
        "flooring_type": "Vinyl plank",
        "store_slug": "westside",
        "price": Decimal("2.80"),
        "stock": 60,
        "image_key": "coastal-oak",
        "deal_tag": "Overstock",
        "checked_minutes_ago": 17,
    },
    {
        "name": "Honey Oak",
        "flooring_type": "Vinyl plank",
        "store_slug": "oak-grain",
        "price": Decimal("3.00"),
        "stock": 45,
        "image_key": "honey-oak",
        "deal_tag": "Clearance",
        "checked_minutes_ago": 33,
    },
    {
        "name": "Silver Oak",
        "flooring_type": "Laminate",
        "store_slug": "studio-plank",
        "price": Decimal("2.35"),
        "stock": 50,
        "image_key": "silver-oak",
        "deal_tag": "Clearance",
        "checked_minutes_ago": 49,
    },
]


def build_lot_seeds(reference_time: datetime | None = None) -> list[dict]:
    now = reference_time or datetime.now(timezone.utc)
    lots: list[dict] = []
    for city in CITY_ORDER:
        is_brampton = city == "Brampton"
        for product in PRODUCT_SEEDS:
            location_slug = f"{product['store_slug']}-{city.lower()}"
            lots.append(
                {
                    "slug": f"{location_slug}-{product['image_key']}",
                    "location_slug": location_slug,
                    "name": product["name"],
                    "flooring_type": product["flooring_type"],
                    "price_per_sqft": product["price"]
                    + (Decimal("0.20") if is_brampton else Decimal("0")),
                    "sqft_per_box": BOX_COVERAGE_SQFT,
                    "on_hand_boxes": product["stock"] + (6 if is_brampton else 0),
                    "image_url": f"/images/flooring/{product['image_key']}.webp",
                    "deal_tag": product["deal_tag"],
                    "last_stock_checked_at": now
                    - timedelta(
                        minutes=product["checked_minutes_ago"] + (9 if is_brampton else 0)
                    ),
                }
            )
    return lots
