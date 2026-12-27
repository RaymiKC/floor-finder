from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from .. import services
from ..database import get_db

router = APIRouter(prefix="/payments", tags=["Payments"])


@router.post(
    "/stripe/webhook",
    summary="Receive Stripe webhook events",
    description=(
        "Verifies the Stripe-Signature header against the raw request body before "
        "applying checkout.session.completed and checkout.session.expired events."
    ),
)
async def stripe_webhook(
    request: Request, db: Session = Depends(get_db)
) -> dict:
    payload = await request.body()
    signature = request.headers.get("stripe-signature")
    return services.handle_stripe_webhook(db, payload, signature)
