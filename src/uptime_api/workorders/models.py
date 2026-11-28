"""Work-order lifecycle models (shadow mode: status tracking only)."""

from __future__ import annotations

import enum
from datetime import datetime

from sqlalchemy import JSON, DateTime, Enum, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column

from uptime_api.graph.models import Base, utcnow


class WorkOrderStatus(enum.StrEnum):
    """Lifecycle states. Nothing executes equipment — these are statuses."""

    DRAFT = "draft"
    AWAITING_CONFIRMATION = "awaiting_confirmation"
    CONFIRMED = "confirmed"
    IN_PROGRESS = "in_progress"
    PAUSED = "paused"
    CLOSED = "closed"
    CANCELLED = "cancelled"


ALLOWED_TRANSITIONS: dict[WorkOrderStatus, frozenset[WorkOrderStatus]] = {
    WorkOrderStatus.DRAFT: frozenset(
        {WorkOrderStatus.AWAITING_CONFIRMATION, WorkOrderStatus.CANCELLED}
    ),
    WorkOrderStatus.AWAITING_CONFIRMATION: frozenset(
        {WorkOrderStatus.CONFIRMED, WorkOrderStatus.CANCELLED}
    ),
    WorkOrderStatus.CONFIRMED: frozenset(
        {WorkOrderStatus.IN_PROGRESS, WorkOrderStatus.CANCELLED}
    ),
    WorkOrderStatus.IN_PROGRESS: frozenset(
        {
            WorkOrderStatus.PAUSED,
            WorkOrderStatus.CLOSED,
            WorkOrderStatus.CANCELLED,
        }
    ),
    WorkOrderStatus.PAUSED: frozenset(
        {
            WorkOrderStatus.IN_PROGRESS,
            WorkOrderStatus.CLOSED,
            WorkOrderStatus.CANCELLED,
        }
    ),
    WorkOrderStatus.CLOSED: frozenset(),
    WorkOrderStatus.CANCELLED: frozenset(),
}


class WorkOrder(Base):
    """One maintenance work order, held as a proposal until a human confirms.

    Shadow mode: creating or confirming an order never dispatches a
    technician, never touches InsmartFix, and never runs equipment. The
    ``constraints`` column pins the redundancy conditions (from the latest
    assessment at creation time) the order must be started under.
    """

    __tablename__ = "work_orders"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    facility_id: Mapped[str] = mapped_column(ForeignKey("facilities.id"), index=True)
    title: Mapped[str] = mapped_column(String(200))
    detail: Mapped[str | None] = mapped_column(String(2000), nullable=True)
    service_ids: Mapped[list[str]] = mapped_column(JSON, default=list)
    constraints: Mapped[dict[str, object] | None] = mapped_column(JSON, nullable=True)
    status: Mapped[WorkOrderStatus] = mapped_column(
        Enum(WorkOrderStatus, values_callable=lambda e: [m.value for m in e]),
        default=WorkOrderStatus.DRAFT,
    )
    created_by: Mapped[str] = mapped_column(String(120))
    confirmed_by: Mapped[str | None] = mapped_column(String(120), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow
    )
