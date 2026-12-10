"""Sharing a plan by link without an account."""
from __future__ import annotations

from tests.conftest import SAMPLE_PLAN, SAMPLE_PREFS

PAYLOAD = {
    "title": "Tokyo trip",
    "origin": "Toronto",
    "destination": "Tokyo",
    "start_date": "2027-04-01",
    "end_date": "2027-04-06",
    "plan": SAMPLE_PLAN,
    "prefs": SAMPLE_PREFS,
}


def test_anonymous_share_needs_no_auth(client):
    res = client.post("/share", json=PAYLOAD)
    assert res.status_code == 201
    token = res.json()["share_token"]
    assert len(token) == 32


def test_anonymous_share_link_returns_the_plan(client):
    token = client.post("/share", json=PAYLOAD).json()["share_token"]
    res = client.get(f"/shared/{token}")
    assert res.status_code == 200
    body = res.json()
    assert body["plan"] == SAMPLE_PLAN
    assert body["prefs"] == SAMPLE_PREFS
    assert body["destination"] == "Tokyo"


def test_each_anonymous_share_gets_its_own_token(client):
    a = client.post("/share", json=PAYLOAD).json()["share_token"]
    b = client.post("/share", json=PAYLOAD).json()["share_token"]
    assert a != b


def test_anonymous_share_rejects_empty_plan(client):
    res = client.post("/share", json={**PAYLOAD, "plan": {}})
    assert res.status_code == 400


def test_anonymous_share_rejects_oversized_plan(client):
    res = client.post("/share", json={**PAYLOAD, "plan": {"blob": "x" * (600 * 1024)}})
    assert res.status_code == 413


def test_account_share_links_still_work(client, auth_headers, saved_trip_id):
    token = client.post(f"/trips/{saved_trip_id}/share", headers=auth_headers).json()["share_token"]
    assert client.get(f"/shared/{token}").status_code == 200
