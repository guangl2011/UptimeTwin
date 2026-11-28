"""AssessmentService — run, persist, and retrieve scanner assessments.

A run pins one graph version (the given ``version_no`` or the latest),
computes the report through the pure scoring engine, and stores the
serialized result. Retrieval serves the stored JSON, so a report stays
byte-for-byte reproducible no matter how the twin evolves afterwards.
"""

from __future__ import annotations

from datetime import UTC, timedelta
from typing import TYPE_CHECKING

from sqlalchemy import select
from sqlalchemy.orm import Session

from uptime_api.assessor.errors import AssessmentNotFound
from uptime_api.assessor.models import Assessment, TierOverride
from uptime_api.assessor.schemas import (
    AssessmentReport,
    AssessmentSummary,
    RiskHistoryOut,
    RiskHistoryPoint,
    RiskHistorySeries,
    TierOverrideProvenance,
)
from uptime_api.assessor.scoring import build_report
from uptime_api.graph.errors import GraphVersionNotFound
from uptime_api.graph.models import GraphVersion, utcnow
from uptime_api.graph.service import GraphService

if TYPE_CHECKING:
    from uptime_api.forecasting.interface import ForecastModel


class AssessmentService:
    """Transactional gateway to persisted assessments."""

    def __init__(self, session: Session) -> None:
        self._session = session

    def run_assessment(
        self,
        facility_id: str,
        author: str,
        version_no: int | None = None,
        forecaster: ForecastModel | None = None,
    ) -> tuple[Assessment, AssessmentReport]:
        """Assess one pinned graph version and persist the report."""
        graph_service = GraphService(self._session)
        graph_service.get_facility(facility_id)  # 404 semantics for the API layer
        snapshot = graph_service.get_snapshot(facility_id, version_no)

        report = build_report(
            snapshot,
            forecaster,
            tier_overrides=self.active_overrides(facility_id),
        )
        assessment = Assessment(
            facility_id=facility_id,
            graph_version_id=self._version_id(facility_id, snapshot.version_no),
            graph_version_no=snapshot.version_no,
            author=author,
            result=report.model_dump(mode="json"),
        )
        self._session.add(assessment)
        self._session.flush()
        return assessment, report

    def list_assessments(self, facility_id: str) -> list[AssessmentSummary]:
        """Assessment history for a facility, oldest first."""
        GraphService(self._session).get_facility(facility_id)
        rows = self._session.scalars(
            select(Assessment)
            .where(Assessment.facility_id == facility_id)
            .order_by(Assessment.id)
        ).all()
        return [AssessmentSummary.model_validate(row) for row in rows]

    def get_report(self, facility_id: str, assessment_id: int) -> AssessmentReport:
        """The stored report for one assessment — never recomputed."""
        row = self._session.scalars(
            select(Assessment).where(
                Assessment.facility_id == facility_id,
                Assessment.id == assessment_id,
            )
        ).first()
        if row is None:
            raise AssessmentNotFound(
                f"assessment {assessment_id} not found for facility {facility_id!r}"
            )
        return AssessmentReport.model_validate(row.result)

    def active_overrides(
        self, facility_id: str
    ) -> dict[str, TierOverrideProvenance]:
        """The latest approved override per service, for report application."""
        rows = self._session.scalars(
            select(TierOverride)
            .where(TierOverride.facility_id == facility_id)
            .order_by(TierOverride.service_id, TierOverride.created_at, TierOverride.id)
        ).all()
        latest: dict[str, TierOverride] = {}
        for row in rows:
            latest[row.service_id] = row  # later rows in order win
        return {
            service_id: TierOverrideProvenance(
                tier=row.tier,
                approver=row.approver,
                reason=row.reason,
            )
            for service_id, row in latest.items()
        }

    def list_overrides(self, facility_id: str) -> list[TierOverride]:
        """Full override history for a facility, newest first."""
        GraphService(self._session).get_facility(facility_id)
        return list(
            self._session.scalars(
                select(TierOverride)
                .where(TierOverride.facility_id == facility_id)
                .order_by(TierOverride.id.desc())
            ).all()
        )

    def risk_history(self, facility_id: str, days: int) -> RiskHistoryOut:
        """Per-service series of stored assessment states inside the window.

        Reads stored reports only — nothing is recomputed or interpolated,
        so the series is exactly the assessment cadence the facility ran.
        SQLite returns naive datetimes; they are read as UTC.
        """
        GraphService(self._session).get_facility(facility_id)
        cutoff = utcnow() - timedelta(days=days)
        series: dict[str, RiskHistorySeries] = {}
        for summary in self.list_assessments(facility_id):
            created = summary.created_at
            if created.tzinfo is None:
                created = created.replace(tzinfo=UTC)
            if created < cutoff:
                continue
            report = self.get_report(facility_id, summary.id)
            for service in report.services:
                point = RiskHistoryPoint(
                    assessment_id=summary.id,
                    created_at=summary.created_at,
                    graph_version=summary.graph_version_no,
                    risk_level=service.criticality.risk_level,
                    criticality_score=service.criticality.score,
                    tier=service.tier.tier.value if service.tier else None,
                )
                entry = series.get(service.service_id)
                if entry is None:
                    entry = RiskHistorySeries(
                        service_id=service.service_id,
                        name=service.name,
                        points=[],
                    )
                    series[service.service_id] = entry
                entry.points.append(point)
        return RiskHistoryOut(
            facility_id=facility_id, days=days, series=list(series.values())
        )

    def _version_id(self, facility_id: str, version_no: int) -> int:
        graph_version = self._session.scalars(
            select(GraphVersion).where(
                GraphVersion.facility_id == facility_id,
                GraphVersion.version_no == version_no,
            )
        ).first()
        if graph_version is None:
            raise GraphVersionNotFound(f"facility {facility_id!r} has no version {version_no}")
        return graph_version.id
