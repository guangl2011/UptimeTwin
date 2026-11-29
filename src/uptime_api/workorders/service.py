"""WorkOrderService — draft, list, read, and transition work orders.

Shadow mode: every state change is a stored status update. Nothing here
dispatches technicians, calls InsmartFix, or touches equipment — the
live-mode integration is a later release. Confirmation is the explicit
human-in-the-loop step and requires a named ``confirmed_by``.
"""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from uptime_api.assessor.service import AssessmentService
from uptime_api.graph.errors import FacilityNotFound
from uptime_api.graph.service import GraphService
from uptime_api.workorders.models import (
    ALLOWED_TRANSITIONS,
    WorkOrder,
    WorkOrderStatus,
)
from uptime_api.workorders.schemas import (
    ServiceConstraints,
    WorkOrderCreate,
    WorkOrderTransition,
)


class WorkOrderNotFound(Exception):
    """No work order with this id for this facility."""


class InvalidTransition(Exception):
    """The requested lifecycle move is not allowed from the current state."""


class ConfirmationMissing(Exception):
    """A confirm transition without a named human approver."""


class WorkOrderService:
    """Transactional gateway to persisted work orders."""

    def __init__(self, session: Session) -> None:
        self._session = session

    def create(self, facility_id: str, payload: WorkOrderCreate) -> WorkOrder:
        """Draft an order and pin its redundancy constraints from the latest
        assessment (or None with an explanatory gap when none exists)."""
        GraphService(self._session).get_facility(facility_id)
        order = WorkOrder(
            facility_id=facility_id,
            title=payload.title,
            detail=payload.detail,
            service_ids=payload.service_ids,
            constraints=self._constraint_snapshot(facility_id, payload.service_ids),
            status=WorkOrderStatus.DRAFT,
            created_by=payload.created_by,
        )
        self._session.add(order)
        self._session.flush()
        return order

    def list_orders(self, facility_id: str) -> list[WorkOrder]:
        """All orders for a facility, oldest first."""
        GraphService(self._session).get_facility(facility_id)
        return list(
            self._session.scalars(
                select(WorkOrder)
                .where(WorkOrder.facility_id == facility_id)
                .order_by(WorkOrder.id)
            ).all()
        )

    def get(self, facility_id: str, order_id: int) -> WorkOrder:
        """One stored order."""
        GraphService(self._session).get_facility(facility_id)
        row = self._session.scalars(
            select(WorkOrder).where(
                WorkOrder.facility_id == facility_id,
                WorkOrder.id == order_id,
            )
        ).first()
        if row is None:
            raise WorkOrderNotFound(
                f"work order {order_id} not found for facility {facility_id!r}"
            )
        return row

    def transition(
        self, facility_id: str, order_id: int, payload: WorkOrderTransition
    ) -> WorkOrder:
        """Move an order through its lifecycle, enforcing the transition map
        and the human-confirmation requirement."""
        order = self.get(facility_id, order_id)
        allowed = ALLOWED_TRANSITIONS[order.status]
        if payload.status not in allowed:
            allowed_names = sorted(s.value for s in allowed) or (
                "nothing — terminal state"
            )
            raise InvalidTransition(
                f"work order {order_id} is {order.status.value}; cannot move to "
                f"{payload.status.value} (allowed: {allowed_names})"
            )
        if payload.status is WorkOrderStatus.CONFIRMED:
            if not payload.confirmed_by:
                raise ConfirmationMissing(
                    "confirming a work order requires a named confirmed_by — "
                    "orders are never confirmed without a human sign-off"
                )
            order.confirmed_by = payload.confirmed_by
        order.status = payload.status
        self._session.add(order)
        self._session.flush()
        return order

    def _constraint_snapshot(
        self, facility_id: str, service_ids: list[str]
    ) -> dict[str, object]:
        """Pin the redundancy conditions each target service was under at
        drafting time, from the latest stored assessment."""
        assessments = AssessmentService(self._session).list_assessments(facility_id)
        if not assessments:
            return {
                "source_assessment_id": None,
                "note": "no assessment exists yet — constraints unavailable, "
                "not assumed; run an assessment first",
                "services": [],
            }
        latest = max(assessments, key=lambda row: row.id)
        report = AssessmentService(self._session).get_report(facility_id, latest.id)
        by_id = {service.service_id: service for service in report.services}
        services: list[dict[str, object]] = []
        for service_id in service_ids:
            assessed = by_id.get(service_id)
            snapshot = ServiceConstraints(
                service_id=service_id,
                name=assessed.name if assessed is not None else service_id,
                found=assessed is not None,
                first_fault_tolerated=(
                    assessed.exposure.first_fault_tolerated
                    if assessed is not None
                    else None
                ),
                concurrent_faults_tolerated=(
                    assessed.exposure.concurrent_faults_tolerated
                    if assessed is not None
                    else None
                ),
                spofs=assessed.single_points_of_failure if assessed is not None else [],
            )
            services.append(snapshot.model_dump(mode="json"))
        return {
            "source_assessment_id": latest.id,
            "graph_version": report.graph_version,
            "services": services,
        }


__all__ = [
    "ConfirmationMissing",
    "FacilityNotFound",
    "InvalidTransition",
    "WorkOrderNotFound",
    "WorkOrderService",
]
