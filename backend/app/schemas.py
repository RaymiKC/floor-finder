from datetime import datetime
from typing import Literal

from pydantic import BaseModel, EmailStr, Field, field_validator

ReservationStatus = Literal["reserved", "completed", "cancelled"]
CommissionState = Literal["earned", "pending", "void"]
UserRole = Literal["customer", "retailer", "admin"]


class MetaOut(BaseModel):
    cities: list[str]
    flooring_types: list[str]
    waste_options: list[int]
    box_coverage_sqft: int
    deposit_rate: float
    currency: str
    location_count: int
    store_count: int


class SearchCriteria(BaseModel):
    city: str
    flooring_type: str
    area_sqft: float
    waste_percent: float
    required_boxes: int
    sqft_with_waste: float
    sqft_per_box: int


class OfferSummary(BaseModel):
    id: int
    name: str
    flooring_type: str
    image_url: str
    deal_tag: str
    price_per_sqft: float
    sqft_per_box: int
    store_name: str
    city: str
    address: str
    location_id: int
    on_hand_boxes: int
    held_boxes: int
    available_boxes: int
    last_stock_checked_at: datetime


class OfferQuote(OfferSummary):
    required_boxes: int
    sqft_with_waste: float
    project_total: float
    deposit_amount: float
    balance_amount: float
    lowest_total: bool = False
    can_reserve: bool


class SearchResponse(BaseModel):
    criteria: SearchCriteria
    offers: list[OfferQuote]
    result_count: int


class ReservationCreate(BaseModel):
    offer_id: int = Field(gt=0)
    area_sqft: float = Field(gt=0, le=100000)
    waste_percent: float = Field(ge=0, le=50)


class ReservationOffer(BaseModel):
    id: int
    name: str
    flooring_type: str
    image_url: str
    price_per_sqft: float
    sqft_per_box: int
    store_name: str
    city: str
    address: str
    location_id: int


class ReservationOut(BaseModel):
    reference: str
    status: ReservationStatus
    customer_name: str
    offer: ReservationOffer
    area_sqft: float
    waste_percent: float
    sqft_with_waste: float
    quantity_boxes: int
    project_total: float
    deposit_amount: float
    balance_amount: float
    qr_payload: str
    qr_code_svg: str
    created_at: datetime
    completed_at: datetime | None
    cancelled_at: datetime | None


class LocationOut(BaseModel):
    id: int
    store_name: str
    city: str
    address: str
    phone: str


class UserOut(BaseModel):
    id: int
    email: str
    full_name: str
    role: UserRole
    location: LocationOut | None


class RegisterRequest(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=2, max_length=120)
    password: str = Field(min_length=10, max_length=128)

    @field_validator("full_name")
    @classmethod
    def clean_full_name(cls, value: str) -> str:
        cleaned = " ".join(value.split())
        if len(cleaned) < 2:
            raise ValueError("Full name must be at least 2 characters.")
        return cleaned

    @field_validator("password")
    @classmethod
    def strong_password(cls, value: str) -> str:
        checks = [
            any(char.islower() for char in value),
            any(char.isupper() for char in value),
            any(char.isdigit() for char in value),
            any(not char.isalnum() for char in value),
        ]
        if not all(checks):
            raise ValueError(
                "Password must be 10 to 128 characters and include uppercase, lowercase, "
                "a number, and a symbol."
            )
        return value


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int
    user: UserOut


class RetailerInventoryResponse(BaseModel):
    location: LocationOut
    lots: list[OfferSummary]
    reservations: list[ReservationOut]


class StockUpdate(BaseModel):
    on_hand_boxes: int = Field(ge=0, le=100000)


class CompleteSaleResponse(BaseModel):
    reservation: ReservationOut
    lot: OfferSummary


class AdminMetrics(BaseModel):
    total_reservations: int
    active_reservations: int
    completed_count: int
    cancelled_count: int
    completed_sales_total: float
    commission_earned: float
    pending_commission: float


class AdminReferral(BaseModel):
    reference: str
    status: ReservationStatus
    commission_state: CommissionState
    customer_name: str
    offer_id: int
    offer_name: str
    store_name: str
    city: str
    location_id: int
    quantity_boxes: int
    project_total: float
    deposit_amount: float
    balance_amount: float
    commission_amount: float
    created_at: datetime
    completed_at: datetime | None
    cancelled_at: datetime | None


class AdminOverview(BaseModel):
    metrics: AdminMetrics
    referrals: list[AdminReferral]
    commission_rate: float
    currency: str


class DemoResetResponse(BaseModel):
    ok: bool
