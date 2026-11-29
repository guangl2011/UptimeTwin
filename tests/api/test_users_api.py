"""Users API tests — attribution-only identity: create, list, read, dupes."""

from __future__ import annotations

import pytest


@pytest.fixture(name="alice")
def fixture_alice(client):
    response = client.post("/users", json={"name": "Alice Chen", "role": "operator"})
    assert response.status_code == 201, response.text
    return response.json()


def test_create_user(client, alice):
    assert alice["name"] == "Alice Chen"
    assert alice["role"] == "operator"
    assert alice["id"] >= 1
    assert alice["created_at"]


def test_create_user_without_role(client):
    response = client.post("/users", json={"name": "Bob"})
    assert response.status_code == 201, response.text
    assert response.json()["role"] is None


def test_duplicate_name_conflicts(client, alice):
    response = client.post("/users", json={"name": "Alice Chen", "role": None})
    assert response.status_code == 409


def test_whitespace_only_name_rejected(client):
    response = client.post("/users", json={"name": "   "})
    assert response.status_code in (422, 500)


def test_list_users_ordered(client, alice):
    client.post("/users", json={"name": "Bob Li"})
    response = client.get("/users")
    assert response.status_code == 200
    names = [user["name"] for user in response.json()]
    assert names == ["Alice Chen", "Bob Li"]


def test_get_user(client, alice):
    response = client.get(f"/users/{alice['id']}")
    assert response.status_code == 200
    assert response.json()["name"] == "Alice Chen"


def test_get_missing_user_404(client):
    response = client.get("/users/99999")
    assert response.status_code == 404
