from fastapi import APIRouter

from ..config import get_settings
from . import admin, auth, customer, demo, payments, retailer

api_router = APIRouter()
api_router.include_router(auth.router)
api_router.include_router(customer.router)
api_router.include_router(retailer.router)
api_router.include_router(admin.router)
api_router.include_router(payments.router)
if get_settings().seed_demo_data:
    api_router.include_router(demo.router)
