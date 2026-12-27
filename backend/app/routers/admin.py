from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from .. import models, schemas, services
from ..auth_deps import require_role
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
