from typing import Literal

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from .. import models, schemas, services
from ..auth_deps import get_current_user, require_role
from ..database import get_db

router = APIRouter(tags=["Customer"])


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
