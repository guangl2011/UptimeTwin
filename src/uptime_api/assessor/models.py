"""Persisted assessments: reproducible reports pinned to a graph version.

The report is stored as serialized JSON next to the ``graph_version_id`` it
was computed from — reading an assessment never re-runs the engine, so a
report is byte-for-byte reproducible even after the twin moves on.
"""

from __future__ import annotations

from datetime import datetime

from sqlalchemy import JSON, DateTime, Enum, ForeignKey, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from uptime_api.assessor.enums import ServiceTier
from uptime_api.graph.models import Base, utcnow


class Assessment(Base):
    """One scanner run over one pinned graph version."""

    __tablename__ = "assessments"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    facility_id: Mapped[str] = mapped_column(ForeignKey("facilities.id"), index=True)
    graph_version_id: Mapped[int] = mapped_column(ForeignKey("graph_versions.id"), index=True)
    graph_version_no: Mapped[int]
    author: Mapped[str]
    result: Mapped[dict[str, object]] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class TierOverride(Base):
    """An approved service-tier override (RDS S-1.2 rule 4).

    Rows are append-only: the latest row per (facility, service) is the
    active override applied to new assessments; earlier rows are the
    override history. ``approver`` is who signed off — an override without
    a named approver is invalid by construction and rejected at the API.
    """

    __tablename__ = "tier_overrides"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    facility_id: Mapped[str] = mapped_column(ForeignKey("facilities.id"), index=True)
    service_id: Mapped[str] = mapped_column(String(120))
    tier: Mapped[ServiceTier] = mapped_column(
        Enum(ServiceTier, values_callable=lambda e: [m.value for m in e])
    )
    approver: Mapped[str] = mapped_column(String(120))
    reason: Mapped[str] = mapped_column(String(500))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    __table_args__ = (UniqueConstraint("facility_id", "service_id", "created_at"),)
