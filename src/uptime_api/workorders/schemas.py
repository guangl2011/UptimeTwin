"""Work-order API contracts (shadow mode)."""

from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, Field

from uptime_api.assessor.schemas import SpofEntry
from uptime_api.workorders.models import WorkOrderStatus


class WorkOrderCreate(BaseModel):
    """Payload to draft a work order. Drafts are proposals only."""

    title: str = Field(min_length=1, max_length=200)
    detail: str | None = Field(default=None, max_length=2000)
    service_ids: list[str] = Field(default_factory=list)
    created_by: str = Field(min_length=1, max_length=120)


class WorkOrderTransition(BaseModel):
    """Payload to move an order through its lifecycle.

    ``confirmed_by`` is required for the awaiting_confirmation → confirmed
    transition — the human-in-the-loop sign-off. Status changes alone never
    dispatch anything.
    """

    status: WorkOrderStatus
    confirmed_by: str | None = Field(default=None, max_length=120)


class ServiceConstraints(BaseModel):
    """The redundancy conditions one order's target service was under when
    the order was drafted (from the latest assessment at creation time)."""

    service_id: str
    name: str
    found: bool
    first_fault_tolerated: bool | None = None
    concurrent_faults_tolerated: int | None = None
    spofs: list[SpofEntry] = Field(default_factory=list)


class WorkOrderOut(BaseModel):
    """One stored work order with its constraint snapshot."""

    model_config = {"from_attributes": True}

    id: int
    facility_id: str
    title: str
    detail: str | None
    service_ids: list[str]
    constraints: dict[str, object] | None
    status: WorkOrderStatus
    created_by: str
    confirmed_by: str | None
    created_at: datetime
    updated_at: datetime
