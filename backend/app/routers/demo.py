from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from .. import models, schemas, services
from ..auth_deps import require_role
from ..database import get_db

router = APIRouter(prefix="/demo", tags=["Demo"])


@router.post(
    "/reset",
    response_model=schemas.DemoResetResponse,
    summary="Reset sample inventory and clear reservations (admin only)",
)
def reset_demo(
    current_user: models.User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> schemas.DemoResetResponse:
    services.reset_demo(db)
    return schemas.DemoResetResponse(ok=True)
