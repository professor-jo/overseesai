"""Google sign-in: new accounts, returning users, and linking by email."""
from __future__ import annotations

import pytest

from app.routes import auth as auth_routes


def fake_claims(sub="g-123", email="traveler@gmail.com", name="Ji Woo", verified=True):
    return {"sub": sub, "email": email, "name": name, "email_verified": verified}


@pytest.fixture
def google(monkeypatch):
    monkeypatch.setattr(auth_routes, "GOOGLE_CLIENT_ID", "test-client.apps.googleusercontent.com")
    claims = {"value": fake_claims()}
    monkeypatch.setattr(auth_routes, "verify_google_credential", lambda cred: claims["value"])
    return claims


def sign_in(client):
    return client.post("/auth/google", json={"credential": "fake-id-token"})


def test_config_exposes_client_id(client, google):
    assert client.get("/auth/config").json() == {"google_client_id": "test-client.apps.googleusercontent.com"}


def test_first_sign_in_creates_account_and_returning_user_gets_same_one(client, google):
    first = sign_in(client)
    assert first.status_code == 200
    assert first.json()["email"] == "traveler@gmail.com"
    headers = {"Authorization": f"Bearer {first.json()['access_token']}"}
    trip = {"title": "Seoul → Fukuoka", "origin": "Seoul", "destination": "Fukuoka",
            "start_date": "2027-02-01", "end_date": "2027-02-04", "plan": {"days": []}, "prefs": {}}
    assert client.post("/trips", json=trip, headers=headers).status_code in (200, 201)

    again = sign_in(client)
    assert again.json()["username"] == first.json()["username"]
    headers = {"Authorization": f"Bearer {again.json()['access_token']}"}
    trips = client.get("/trips", headers=headers).json()
    assert [t["destination"] for t in trips] == ["Fukuoka"]


def test_existing_password_account_is_linked_by_email(client, google):
    client.post("/auth/register", json={"username": "alice", "email": "traveler@gmail.com", "password": "pass12"})
    res = sign_in(client)
    assert res.json()["username"] == "alice"
    # The password still works for that account.
    assert client.post("/auth/login", json={"username": "alice", "password": "pass12"}).status_code == 200


def test_username_clash_gets_a_suffix(client, google):
    client.post("/auth/register", json={"username": "JiWoo", "email": "other@example.com", "password": "pass12"})
    assert sign_in(client).json()["username"] == "JiWoo2"


def test_unverified_email_or_bad_token_is_rejected(client, google, monkeypatch):
    google["value"] = fake_claims(verified=False)
    assert sign_in(client).status_code == 401

    def boom(cred):
        raise ValueError("bad token")
    monkeypatch.setattr(auth_routes, "verify_google_credential", boom)
    assert sign_in(client).status_code == 401


def test_google_only_account_cannot_password_login(client, google):
    username = sign_in(client).json()["username"]
    assert client.post("/auth/login", json={"username": username, "password": ""}).status_code == 401


def test_not_configured_returns_503(client, monkeypatch):
    monkeypatch.setattr(auth_routes, "GOOGLE_CLIENT_ID", "")
    assert sign_in(client).status_code == 503
