from typing import Literal

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from .. import models, schemas, services
from ..auth_deps import get_current_user, require_role
from ..database import get_db

router = APIRouter(tags=["Customer"])


@router.get("/stores", response_model=list[schemas.StoreSummary])
def list_stores(db: Session = Depends(get_db)) -> list[schemas.StoreSummary]:
    return services.list_public_stores(db)


@router.get("/stores/{slug}", response_model=schemas.StoreDetail)
def get_store(slug: str, db: Session = Depends(get_db)) -> schemas.StoreDetail:
    return services.get_public_store(db, slug)


@router.get("/meta", response_model=schemas.MetaOut)
def get_meta(db: Session = Depends(get_db)) -> schemas.MetaOut:
    return services.get_meta(db)


@router.get("/offers/search", response_model=schemas.SearchResponse)
def search_offers(
    city: str = Query(min_length=1),
    flooring_type: str = Query(min_length=1),
    area_sqft: float = Query(500, gt=0, le=100000),
    waste_percent: float = Query(10, ge=0, le=50),
    sort: Literal["price", "availability"] = "price",
    db: Session = Depends(get_db),
) -> schemas.SearchResponse:
    return services.search_offers(
        db,
        city=city,
        flooring_type=flooring_type,
        area_sqft=area_sqft,
        waste_percent=waste_percent,
        sort=sort,
    )


@router.get("/offers/{offer_id}", response_model=schemas.OfferQuote)
def get_offer(
    offer_id: int,
    area_sqft: float = Query(500, gt=0, le=100000),
    waste_percent: float = Query(10, ge=0, le=50),
    db: Session = Depends(get_db),
) -> schemas.OfferQuote:
    return services.get_offer_quote(
        db, offer_id, area_sqft=area_sqft, waste_percent=waste_percent
    )


@router.get(
    "/reservations",
    response_model=list[schemas.ReservationOut],
    summary="List your reservations",
)
def list_reservations(
    current_user: models.User = Depends(require_role("customer")),
    db: Session = Depends(get_db),
) -> list[schemas.ReservationOut]:
    return services.list_customer_reservations(db, current_user)


@router.post(
    "/reservations",
    response_model=schemas.ReservationOut,
    status_code=status.HTTP_201_CREATED,
    summary="Reserve boxes from a lot",
)
def create_reservation(
    payload: schemas.ReservationCreate,
    current_user: models.User = Depends(require_role("customer")),
    db: Session = Depends(get_db),
) -> schemas.ReservationOut:
    return services.create_reservation(db, payload, current_user)


@router.get(
    "/reservations/{reference}",
    response_model=schemas.ReservationOut,
    summary="View a reservation pickup pass",
)
def get_reservation(
    reference: str,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> schemas.ReservationOut:
    return services.get_reservation_for_user(db, reference, current_user)


@router.post(
    "/reservations/{reference}/pay",
    response_model=schemas.PayResponse,
    summary="Start or retry the deposit payment",
)
def pay_reservation(
    reference: str,
    current_user: models.User = Depends(require_role("customer")),
    db: Session = Depends(get_db),
) -> schemas.PayResponse:
    return services.pay_reservation(db, reference, current_user)


@router.post(
    "/reservations/{reference}/cancel",
    response_model=schemas.ReservationOut,
    summary="Cancel your reservation",
)
def cancel_reservation(
    reference: str,
    current_user: models.User = Depends(require_role("customer")),
    db: Session = Depends(get_db),
) -> schemas.ReservationOut:
    return services.cancel_reservation(db, reference, current_user)
