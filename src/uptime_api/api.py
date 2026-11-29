"""HTTP surface — facilities, the versioned graph twin, inventory import, and
assessments.

Phase 1 route groups (MVP spec art_SSJ84EWf): facility creation, graph
version commits/history/snapshots, and read-only equipment-inventory upload.
Phase 2 adds the onboarding-scanner surface: a dry-run inventory parse for
the UI's fix-unresolved-rows loop, and assessment run/list/read pinned to a
graph version. Nothing here can reach a facility system — the only writes
are to UptimeTwin's own database.
"""

from __future__ import annotations

import hashlib
import json
import uuid
from collections.abc import Iterator

from fastapi import APIRouter, Depends, HTTPException, Request, UploadFile
from sqlalchemy import select
from sqlalchemy.orm import Session

from uptime_api.assessor import schemas as assessor_schemas
from uptime_api.assessor.errors import AssessmentNotFound
from uptime_api.assessor.models import TierOverride
from uptime_api.assessor.service import AssessmentService
from uptime_api.graph import schemas
from uptime_api.graph.enums import NodeType
from uptime_api.graph.errors import (
    FacilityAlreadyExists,
    FacilityNotFound,
    GraphError,
    GraphVersionNotFound,
)
from uptime_api.graph.models import ProvenanceRecord
from uptime_api.graph.schemas import GraphVersionIn
from uptime_api.graph.service import GraphService
from uptime_api.ingestion.inventory import (
    InventoryFormatError,
    ParsedInventory,
    parse_inventory,
)
from uptime_api.planner.schemas import PlanCardOut, PlanCreate
from uptime_api.planner.service import PlannerService, PlanNotFound, UnknownPlanAsset
from uptime_api.users.schemas import UserCreate, UserOut
from uptime_api.users.service import UserAlreadyExists, UserNotFound, UserService
from uptime_api.workorders.schemas import (
    WorkOrderCreate,
    WorkOrderOut,
    WorkOrderTransition,
)
from uptime_api.workorders.service import (
    ConfirmationMissing,
    InvalidTransition,
    WorkOrderNotFound,
    WorkOrderService,
)

router = APIRouter()


def _provenance_content_hash(record: ProvenanceRecord) -> str:
    """SHA-256 over the record's stored content in canonical JSON form.
    Computed at read time over what is actually stored — it verifies the
    record, it does not vouch for the source."""
    canonical = json.dumps(
        {
            "kind": record.source_kind.value,
            "payload": record.payload,
            "ref": record.source_ref,
            "system": record.source_system,
        },
        sort_keys=True,
        separators=(",", ":"),
        default=str,
    )
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def get_session(request: Request) -> Iterator[Session]:
    """One session per request; commit on success, roll back on any error."""
    session: Session = request.app.state.session_factory()
    try:
        yield session
        session.commit()
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()


def _not_found(error: FacilityNotFound | GraphVersionNotFound) -> HTTPException:
    return HTTPException(status_code=404, detail=str(error))


@router.get("/healthz")
def healthz() -> dict[str, str]:
    """Liveness probe."""
    return {"status": "ok"}


# --- Facilities -----------------------------------------------------------


@router.post("/facilities", status_code=201)
def create_facility(
    payload: schemas.FacilityCreate, session: Session = Depends(get_session)
) -> schemas.FacilityOut:
    """Create a facility. Supply ``id`` for deterministic seeds."""
    facility_id = payload.id or uuid.uuid4().hex
    try:
        facility = GraphService(session).create_facility(
            facility_id, payload.name, payload.segment
        )
    except FacilityAlreadyExists as error:
        raise HTTPException(status_code=409, detail=str(error)) from error
    return schemas.FacilityOut.model_validate(facility)


@router.get("/facilities")
def list_facilities(
    session: Session = Depends(get_session),
) -> list[schemas.FacilityOut]:
    """All facilities, oldest first."""
    service = GraphService(session)
    return [schemas.FacilityOut.model_validate(f) for f in service.list_facilities()]


@router.get("/facilities/{facility_id}")
def get_facility(
    facility_id: str, session: Session = Depends(get_session)
) -> schemas.FacilityOut:
    """Fetch one facility."""
    try:
        facility = GraphService(session).get_facility(facility_id)
    except FacilityNotFound as error:
        raise _not_found(error) from error
    return schemas.FacilityOut.model_validate(facility)


# --- Graph versions ---------------------------------------------------------


@router.post("/facilities/{facility_id}/graph/versions", status_code=201)
def commit_graph_version(
    facility_id: str,
    payload: GraphVersionIn,
    session: Session = Depends(get_session),
) -> schemas.GraphVersionOut:
    """Commit a full graph snapshot as the facility's next immutable version."""
    service = GraphService(session)
    try:
        version = service.commit_version(facility_id, payload)
        return service.list_versions(facility_id)[version.version_no - 1]
    except FacilityNotFound as error:
        raise _not_found(error) from error
    except GraphError as error:  # invalid topology: duplicates, dangling edges
        raise HTTPException(status_code=422, detail=str(error)) from error


@router.get("/facilities/{facility_id}/graph/versions")
def list_graph_versions(
    facility_id: str, session: Session = Depends(get_session)
) -> list[schemas.GraphVersionOut]:
    """Version history for a facility, oldest first."""
    try:
        return GraphService(session).list_versions(facility_id)
    except FacilityNotFound as error:
        raise _not_found(error) from error


@router.get("/facilities/{facility_id}/graph")
def get_graph(
    facility_id: str,
    version: int | None = None,
    session: Session = Depends(get_session),
) -> schemas.GraphSnapshotOut:
    """Read one immutable graph version (default: latest) with provenance intact."""
    try:
        return GraphService(session).get_snapshot(facility_id, version)
    except (FacilityNotFound, GraphVersionNotFound) as error:
        raise _not_found(error) from error


# --- Inventory ingestion (read-only integrations only) -----------------------


@router.post("/inventory/preview")
async def preview_inventory(file: UploadFile) -> assessor_schemas.InventoryPreviewOut:
    """Dry-run parse of an inventory upload — persists nothing.

    The UI checks the parse, fixes flagged rows in the source text, and
    re-previews before any commit, so the fix loop never writes garbage
    topology. The parser is the same one the import route uses.
    """
    if file.filename is None:
        raise HTTPException(status_code=422, detail="upload needs a filename (.csv or .json)")
    content = await file.read()
    try:
        parsed: ParsedInventory = parse_inventory(content, file.filename)
    except InventoryFormatError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    return assessor_schemas.InventoryPreviewOut(
        filename=file.filename,
        parseable_nodes=len(parsed.nodes),
        unresolved=[
            {"row": u.row, "reason": u.reason.value, "detail": u.detail}
            for u in parsed.unresolved
        ],
    )


@router.post("/facilities/{facility_id}/inventory", status_code=201)
async def upload_inventory(
    facility_id: str,
    file: UploadFile,
    session: Session = Depends(get_session),
) -> schemas.InventoryImportOut:
    """Import an equipment inventory (CSV/JSON) as the facility's first version.

    Ambiguous rows are flagged in ``unresolved`` with a concrete reason —
    they never become guessed nodes. A facility that already has a graph
    version returns 409: imports don't silently overwrite topology.
    """
    if file.filename is None:
        raise HTTPException(status_code=422, detail="upload needs a filename (.csv or .json)")
    service = GraphService(session)

    try:
        service.get_facility(facility_id)
    except FacilityNotFound as error:
        raise _not_found(error) from error
    if service.list_versions(facility_id):
        raise HTTPException(
            status_code=409,
            detail="facility already has a graph version; edit topology via graph versions",
        )

    content = await file.read()
    try:
        parsed: ParsedInventory = parse_inventory(content, file.filename)
    except InventoryFormatError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    if not parsed.nodes:
        raise HTTPException(
            status_code=422,
            detail=f"no importable rows: {[u.reason.value for u in parsed.unresolved]}",
        )

    version = service.commit_version(
        facility_id,
        GraphVersionIn(
            author="inventory_import",
            notes=f"equipment inventory import from {file.filename}",
            nodes=parsed.nodes,
            edges=[],
        ),
    )
    return schemas.InventoryImportOut(
        facility_id=facility_id,
        version_no=version.version_no,
        nodes_created=len(parsed.nodes),
        unresolved=[
            schemas.UnresolvedRowOut(row=u.row, reason=u.reason.value, detail=u.detail)
            for u in parsed.unresolved
        ],
    )


# --- Assessment (the scanner wedge: run once, pinned, reproducible) ----------


@router.post("/facilities/{facility_id}/assessments", status_code=201)
def run_assessment(
    facility_id: str,
    payload: assessor_schemas.AssessmentCreate,
    request: Request,
    session: Session = Depends(get_session),
) -> assessor_schemas.AssessmentReport:
    """Run the scanner against one pinned graph version and persist the report.

    The report is computed once and stored; reads serve the stored JSON, so
    the same assessment id is byte-for-byte reproducible. Forecasts ride on
    the app-level feature flag (default OFF); they are informational and
    nothing executes on them.
    """
    service = AssessmentService(session)
    forecaster = getattr(request.app.state, "forecaster", None)
    try:
        _, report = service.run_assessment(
            facility_id, payload.author, payload.version_no, forecaster
        )
    except (FacilityNotFound, GraphVersionNotFound) as error:
        raise _not_found(error) from error
    return assessor_schemas.AssessmentReport.model_validate(report)


@router.get("/facilities/{facility_id}/assessments")
def list_assessments(
    facility_id: str, session: Session = Depends(get_session)
) -> list[assessor_schemas.AssessmentSummary]:
    """Assessment history for a facility, oldest first."""
    try:
        return AssessmentService(session).list_assessments(facility_id)
    except FacilityNotFound as error:
        raise _not_found(error) from error


@router.get("/facilities/{facility_id}/assessments/{assessment_id}")
def get_assessment(
    facility_id: str,
    assessment_id: int,
    session: Session = Depends(get_session),
) -> assessor_schemas.AssessmentReport:
    """Read one stored assessment report — never recomputed."""
    service = AssessmentService(session)
    try:
        service.list_assessments(facility_id)  # 404 if the facility is unknown
    except FacilityNotFound as error:
        raise _not_found(error) from error
    try:
        report = service.get_report(facility_id, assessment_id)
    except AssessmentNotFound as error:
        raise HTTPException(status_code=404, detail=str(error)) from error
    return assessor_schemas.AssessmentReport.model_validate(report)


# --- Risk history (from stored assessments only) ---------------------------


@router.get("/facilities/{facility_id}/risk-history")
def get_risk_history(
    facility_id: str,
    days: int = 30,
    session: Session = Depends(get_session),
) -> assessor_schemas.RiskHistoryOut:
    """Per-service risk series over the window, read from stored reports.

    The series is exactly the assessment cadence the facility ran — no
    interpolation between assessments, no recomputation. ``days`` must be
    positive; the window is anchored at now (UTC).
    """
    if days < 1:
        raise HTTPException(status_code=422, detail="days must be >= 1")
    try:
        return AssessmentService(session).risk_history(facility_id, days)
    except FacilityNotFound as error:
        raise _not_found(error) from error


# --- Provenance (evidence records, enriched for browsing) ------------------


@router.get("/facilities/{facility_id}/provenance")
def list_provenance(
    facility_id: str,
    ids: str | None = None,
    session: Session = Depends(get_session),
) -> list[schemas.ProvenanceRecordOut]:
    """Stored provenance records with their creation time and a SHA-256 of
    the stored content. ``ids`` is an optional comma-separated list of
    record ids (e.g. ``?ids=3,14,15``) for resolving report citations.
    Content versioning is not tracked yet — there is no version field here,
    by design."""
    try:
        GraphService(session).get_facility(facility_id)
    except FacilityNotFound as error:
        raise _not_found(error) from error
    query = select(ProvenanceRecord).where(
        ProvenanceRecord.facility_id == facility_id
    )
    if ids:
        wanted = {int(part) for part in ids.split(",") if part.strip()}
        query = query.where(ProvenanceRecord.id.in_(wanted))
    records = session.scalars(query.order_by(ProvenanceRecord.id)).all()
    return [
        schemas.ProvenanceRecordOut(
            id=record.id,
            source_kind=record.source_kind,
            source_system=record.source_system,
            source_ref=record.source_ref,
            payload=record.payload,
            created_at=record.created_at,
            content_hash=_provenance_content_hash(record),
        )
        for record in records
    ]


# --- Tier overrides (RDS S-1.2 rule 4: approver workflow) -----------------


@router.post("/facilities/{facility_id}/tier-overrides", status_code=201)
def create_tier_override(
    facility_id: str,
    payload: assessor_schemas.TierOverrideIn,
    session: Session = Depends(get_session),
) -> assessor_schemas.TierOverrideOut:
    """Record an approved tier override for one service. The latest row per
    service is applied to subsequent assessments; all rows are history."""
    graph_service = GraphService(session)
    try:
        snapshot = graph_service.get_snapshot(facility_id, None)
    except FacilityNotFound as error:
        raise _not_found(error) from error
    node = next(
        (n for n in snapshot.nodes if n.node_key == payload.service_id), None
    )
    if node is None or node.node_type is not NodeType.SERVICE:
        raise HTTPException(
            status_code=422,
            detail=(
                f"{payload.service_id!r} is not a service in graph version "
                f"{snapshot.version_no} — overrides apply to services only"
            ),
        )
    override = TierOverride(
        facility_id=facility_id,
        service_id=payload.service_id,
        tier=payload.tier,
        approver=payload.approver,
        reason=payload.reason,
    )
    session.add(override)
    session.flush()
    return assessor_schemas.TierOverrideOut.model_validate(override)


@router.get("/facilities/{facility_id}/tier-overrides")
def list_tier_overrides(
    facility_id: str,
    session: Session = Depends(get_session),
) -> list[assessor_schemas.TierOverrideOut]:
    """Full override history for a facility, newest first."""
    try:
        rows = AssessmentService(session).list_overrides(facility_id)
    except FacilityNotFound as error:
        raise _not_found(error) from error
    return [assessor_schemas.TierOverrideOut.model_validate(row) for row in rows]


# --- Work orders (shadow mode: statuses only, nothing executes) -----------


@router.post("/facilities/{facility_id}/work-orders", status_code=201)
def create_work_order(
    facility_id: str,
    payload: WorkOrderCreate,
    session: Session = Depends(get_session),
) -> WorkOrderOut:
    """Draft a work order. A draft is a proposal only — it dispatches
    nothing and pins the redundancy constraints from the latest assessment."""
    try:
        order = WorkOrderService(session).create(facility_id, payload)
    except FacilityNotFound as error:
        raise _not_found(error) from error
    return WorkOrderOut.model_validate(order)


@router.get("/facilities/{facility_id}/work-orders")
def list_work_orders(
    facility_id: str,
    session: Session = Depends(get_session),
) -> list[WorkOrderOut]:
    """All work orders for a facility, oldest first."""
    try:
        orders = WorkOrderService(session).list_orders(facility_id)
    except FacilityNotFound as error:
        raise _not_found(error) from error
    return [WorkOrderOut.model_validate(order) for order in orders]


@router.get("/facilities/{facility_id}/work-orders/{order_id}")
def get_work_order(
    facility_id: str,
    order_id: int,
    session: Session = Depends(get_session),
) -> WorkOrderOut:
    """One stored work order with its constraint snapshot."""
    try:
        order = WorkOrderService(session).get(facility_id, order_id)
    except FacilityNotFound as error:
        raise _not_found(error) from error
    except WorkOrderNotFound as error:
        raise HTTPException(status_code=404, detail=str(error)) from error
    return WorkOrderOut.model_validate(order)


@router.post("/facilities/{facility_id}/work-orders/{order_id}/transition")
def transition_work_order(
    facility_id: str,
    order_id: int,
    payload: WorkOrderTransition,
    session: Session = Depends(get_session),
) -> WorkOrderOut:
    """Move an order through its lifecycle. Confirming requires a named
    human sign-off (``confirmed_by``) — orders are never auto-confirmed."""
    try:
        order = WorkOrderService(session).transition(facility_id, order_id, payload)
    except FacilityNotFound as error:
        raise _not_found(error) from error
    except WorkOrderNotFound as error:
        raise HTTPException(status_code=404, detail=str(error)) from error
    except InvalidTransition as error:
        raise HTTPException(status_code=409, detail=str(error)) from error
    except ConfirmationMissing as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    return WorkOrderOut.model_validate(order)


# --- Maintenance planner (deterministic do(a) simulation, no execution) ---


@router.post("/facilities/{facility_id}/plans", status_code=201)
def simulate_plan(
    facility_id: str,
    payload: PlanCreate,
    session: Session = Depends(get_session),
) -> PlanCardOut:
    """Simulate taking the named assets offline and store the deterministic
    baseline-vs-intervention comparison. Shadow mode: this computes a plan
    card for a person to read — it never executes anything."""
    try:
        card = PlannerService(session).simulate(facility_id, payload)
    except FacilityNotFound as error:
        raise _not_found(error) from error
    except UnknownPlanAsset as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    return PlanCardOut.model_validate(card)


@router.get("/facilities/{facility_id}/plans")
def list_plans(
    facility_id: str,
    session: Session = Depends(get_session),
) -> list[PlanCardOut]:
    """All stored plan cards for a facility, oldest first."""
    try:
        cards = PlannerService(session).list_plans(facility_id)
    except FacilityNotFound as error:
        raise _not_found(error) from error
    return [PlanCardOut.model_validate(card) for card in cards]


@router.get("/facilities/{facility_id}/plans/{plan_id}")
def get_plan(
    facility_id: str,
    plan_id: int,
    session: Session = Depends(get_session),
) -> PlanCardOut:
    """One stored plan card with its comparison result."""
    try:
        card = PlannerService(session).get(facility_id, plan_id)
    except FacilityNotFound as error:
        raise _not_found(error) from error
    except PlanNotFound as error:
        raise HTTPException(status_code=404, detail=str(error)) from error
    return PlanCardOut.model_validate(card)


# --- Users (attribution only — no auth, no permissions; shadow mode) ------


@router.post("/users", status_code=201)
def create_user(
    payload: UserCreate, session: Session = Depends(get_session)
) -> UserOut:
    """Register a console operator. Names are unique — they appear
    verbatim in work-order confirmations and tier-override approvals."""
    try:
        user = UserService(session).create(payload)
    except UserAlreadyExists as error:
        raise HTTPException(status_code=409, detail=str(error)) from error
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    return UserOut.model_validate(user)


@router.get("/users")
def list_users(session: Session = Depends(get_session)) -> list[UserOut]:
    """All console operators, oldest first."""
    return [UserOut.model_validate(user) for user in UserService(session).list()]


@router.get("/users/{user_id}")
def get_user(user_id: int, session: Session = Depends(get_session)) -> UserOut:
    """One console operator."""
    try:
        user = UserService(session).get(user_id)
    except UserNotFound as error:
        raise HTTPException(status_code=404, detail=str(error)) from error
    return UserOut.model_validate(user)
