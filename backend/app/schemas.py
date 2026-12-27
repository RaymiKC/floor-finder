import re
from datetime import datetime
from typing import Literal
from urllib.parse import urlparse

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

ReservationStatus = Literal[
    "pending_payment", "reserved", "completed", "cancelled", "expired"
]
PaymentStatus = Literal[
    "unpaid", "paid", "refund_pending", "refunded", "not_required", "failed"
]
PaymentProviderName = Literal["manual", "stripe"]
CommissionState = Literal["earned", "pending", "void"]
UserRole = Literal["customer", "retailer", "admin"]
AdminCreatableRole = Literal["retailer", "admin"]

_SLUG_PATTERN = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
_PHONE_PATTERN = re.compile(r"^[0-9+()\-.\s]{5,40}$")
_SKU_PATTERN = re.compile(r"^[A-Za-z0-9._-]{1,60}$")


def validate_strong_password(value: str) -> str:
    if len(value) < 10 or len(value) > 128:
        raise ValueError(
            "Password must be 10 to 128 characters and include uppercase, lowercase, "
            "a number, and a symbol."
        )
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


def clean_full_name(value: str) -> str:
    cleaned = " ".join(value.split())
    if len(cleaned) < 2:
        raise ValueError("Full name must be at least 2 characters.")
    return cleaned


def clean_phone(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = " ".join(value.split())
    if not cleaned:
        return None
    if not _PHONE_PATTERN.fullmatch(cleaned):
        raise ValueError("Phone number must be 5 to 40 characters of digits and phone symbols.")
    return cleaned


def validate_image_url(value: str) -> str:
    cleaned = value.strip()
    if not cleaned or len(cleaned) > 200:
        raise ValueError("Image URL is required and must be at most 200 characters.")
    if any(char.isspace() for char in cleaned):
        raise ValueError("Image URL cannot contain whitespace.")
    if cleaned.startswith("/"):
        if cleaned.startswith("//"):
            raise ValueError("Image URL must be an http(s) URL or a site-relative path.")
        return cleaned
    parsed = urlparse(cleaned)
    if parsed.scheme in {"http", "https"} and parsed.netloc:
        return cleaned
    raise ValueError("Image URL must be an http(s) URL or a site-relative path.")


def clean_sku(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    if not cleaned:
        return None
    if not _SKU_PATTERN.fullmatch(cleaned):
        raise ValueError("SKU must be 1 to 60 letters, digits, dots, dashes, or underscores.")
    return cleaned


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
    description: str | None = None
    sku: str | None = None
    is_active: bool = True


class StoreSummary(BaseModel):
    id: int
    slug: str
    store_name: str
    city: str
    address: str
    phone: str
    description: str | None = None
    hours: str | None = None
    lot_count: int = 0


class StoreDetail(StoreSummary):
    lots: list[OfferSummary] = []


class MetaOut(BaseModel):
    cities: list[str]
    flooring_types: list[str]
    waste_options: list[int]
    box_coverage_sqft: int
    deposit_rate: float
    currency: str
    location_count: int
    store_count: int
    stores: list[StoreSummary] = []


class SearchCriteria(BaseModel):
    city: str
    flooring_type: str
    area_sqft: float
    waste_percent: float
    required_boxes: int
    sqft_with_waste: float
    sqft_per_box: int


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
    payment_status: PaymentStatus
    payment_provider: PaymentProviderName
    customer_name: str
    offer: ReservationOffer
    area_sqft: float
    waste_percent: float
    sqft_with_waste: float
    quantity_boxes: int
    project_total: float
    deposit_amount: float
    balance_amount: float
    pickup_code: str | None = None
    checkout_url: str | None = None
    qr_payload: str | None = None
    qr_code_svg: str | None = None
    expires_at: datetime | None = None
    paid_at: datetime | None = None
    refunded_at: datetime | None = None
    pickup_verified_at: datetime | None = None
    created_at: datetime
    completed_at: datetime | None
    cancelled_at: datetime | None


class PayResponse(BaseModel):
    checkout_url: str
    expires_at: datetime


class PickupConfirm(BaseModel):
    pickup_code: str = Field(min_length=1, max_length=32)


class LocationOut(BaseModel):
    id: int
    store_name: str
    city: str
    address: str
    phone: str


class StoreOut(BaseModel):
    id: int
    slug: str
    store_name: str
    city: str
    address: str
    phone: str
    description: str | None = None
    hours: str | None = None
    is_active: bool
    updated_at: datetime | None = None
    lot_count: int = 0


class StoreCreate(BaseModel):
    store_name: str = Field(min_length=2, max_length=120)
    city: str = Field(min_length=2, max_length=80)
    address: str = Field(min_length=5, max_length=200)
    phone: str = Field(min_length=5, max_length=40)
    slug: str | None = Field(default=None, max_length=80)
    description: str | None = Field(default=None, max_length=500)
    hours: str | None = Field(default=None, max_length=200)
    is_active: bool = True

    @field_validator("store_name", "city", "address", "phone")
    @classmethod
    def clean_required_text(cls, value: str) -> str:
        cleaned = " ".join(value.split())
        if len(cleaned) < 2:
            raise ValueError("This field must not be blank.")
        return cleaned

    @field_validator("slug")
    @classmethod
    def clean_slug(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip().lower()
        if not cleaned:
            return None
        if len(cleaned) < 3 or not _SLUG_PATTERN.fullmatch(cleaned):
            raise ValueError("Slug must use lowercase letters, digits, and single dashes.")
        return cleaned

    @field_validator("description", "hours")
    @classmethod
    def clean_optional_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class StoreUpdate(BaseModel):
    store_name: str | None = Field(default=None, min_length=2, max_length=120)
    city: str | None = Field(default=None, min_length=2, max_length=80)
    address: str | None = Field(default=None, min_length=5, max_length=200)
    phone: str | None = Field(default=None, min_length=5, max_length=40)
    description: str | None = Field(default=None, max_length=500)
    hours: str | None = Field(default=None, max_length=200)
    is_active: bool | None = None

    @field_validator("store_name", "city", "address", "phone")
    @classmethod
    def clean_required_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = " ".join(value.split())
        if len(cleaned) < 2:
            raise ValueError("This field must not be blank.")
        return cleaned

    @field_validator("description", "hours")
    @classmethod
    def clean_optional_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class UserOut(BaseModel):
    id: int
    email: str
    full_name: str
    role: UserRole
    location: LocationOut | None
    phone: str | None = None
    is_platform_admin: bool = False


class AdminUserOut(UserOut):
    is_active: bool
    created_at: datetime


class RegisterRequest(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=2, max_length=120)
    password: str = Field(min_length=10, max_length=128)

    @field_validator("full_name")
    @classmethod
    def clean_full_name(cls, value: str) -> str:
        return clean_full_name(value)

    @field_validator("password")
    @classmethod
    def strong_password(cls, value: str) -> str:
        return validate_strong_password(value)


class AdminUserCreate(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=2, max_length=120)
    phone: str | None = Field(default=None, max_length=40)
    password: str = Field(min_length=10, max_length=128)
    role: AdminCreatableRole
    location_id: int | None = Field(default=None, gt=0)
    is_platform_admin: bool = False

    @field_validator("full_name")
    @classmethod
    def clean_full_name(cls, value: str) -> str:
        return clean_full_name(value)

    @field_validator("phone")
    @classmethod
    def clean_phone(cls, value: str | None) -> str | None:
        return clean_phone(value)

    @field_validator("password")
    @classmethod
    def strong_password(cls, value: str) -> str:
        return validate_strong_password(value)


class AdminUserUpdate(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=120)
    phone: str | None = Field(default=None, max_length=40)
    role: UserRole | None = None
    location_id: int | None = Field(default=None, gt=0)
    is_active: bool | None = None
    password: str | None = Field(default=None, min_length=10, max_length=128)
    is_platform_admin: bool | None = None

    @field_validator("full_name")
    @classmethod
    def clean_full_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return clean_full_name(value)

    @field_validator("phone")
    @classmethod
    def clean_phone(cls, value: str | None) -> str | None:
        return clean_phone(value)

    @field_validator("password")
    @classmethod
    def strong_password(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return validate_strong_password(value)


class ProfileUpdate(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=120)
    phone: str | None = Field(default=None, max_length=40)

    @field_validator("full_name")
    @classmethod
    def clean_full_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return clean_full_name(value)

    @field_validator("phone")
    @classmethod
    def clean_phone(cls, value: str | None) -> str | None:
        return clean_phone(value)


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    token: str = Field(min_length=10, max_length=200)
    new_password: str = Field(min_length=10, max_length=128)

    @field_validator("new_password")
    @classmethod
    def strong_password(cls, value: str) -> str:
        return validate_strong_password(value)


class MessageResponse(BaseModel):
    detail: str


SecretSettingKey = Literal["stripe_secret_key", "stripe_webhook_secret", "smtp_password"]


class SecretSettingState(BaseModel):
    configured: bool
    overridden: bool


class PlatformSecretsOut(BaseModel):
    stripe_secret_key: SecretSettingState
    stripe_webhook_secret: SecretSettingState
    smtp_password: SecretSettingState


class PlatformSettingsValues(BaseModel):
    payments_provider: PaymentProviderName
    frontend_url: str
    reservation_hold_minutes: int
    smtp_host: str
    smtp_port: int
    smtp_username: str
    smtp_from: str
    smtp_starttls: bool
    login_max_attempts: int
    login_ip_max_attempts: int
    login_window_seconds: int
    register_max_attempts: int
    register_window_seconds: int
    password_reset_max_attempts: int
    password_reset_window_seconds: int
    log_level: str


class PlatformSettingAuditOut(BaseModel):
    id: int
    key: str
    action: str
    changed_by_email: str | None = None
    changed_at: datetime


class PlatformSettingsOut(BaseModel):
    values: PlatformSettingsValues
    secrets: PlatformSecretsOut
    overridden_keys: list[str]
    ignored_keys: list[str] = Field(default_factory=list)
    history: list[PlatformSettingAuditOut]


class PlatformSettingsUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    payments_provider: PaymentProviderName | None = None
    frontend_url: str | None = Field(default=None, max_length=255)
    reservation_hold_minutes: int | None = Field(default=None, ge=30, le=1440)
    stripe_secret_key: str | None = Field(default=None, max_length=500)
    stripe_webhook_secret: str | None = Field(default=None, max_length=500)
    smtp_host: str | None = Field(default=None, max_length=255)
    smtp_port: int | None = Field(default=None, ge=1, le=65535)
    smtp_username: str | None = Field(default=None, max_length=254)
    smtp_password: str | None = Field(default=None, max_length=500)
    smtp_from: str | None = Field(default=None, max_length=254)
    smtp_starttls: bool | None = None
    login_max_attempts: int | None = Field(default=None, ge=1, le=50)
    login_ip_max_attempts: int | None = Field(default=None, ge=1, le=500)
    login_window_seconds: int | None = Field(default=None, ge=60, le=86400)
    register_max_attempts: int | None = Field(default=None, ge=1, le=100)
    register_window_seconds: int | None = Field(default=None, ge=60, le=86400)
    password_reset_max_attempts: int | None = Field(default=None, ge=1, le=100)
    password_reset_window_seconds: int | None = Field(default=None, ge=60, le=86400)
    log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR"] | None = None
    clear_secrets: list[SecretSettingKey] = Field(default_factory=list)

    @field_validator("frontend_url")
    @classmethod
    def clean_frontend_url(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip().rstrip("/")
        if any(char.isspace() for char in cleaned):
            raise ValueError("Frontend URL cannot contain whitespace or line breaks.")
        parsed = urlparse(cleaned)
        if parsed.scheme not in {"http", "https"} or not parsed.netloc:
            raise ValueError("Frontend URL must be an http(s) URL.")
        return cleaned

    @field_validator("smtp_host", "smtp_username", "smtp_from")
    @classmethod
    def clean_optional_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if "\r" in cleaned or "\n" in cleaned:
            raise ValueError("This field cannot contain line breaks.")
        return cleaned

    @field_validator("stripe_secret_key", "stripe_webhook_secret")
    @classmethod
    def clean_stripe_secret(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @field_validator("smtp_password")
    @classmethod
    def clean_smtp_password(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return value if value.strip() else None


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int
    user: UserOut


class LotCreate(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    flooring_type: str = Field(min_length=2, max_length=80)
    price_per_sqft: float = Field(gt=0, le=100000)
    sqft_per_box: int = Field(default=25, ge=1, le=1000)
    on_hand_boxes: int = Field(ge=0, le=100000)
    image_url: str = Field(min_length=1, max_length=200)
    deal_tag: str = Field(min_length=1, max_length=40)
    description: str | None = Field(default=None, max_length=500)
    sku: str | None = Field(default=None, max_length=60)
    is_active: bool = True

    @field_validator("name", "flooring_type")
    @classmethod
    def clean_name_or_type(cls, value: str) -> str:
        cleaned = " ".join(value.split())
        if len(cleaned) < 2:
            raise ValueError("This field must be at least 2 characters.")
        return cleaned

    @field_validator("deal_tag")
    @classmethod
    def clean_deal_tag(cls, value: str) -> str:
        cleaned = " ".join(value.split())
        if not cleaned:
            raise ValueError("This field is required.")
        return cleaned

    @field_validator("price_per_sqft")
    @classmethod
    def round_price(cls, value: float) -> float:
        return round(float(value), 2)

    @field_validator("image_url")
    @classmethod
    def clean_image_url(cls, value: str) -> str:
        return validate_image_url(value)

    @field_validator("description")
    @classmethod
    def clean_description(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @field_validator("sku")
    @classmethod
    def clean_sku(cls, value: str | None) -> str | None:
        return clean_sku(value)


class LotUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    flooring_type: str | None = Field(default=None, min_length=2, max_length=80)
    price_per_sqft: float | None = Field(default=None, gt=0, le=100000)
    sqft_per_box: int | None = Field(default=None, ge=1, le=1000)
    on_hand_boxes: int | None = Field(default=None, ge=0, le=100000)
    image_url: str | None = Field(default=None, min_length=1, max_length=200)
    deal_tag: str | None = Field(default=None, min_length=1, max_length=40)
    description: str | None = Field(default=None, max_length=500)
    sku: str | None = Field(default=None, max_length=60)
    is_active: bool | None = None

    @field_validator("name", "flooring_type")
    @classmethod
    def clean_name_or_type(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = " ".join(value.split())
        if len(cleaned) < 2:
            raise ValueError("This field must be at least 2 characters.")
        return cleaned

    @field_validator("deal_tag")
    @classmethod
    def clean_deal_tag(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = " ".join(value.split())
        if not cleaned:
            raise ValueError("This field is required.")
        return cleaned

    @field_validator("price_per_sqft")
    @classmethod
    def round_price(cls, value: float | None) -> float | None:
        if value is None:
            return None
        return round(float(value), 2)

    @field_validator("image_url")
    @classmethod
    def clean_image_url(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return validate_image_url(value)

    @field_validator("description")
    @classmethod
    def clean_description(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @field_validator("sku")
    @classmethod
    def clean_sku(cls, value: str | None) -> str | None:
        return clean_sku(value)


class LotImportError(BaseModel):
    row: int
    message: str


class LotImportResult(BaseModel):
    created: int
    updated: int
    skipped: int
    errors: list[LotImportError]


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
    payment_status: PaymentStatus
    commission_state: CommissionState
    customer_name: str
    customer_email: str | None = None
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
