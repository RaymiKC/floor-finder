from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from .. import models, schemas, services
from ..auth_deps import require_role
from ..database import get_db

router = APIRouter(prefix="/retailer", tags=["Retailer"])


def _require_assigned_location(user: models.User) -> int:
    if user.location_id is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This retailer account is not assigned to a store location.",
        )
    return user.location_id


@router.get(
    "/locations",
    response_model=list[schemas.LocationOut],
    summary="List the retailer's assigned store location",
)
def list_locations(
    current_user: models.User = Depends(require_role("retailer")),
    db: Session = Depends(get_db),
) -> list[schemas.LocationOut]:
    location_id = _require_assigned_location(current_user)
    return [loc for loc in services.get_locations(db) if loc.id == location_id]


@router.get(
    "/locations/{location_id}/inventory",
    response_model=schemas.RetailerInventoryResponse,
    summary="View inventory and reservations for the assigned store",
)
def get_inventory(
    location_id: int,
    current_user: models.User = Depends(require_role("retailer")),
    db: Session = Depends(get_db),
) -> schemas.RetailerInventoryResponse:
    assigned_location_id = _require_assigned_location(current_user)
    if location_id != assigned_location_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only view inventory for your assigned store.",
        )
    return services.get_retailer_inventory(db, location_id)


@router.put(
    "/lots/{lot_id}/stock",
    response_model=schemas.OfferSummary,
    summary="Update boxes on hand for one of your lots",
)
def update_stock(
    lot_id: int,
    payload: schemas.StockUpdate,
    current_user: models.User = Depends(require_role("retailer")),
    db: Session = Depends(get_db),
) -> schemas.OfferSummary:
    location_id = _require_assigned_location(current_user)
    return services.update_stock(
        db, lot_id, payload.on_hand_boxes, location_id=location_id
    )


@router.post(
    "/lots/{lot_id}/sold-out",
    response_model=schemas.OfferSummary,
    summary="Mark one of your lots sold out",
)
def mark_sold_out(
    lot_id: int,
    current_user: models.User = Depends(require_role("retailer")),
    db: Session = Depends(get_db),
) -> schemas.OfferSummary:
    location_id = _require_assigned_location(current_user)
    return services.mark_sold_out(db, lot_id, location_id=location_id)


@router.post(
    "/reservations/{reference}/confirm",
    response_model=schemas.CompleteSaleResponse,
    summary="Confirm a pickup and complete the sale",
)
def confirm_sale(
    reference: str,
    current_user: models.User = Depends(require_role("retailer")),
    db: Session = Depends(get_db),
) -> schemas.CompleteSaleResponse:
    location_id = _require_assigned_location(current_user)
    return services.complete_sale(db, reference, location_id=location_id)
