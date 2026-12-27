from __future__ import annotations

from datetime import datetime, timezone
from decimal import Decimal

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class StoreLocation(Base):
    __tablename__ = "store_locations"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    slug: Mapped[str] = mapped_column(String(80), unique=True, nullable=False)
    store_name: Mapped[str] = mapped_column(String(120), nullable=False)
    city: Mapped[str] = mapped_column(String(80), nullable=False)
    address: Mapped[str] = mapped_column(String(200), nullable=False)
    phone: Mapped[str] = mapped_column(String(40), nullable=False)

    lots: Mapped[list[FlooringLot]] = relationship(back_populates="location")


class FlooringLot(Base):
    __tablename__ = "flooring_lots"
    __table_args__ = (
        CheckConstraint("on_hand_boxes >= 0", name="ck_lot_on_hand_nonnegative"),
        CheckConstraint("price_per_sqft >= 0", name="ck_lot_price_nonnegative"),
        CheckConstraint("sqft_per_box > 0", name="ck_lot_box_coverage_positive"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    slug: Mapped[str] = mapped_column(String(120), unique=True, nullable=False)
    location_id: Mapped[int] = mapped_column(
        ForeignKey("store_locations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    flooring_type: Mapped[str] = mapped_column(String(80), nullable=False)
    price_per_sqft: Mapped[Decimal] = mapped_column(Numeric(8, 2), nullable=False)
    sqft_per_box: Mapped[int] = mapped_column(Integer, nullable=False, default=25)
    on_hand_boxes: Mapped[int] = mapped_column(Integer, nullable=False)
    image_url: Mapped[str] = mapped_column(String(200), nullable=False)
    deal_tag: Mapped[str] = mapped_column(String(40), nullable=False)
    last_stock_checked_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow
    )

    location: Mapped[StoreLocation] = relationship(back_populates="lots")
    reservations: Mapped[list[Reservation]] = relationship(back_populates="lot")


class User(Base):
    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint(
            "role IN ('customer', 'retailer', 'admin')",
            name="ck_users_role_valid",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    email: Mapped[str] = mapped_column(String(254), unique=True, nullable=False)
    full_name: Mapped[str] = mapped_column(String(120), nullable=False)
    hashed_password: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[str] = mapped_column(String(20), nullable=False, default="customer")
    location_id: Mapped[int | None] = mapped_column(
        ForeignKey("store_locations.id", ondelete="SET NULL"), nullable=True, index=True
    )
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow
    )

    location: Mapped[StoreLocation | None] = relationship()


class Reservation(Base):
    __tablename__ = "reservations"
    __table_args__ = (
        CheckConstraint("quantity_boxes > 0", name="ck_reservation_quantity_positive"),
        CheckConstraint(
            "status IN ('reserved', 'completed', 'cancelled')",
            name="ck_reservation_status_valid",
        ),
        Index("ix_reservations_lot_status", "lot_id", "status"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    reference: Mapped[str] = mapped_column(String(20), unique=True, nullable=False)
    lot_id: Mapped[int] = mapped_column(
        ForeignKey("flooring_lots.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    customer_user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="reserved")
    customer_name: Mapped[str] = mapped_column(
        String(120), nullable=False, default="Demo customer"
    )
    area_sqft: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    waste_percent: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False)
    sqft_with_waste: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    quantity_boxes: Mapped[int] = mapped_column(Integer, nullable=False)
    project_total: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    deposit_amount: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    balance_amount: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    commission_amount: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow
    )
    completed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    cancelled_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    lot: Mapped[FlooringLot] = relationship(back_populates="reservations")
    customer: Mapped[User | None] = relationship()


class DemoSequence(Base):
    __tablename__ = "demo_sequences"

    name: Mapped[str] = mapped_column(String(60), primary_key=True)
    next_value: Mapped[int] = mapped_column(Integer, nullable=False)
