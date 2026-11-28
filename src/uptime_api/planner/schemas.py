"""Plan-card API contracts (deterministic comparison only)."""

from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, Field


class PlanCreate(BaseModel):
    """Payload to simulate one maintenance intervention."""

    name: str = Field(min_length=1, max_length=200)
    author: str = Field(min_length=1, max_length=120)
    assets_offline: list[str] = Field(min_length=1)


class PlanServiceDelta(BaseModel):
    """Per-service difference between baseline and intervention."""

    service_id: str
    name: str
    first_fault_tolerated_before: bool
    first_fault_tolerated_after: bool
    concurrent_faults_before: int
    concurrent_faults_after: int
    new_spofs: list[str] = Field(default_factory=list)
    removed_spofs: list[str] = Field(default_factory=list)
    buffer_hours_before: float | None = None
    buffer_hours_after: float | None = None
    tier_before: str | None = None
    tier_after: str | None = None


class PlanResult(BaseModel):
    """The full deterministic baseline-vs-intervention comparison."""

    graph_version: int
    baseline_assessment_id: int | None
    assets_offline: list[str]
    services: list[PlanServiceDelta]
    services_interrupted: list[str] = Field(
        description="services that lose first-fault tolerance under the intervention"
    )
    notes: list[str] = Field(default_factory=list)


class PlanCardOut(BaseModel):
    """One stored plan card with its comparison result."""

    model_config = {"from_attributes": True}

    id: int
    facility_id: str
    name: str
    author: str
    assets_offline: list[str]
    graph_version: int
    baseline_assessment_id: int | None
    result: dict[str, object]
    created_at: datetime
