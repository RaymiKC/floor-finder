from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.orm import Session

from .. import admin_service, models, platform_settings_service, schemas, services
from ..auth_deps import require_platform_admin, require_role
from ..database import get_db

router = APIRouter(prefix="/admin", tags=["Admin"])


@router.get(
    "/overview",
    response_model=schemas.AdminOverview,
    summary="View referral metrics and commission ledger",
)
def get_overview(
    current_user: models.User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> schemas.AdminOverview:
    return services.get_admin_overview(db)


@router.get(
    "/stores",
    response_model=list[schemas.StoreOut],
    summary="List stores",
)
def list_stores(
    current_user: models.User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> list[schemas.StoreOut]:
    return admin_service.list_stores(db)


@router.post(
    "/stores",
    response_model=schemas.StoreOut,
    status_code=status.HTTP_201_CREATED,
    summary="Create a store",
)
def create_store(
    payload: schemas.StoreCreate,
    current_user: models.User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> schemas.StoreOut:
    return admin_service.create_store(db, payload)


@router.patch(
    "/stores/{store_id}",
    response_model=schemas.StoreOut,
    summary="Update a store profile and active state",
)
def update_store(
    store_id: int,
    payload: schemas.StoreUpdate,
    current_user: models.User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> schemas.StoreOut:
    return admin_service.update_store(db, store_id, payload)


@router.get(
    "/users",
    response_model=list[schemas.AdminUserOut],
    summary="List user accounts",
)
def list_users(
    current_user: models.User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> list[schemas.AdminUserOut]:
    return admin_service.list_users(db)


@router.post(
    "/users",
    response_model=schemas.AdminUserOut,
    status_code=status.HTTP_201_CREATED,
    summary="Create a retailer or admin account",
)
def create_user(
    payload: schemas.AdminUserCreate,
    current_user: models.User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> schemas.AdminUserOut:
    return admin_service.create_user(db, current_user, payload)


@router.patch(
    "/users/{user_id}",
    response_model=schemas.AdminUserOut,
    summary="Update a user account",
)
def update_user(
    user_id: int,
    payload: schemas.AdminUserUpdate,
    current_user: models.User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> schemas.AdminUserOut:
    return admin_service.update_user(db, current_user, user_id, payload)


@router.get(
    "/reservations",
    response_model=list[schemas.AdminReferral],
    summary="List reservations for the commission ledger",
)
def list_reservations(
    status_filter: schemas.ReservationStatus | None = Query(default=None, alias="status"),
    payment_status: schemas.PaymentStatus | None = None,
    location_id: int | None = Query(default=None, gt=0),
    current_user: models.User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> list[schemas.AdminReferral]:
    return services.list_admin_reservations(
        db,
        status=status_filter,
        payment_status=payment_status,
        location_id=location_id,
    )


@router.get(
    "/reservations/export",
    summary="Export the filtered commission ledger as CSV",
)
def export_reservations(
    status_filter: schemas.ReservationStatus | None = Query(default=None, alias="status"),
    payment_status: schemas.PaymentStatus | None = None,
    location_id: int | None = Query(default=None, gt=0),
    current_user: models.User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> Response:
    csv_text = services.admin_reservations_csv(
        db,
        status=status_filter,
        payment_status=payment_status,
        location_id=location_id,
    )
    return Response(
        content=csv_text,
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": 'attachment; filename="floorfinder-reservations.csv"'
        },
    )


@router.post(
    "/reservations/{reference}/refund",
    response_model=schemas.ReservationOut,
    summary="Refund a paid reservation and cancel it",
)
def refund_reservation(
    reference: str,
    current_user: models.User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> schemas.ReservationOut:
    return services.refund_reservation_admin(db, reference)


@router.get(
    "/platform-settings",
    response_model=schemas.PlatformSettingsOut,
    summary="View platform configuration (platform administrators only)",
)
def get_platform_settings(
    current_user: models.User = Depends(require_platform_admin),
    db: Session = Depends(get_db),
) -> schemas.PlatformSettingsOut:
    return platform_settings_service.get_platform_settings(db)


@router.patch(
    "/platform-settings",
    response_model=schemas.PlatformSettingsOut,
    summary="Update platform configuration (platform administrators only)",
)
def update_platform_settings(
    payload: schemas.PlatformSettingsUpdate,
    current_user: models.User = Depends(require_platform_admin),
    db: Session = Depends(get_db),
) -> schemas.PlatformSettingsOut:
    return platform_settings_service.update_platform_settings(
        db, current_user, payload
    )
