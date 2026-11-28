"""Persisted plan cards: deterministic intervention comparisons."""

from __future__ import annotations

from datetime import datetime

from sqlalchemy import JSON, DateTime, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column

from uptime_api.graph.models import Base, utcnow


class PlanCard(Base):
    """One simulated maintenance intervention, pinned to a graph version.

    ``result`` holds the full deterministic comparison (baseline vs
    intervention). The simulation never executes — the card is advice a
    person reads, in shadow mode with zero control authority.
    """

    __tablename__ = "plan_cards"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    facility_id: Mapped[str] = mapped_column(ForeignKey("facilities.id"), index=True)
    name: Mapped[str] = mapped_column(String(200))
    author: Mapped[str] = mapped_column(String(120))
    assets_offline: Mapped[list[str]] = mapped_column(JSON, default=list)
    graph_version: Mapped[int]
    baseline_assessment_id: Mapped[int | None] = mapped_column(nullable=True)
    result: Mapped[dict[str, object]] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
