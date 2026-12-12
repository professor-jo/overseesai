"""One link that shows every trip on an account."""
from __future__ import annotations

TRIP = {"title": "", "origin": "Seoul", "destination": "Kyoto", "start_date": "2027-02-19",
        "end_date": "2027-02-22", "plan": {"hotels": [{"name": "H"}]}, "prefs": {"group_size": 2}}


def _user(client, name):
    res = client.post("/auth/register", json={"username": name, "email": f"{name}@example.com", "password": "Passw0rd!x"})
    body = res.json()
    return {"Authorization": f"Bearer {body.get('access_token') or body.get('token')}"}


def _save(client, headers, **over):
    return client.post("/trips", json={**TRIP, **over}, headers=headers).json()["id"]


def test_off_by_default_and_requires_login(client):
    assert client.get("/trips/share-all").status_code == 401
    assert client.post("/trips/share-all").status_code == 401
    assert client.get("/trips/share-all", headers=_user(client, "owner")).json() == {"share_token": None}


def test_friend_sees_all_trips_including_later_ones_without_login(client):
    me = _user(client, "owner")
    _save(client, me)
    token = client.post("/trips/share-all", headers=me).json()["share_token"]
    assert client.post("/trips/share-all", headers=me).json()["share_token"] == token
    later = _save(client, me, destination="Nagoya")
    body = client.get(f"/shared-trips/{token}").json()
    assert body["owner"] == "owner"
    assert {t["destination"] for t in body["trips"]} == {"Kyoto", "Nagoya"}
    assert "email" not in str(body)
    assert client.get(f"/shared-trips/{token}/{later}").json()["plan"] == TRIP["plan"]


def test_link_never_reaches_another_accounts_trips(client):
    me, other = _user(client, "owner"), _user(client, "other")
    theirs = _save(client, other)
    token = client.post("/trips/share-all", headers=me).json()["share_token"]
    assert client.get(f"/shared-trips/{token}").json()["trips"] == []
    assert client.get(f"/shared-trips/{token}/{theirs}").status_code == 404


def test_turning_it_off_kills_the_link_for_good(client):
    me = _user(client, "owner")
    trip = _save(client, me)
    old = client.post("/trips/share-all", headers=me).json()["share_token"]
    assert client.delete("/trips/share-all", headers=me).status_code == 204
    assert client.get(f"/shared-trips/{old}").status_code == 404
    assert client.get(f"/shared-trips/{old}/{trip}").status_code == 404
    assert client.post("/trips/share-all", headers=me).json()["share_token"] != old
