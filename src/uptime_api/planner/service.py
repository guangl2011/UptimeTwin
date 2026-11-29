"""PlannerService — simulate maintenance interventions deterministically.

The intervention snapshot is the pinned graph version minus the named
assets (and every edge touching them); the same pure scoring engine then
builds both reports, so the comparison inherits the scanner's
reproducibility: identical inputs give an identical plan card.

Baseline choice: the latest stored assessment when one exists (its id is
recorded), else a fresh build over the same snapshot — recorded as
``baseline_assessment_id = None`` with an explanatory note.
"""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from uptime_api.assessor.schemas import AssessmentReport
from uptime_api.assessor.scoring import build_report
from uptime_api.assessor.service import AssessmentService
from uptime_api.graph.enums import NodeType
from uptime_api.graph.schemas import GraphSnapshotOut
from uptime_api.graph.service import GraphService
from uptime_api.planner.models import PlanCard
from uptime_api.planner.schemas import (
    PlanCardOut,
    PlanCreate,
    PlanResult,
    PlanServiceDelta,
)


class UnknownPlanAsset(Exception):
    """An asset named in the intervention does not exist in the pinned
    snapshot, or is not an asset node (services cannot be taken offline —
    they are the things being protected)."""


class PlanNotFound(Exception):
    """No plan card with this id for this facility."""


class PlannerService:
    """Transactional gateway to deterministic plan simulation."""

    def __init__(self, session: Session) -> None:
        self._session = session

    def simulate(self, facility_id: str, payload: PlanCreate) -> PlanCard:
        """Simulate taking ``assets_offline`` and store the comparison."""
        GraphService(self._session).get_facility(facility_id)
        snapshot = GraphService(self._session).get_snapshot(facility_id, None)

        known_assets = {
            node.node_key for node in snapshot.nodes if node.node_type is NodeType.ASSET
        }
        unknown = sorted(set(payload.assets_offline) - known_assets)
        if unknown:
            raise UnknownPlanAsset(
                f"assets_offline names nodes that are not assets in graph "
                f"version {snapshot.version_no}: {', '.join(unknown)}"
            )

        intervention = _remove_assets(snapshot, payload.assets_offline)
        baseline_report, baseline_id, notes = self._baseline(facility_id, snapshot)
        intervention_report = build_report(intervention)

        result = _compare(
            baseline_report,
            intervention_report,
            payload.assets_offline,
            baseline_id,
            notes,
        )
        card = PlanCard(
            facility_id=facility_id,
            name=payload.name,
            author=payload.author,
            assets_offline=payload.assets_offline,
            graph_version=snapshot.version_no,
            baseline_assessment_id=baseline_id,
            result=result.model_dump(mode="json"),
        )
        self._session.add(card)
        self._session.flush()
        return card

    def list_plans(self, facility_id: str) -> list[PlanCard]:
        """All stored plan cards for a facility, oldest first."""
        GraphService(self._session).get_facility(facility_id)
        return list(
            self._session.scalars(
                select(PlanCard)
                .where(PlanCard.facility_id == facility_id)
                .order_by(PlanCard.id)
            ).all()
        )

    def get(self, facility_id: str, plan_id: int) -> PlanCard:
        """One stored plan card."""
        GraphService(self._session).get_facility(facility_id)
        row = self._session.scalars(
            select(PlanCard).where(
                PlanCard.facility_id == facility_id,
                PlanCard.id == plan_id,
            )
        ).first()
        if row is None:
            raise PlanNotFound(
                f"plan card {plan_id} not found for facility {facility_id!r}"
            )
        return row

    def _baseline(
        self, facility_id: str, snapshot: GraphSnapshotOut
    ) -> tuple[AssessmentReport, int | None, list[str]]:
        """Latest stored assessment as baseline, or a fresh deterministic
        build with a note saying so."""
        assessment_service = AssessmentService(self._session)
        summaries = assessment_service.list_assessments(facility_id)
        if summaries:
            latest = max(summaries, key=lambda row: row.id)
            report = assessment_service.get_report(facility_id, latest.id)
            return report, latest.id, []
        fresh = build_report(snapshot)
        note = (
            "no stored assessment existed — the baseline was computed fresh "
            "over the same snapshot; run an assessment to pin it"
        )
        return fresh, None, [note]


def _remove_assets(snapshot: GraphSnapshotOut, node_keys: list[str]) -> GraphSnapshotOut:
    """A deep copy of the snapshot without the named asset nodes and every
    edge that touches them — the do(a) intervention."""
    offline = set(node_keys)
    nodes = [node for node in snapshot.nodes if node.node_key not in offline]
    edges = [
        edge
        for edge in snapshot.edges
        if edge.from_node not in offline and edge.to_node not in offline
    ]
    clone = snapshot.model_copy(deep=True)
    clone.nodes = nodes
    clone.edges = edges
    return clone


def _compare(
    baseline: AssessmentReport,
    intervention: AssessmentReport,
    assets_offline: list[str],
    baseline_id: int | None,
    notes: list[str],
) -> PlanResult:
    """Diff the two reports per service. Deterministic only — no expected
    loss, no probabilities."""
    base_by_id = {service.service_id: service for service in baseline.services}
    deltas: list[PlanServiceDelta] = []
    interrupted: list[str] = []
    for after in intervention.services:
        before = base_by_id.get(after.service_id)
        if before is None:
            notes.append(
                f"service {after.service_id} appears only in the intervention "
                "snapshot — no baseline comparison"
            )
            continue
        before_spofs = {entry.asset_id for entry in before.single_points_of_failure}
        after_spofs = {entry.asset_id for entry in after.single_points_of_failure}
        delta = PlanServiceDelta(
            service_id=after.service_id,
            name=after.name,
            first_fault_tolerated_before=before.exposure.first_fault_tolerated,
            first_fault_tolerated_after=after.exposure.first_fault_tolerated,
            concurrent_faults_before=before.exposure.concurrent_faults_tolerated,
            concurrent_faults_after=after.exposure.concurrent_faults_tolerated,
            new_spofs=sorted(after_spofs - before_spofs),
            removed_spofs=sorted(before_spofs - after_spofs),
            buffer_hours_before=(
                before.thermal.buffer_hours_after_worst_fault if before.thermal else None
            ),
            buffer_hours_after=(
                after.thermal.buffer_hours_after_worst_fault if after.thermal else None
            ),
            tier_before=before.tier.tier.value if before.tier else None,
            tier_after=after.tier.tier.value if after.tier else None,
        )
        deltas.append(delta)
        if before.exposure.first_fault_tolerated and not after.exposure.first_fault_tolerated:
            interrupted.append(after.service_id)

    notes.append(
        "deterministic comparison only — no probabilistic risk curves, "
        "expected-loss figures (tenant rates unavailable), or parts/"
        "technician feasibility (InsmartFix integration is a later release)"
    )
    return PlanResult(
        graph_version=intervention.graph_version,
        baseline_assessment_id=baseline_id,
        assets_offline=assets_offline,
        services=deltas,
        services_interrupted=interrupted,
        notes=notes,
    )


__all__ = ["PlanCardOut", "PlanNotFound", "PlannerService", "UnknownPlanAsset"]
