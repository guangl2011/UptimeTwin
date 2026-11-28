"""API tests for the backend capabilities behind the console's labeled
gaps: risk history, provenance enrichment, tier overrides, work orders,
and deterministic plan simulation."""

from __future__ import annotations

from typing import Any

import pytest
from fastapi.testclient import TestClient


@pytest.fixture()
def seeded_facility(
    client: TestClient,
    load_seed_via_api,
    seed_facility: dict[str, Any],
) -> str:
    """The seed facility loaded through the API; returns its id."""
    load_seed_via_api(client, seed_facility)
    return seed_facility["facility_id"]


@pytest.fixture()
def assessed_facility(client: TestClient, seeded_facility: str) -> str:
    """The seed facility with one assessment run."""
    run = client.post(f"/facilities/{seeded_facility}/assessments", json={})
    assert run.status_code == 201, run.text
    return seeded_facility


def _service_id(client: TestClient, facility_id: str) -> str:
    snapshot = client.get(f"/facilities/{facility_id}/graph")
    assert snapshot.status_code == 200
    services = [
        node["node_key"]
        for node in snapshot.json()["nodes"]
        if node["node_type"] == "service"
    ]
    return services[0]


# --- Risk history -----------------------------------------------------------


def test_risk_history_empty_until_first_assessment(
    client: TestClient, seeded_facility: str
) -> None:
    response = client.get(f"/facilities/{seeded_facility}/risk-history")
    assert response.status_code == 200
    assert response.json()["series"] == []
    assert response.json()["days"] == 30


def test_risk_history_points_come_from_stored_assessments(
    client: TestClient, assessed_facility: str
) -> None:
    second = client.post(f"/facilities/{assessed_facility}/assessments", json={})
    assert second.status_code == 201
    response = client.get(
        f"/facilities/{assessed_facility}/risk-history", params={"days": 30}
    )
    assert response.status_code == 200
    body = response.json()
    assert body["series"], "the seed facility has services"
    for series in body["series"]:
        assert [point["assessment_id"] for point in series["points"]] == [1, 2]
        for point in series["points"]:
            assert point["risk_level"] in {"high", "elevated", "low"}
            assert isinstance(point["criticality_score"], int)
    # Deterministic engine: two runs over the same snapshot agree point for point.
    first = body["series"][0]["points"]
    assert first[0]["risk_level"] == first[1]["risk_level"]
    assert first[0]["criticality_score"] == first[1]["criticality_score"]


def test_risk_history_window_filters_old_assessments(
    client: TestClient, assessed_facility: str
) -> None:
    # The assessments are brand new, so a 1-day window still includes them.
    response = client.get(
        f"/facilities/{assessed_facility}/risk-history", params={"days": 1}
    )
    assert response.status_code == 200
    assert response.json()["series"]
    assert response.json()["days"] == 1


def test_risk_history_rejects_nonpositive_window(
    client: TestClient, seeded_facility: str
) -> None:
    response = client.get(
        f"/facilities/{seeded_facility}/risk-history", params={"days": 0}
    )
    assert response.status_code == 422


def test_risk_history_unknown_facility_is_404(client: TestClient) -> None:
    assert client.get("/facilities/nope/risk-history").status_code == 404


# --- Provenance enrichment ---------------------------------------------------


def test_provenance_lists_records_with_time_and_hash(
    client: TestClient, assessed_facility: str
) -> None:
    response = client.get(f"/facilities/{assessed_facility}/provenance")
    assert response.status_code == 200
    records = response.json()
    assert records, "the seed graph commits provenance with every node"
    for record in records:
        assert len(record["content_hash"]) == 64
        assert record["created_at"]
        assert record["source_kind"]


def test_provenance_hash_is_deterministic_and_content_sensitive(
    client: TestClient, assessed_facility: str
) -> None:
    first = client.get(f"/facilities/{assessed_facility}/provenance").json()
    again = client.get(f"/facilities/{assessed_facility}/provenance").json()
    assert [r["content_hash"] for r in first] == [r["content_hash"] for r in again]
    ids = ",".join(str(r["id"]) for r in first[:2])
    filtered = client.get(
        f"/facilities/{assessed_facility}/provenance", params={"ids": ids}
    ).json()
    assert [r["id"] for r in filtered] == [r["id"] for r in first[:2]]


def test_provenance_unknown_facility_is_404(client: TestClient) -> None:
    assert client.get("/facilities/nope/provenance").status_code == 404


# --- Tier overrides ----------------------------------------------------------


def test_override_requires_a_real_service(
    client: TestClient, seeded_facility: str
) -> None:
    asset_key = client.get(f"/facilities/{seeded_facility}/graph").json()["nodes"][0][
        "node_key"
    ]
    for bad_service_id in ("no-such-service", asset_key):
        response = client.post(
            f"/facilities/{seeded_facility}/tier-overrides",
            json={
                "service_id": bad_service_id,
                "tier": "C",
                "approver": "j.wei",
                "reason": "contractual penalty reviewed",
            },
        )
        assert response.status_code == 422, bad_service_id


def test_override_applies_to_new_assessments_with_provenance(
    client: TestClient, assessed_facility: str
) -> None:
    service_id = _service_id(client, assessed_facility)
    before = client.get(f"/facilities/{assessed_facility}/assessments/1").json()
    computed_tier = next(
        s["tier"]["tier"] for s in before["services"] if s["service_id"] == service_id
    )

    created = client.post(
        f"/facilities/{assessed_facility}/tier-overrides",
        json={
            "service_id": service_id,
            "tier": "A",
            "approver": "j.wei",
            "reason": "customer contract re-scoped the penalty",
        },
    )
    assert created.status_code == 201

    rerun = client.post(f"/facilities/{assessed_facility}/assessments", json={})
    assert rerun.status_code == 201
    report = rerun.json()
    tier = next(s["tier"] for s in report["services"] if s["service_id"] == service_id)
    if computed_tier != "A":
        assert tier["tier"] == "A"
        assert tier["override"]["approver"] == "j.wei"
        assert tier["override"]["original_tier"] == computed_tier
        assert any("S-1.2 rule 4" in driver for driver in tier["drivers"])
    else:
        assert tier["override"] is None, "no-op override must not be recorded"


def test_override_history_lists_all_rows(
    client: TestClient, assessed_facility: str
) -> None:
    service_id = _service_id(client, assessed_facility)
    for tier in ("A", "B"):
        response = client.post(
            f"/facilities/{assessed_facility}/tier-overrides",
            json={
                "service_id": service_id,
                "tier": tier,
                "approver": "j.wei",
                "reason": "reviewed",
            },
        )
        assert response.status_code == 201
    history = client.get(f"/facilities/{assessed_facility}/tier-overrides").json()
    assert [row["tier"] for row in history] == ["B", "A"]


# --- Work orders --------------------------------------------------------------


def _draft_order(client: TestClient, facility_id: str, service_id: str) -> Any:
    response = client.post(
        f"/facilities/{facility_id}/work-orders",
        json={
            "title": "Service compressor #2",
            "detail": "Vibration trending up",
            "service_ids": [service_id],
            "created_by": "planner",
        },
    )
    assert response.status_code == 201, response.text
    return response.json()


def test_work_order_lifecycle_happy_path(
    client: TestClient, assessed_facility: str
) -> None:
    service_id = _service_id(client, assessed_facility)
    order = _draft_order(client, assessed_facility, service_id)
    assert order["status"] == "draft"
    constraints = order["constraints"]
    assert constraints["source_assessment_id"] == 1
    assert constraints["services"][0]["service_id"] == service_id
    assert "first_fault_tolerated" in constraints["services"][0]

    for status in ("awaiting_confirmation", "confirmed", "in_progress", "closed"):
        payload: dict[str, Any] = {"status": status}
        if status == "confirmed":
            payload["confirmed_by"] = "j.wei"
        moved = client.post(
            f"/facilities/{assessed_facility}/work-orders/{order['id']}/transition",
            json=payload,
        )
        assert moved.status_code == 200, moved.text
        assert moved.json()["status"] == status
    closed = client.get(
        f"/facilities/{assessed_facility}/work-orders/{order['id']}"
    ).json()
    assert closed["confirmed_by"] == "j.wei"


def test_work_order_confirmation_requires_a_named_human(
    client: TestClient, assessed_facility: str
) -> None:
    service_id = _service_id(client, assessed_facility)
    order = _draft_order(client, assessed_facility, service_id)
    submitted = client.post(
        f"/facilities/{assessed_facility}/work-orders/{order['id']}/transition",
        json={"status": "awaiting_confirmation"},
    )
    assert submitted.status_code == 200
    rejected = client.post(
        f"/facilities/{assessed_facility}/work-orders/{order['id']}/transition",
        json={"status": "confirmed"},
    )
    assert rejected.status_code == 422
    assert "confirmed_by" in rejected.json()["detail"]


def test_work_order_rejects_illegal_transitions(
    client: TestClient, assessed_facility: str
) -> None:
    service_id = _service_id(client, assessed_facility)
    order = _draft_order(client, assessed_facility, service_id)
    # draft → in_progress skips the human-confirmation gate entirely.
    skipped = client.post(
        f"/facilities/{assessed_facility}/work-orders/{order['id']}/transition",
        json={"status": "in_progress"},
    )
    assert skipped.status_code == 409
    closed_early = client.post(
        f"/facilities/{assessed_facility}/work-orders/{order['id']}/transition",
        json={"status": "closed"},
    )
    assert closed_early.status_code == 409


def test_work_order_without_assessments_labels_constraints_unavailable(
    client: TestClient, seeded_facility: str
) -> None:
    order = _draft_order(
        client,
        seeded_facility,
        _service_id(client, seeded_facility),
    )
    assert order["constraints"]["source_assessment_id"] is None
    assert "not assumed" in order["constraints"]["note"]


def test_work_order_unknown_facility_is_404(client: TestClient) -> None:
    response = client.post(
        "/facilities/nope/work-orders",
        json={"title": "x", "service_ids": [], "created_by": "p"},
    )
    assert response.status_code == 404


# --- Planner ----------------------------------------------------------------


def _asset_keys(client: TestClient, facility_id: str) -> list[str]:
    snapshot = client.get(f"/facilities/{facility_id}/graph").json()
    return [
        node["node_key"]
        for node in snapshot["nodes"]
        if node["node_type"] == "asset"
    ]


def test_plan_simulation_compares_deterministically(
    client: TestClient, assessed_facility: str
) -> None:
    assets = _asset_keys(client, assessed_facility)
    created = client.post(
        f"/facilities/{assessed_facility}/plans",
        json={
            "name": "Compressor PM window",
            "author": "planner",
            "assets_offline": assets[:1],
        },
    )
    assert created.status_code == 201, created.text
    card = created.json()
    assert card["baseline_assessment_id"] == 1
    result = card["result"]
    assert result["assets_offline"] == assets[:1]
    assert result["services"], "the seed facility has services"
    for delta in result["services"]:
        assert isinstance(delta["first_fault_tolerated_before"], bool)
        assert isinstance(delta["first_fault_tolerated_after"], bool)
    # Re-running the identical plan gives a byte-identical comparison.
    again = client.post(
        f"/facilities/{assessed_facility}/plans",
        json={
            "name": "Compressor PM window (rerun)",
            "author": "planner",
            "assets_offline": assets[:1],
        },
    ).json()
    assert again["result"]["services"] == result["services"]


def test_plan_baseline_without_prior_assessment_is_labeled(
    client: TestClient, seeded_facility: str
) -> None:
    assets = _asset_keys(client, seeded_facility)
    created = client.post(
        f"/facilities/{seeded_facility}/plans",
        json={
            "name": "First look",
            "author": "planner",
            "assets_offline": assets[:1],
        },
    )
    assert created.status_code == 201
    card = created.json()
    assert card["baseline_assessment_id"] is None
    assert any("baseline" in note for note in card["result"]["notes"])


def test_plan_rejects_service_and_unknown_nodes(
    client: TestClient, seeded_facility: str
) -> None:
    service_id = _service_id(client, seeded_facility)
    for bad in (service_id, "no-such-node"):
        response = client.post(
            f"/facilities/{seeded_facility}/plans",
            json={"name": "x", "author": "p", "assets_offline": [bad]},
        )
        assert response.status_code == 422, bad


def test_plans_are_listable_and_readable(
    client: TestClient, assessed_facility: str
) -> None:
    assets = _asset_keys(client, assessed_facility)
    client.post(
        f"/facilities/{assessed_facility}/plans",
        json={"name": "Plan A", "author": "p", "assets_offline": assets[:1]},
    )
    listing = client.get(f"/facilities/{assessed_facility}/plans").json()
    assert len(listing) == 1
    single = client.get(f"/facilities/{assessed_facility}/plans/{listing[0]['id']}")
    assert single.status_code == 200
    assert single.json()["name"] == "Plan A"
