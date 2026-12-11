"""Plans carry live rates between the traveler's currency and each local currency."""
from __future__ import annotations

from app.services import llm


def test_rates_are_relative_to_home_currency(monkeypatch):
    monkeypatch.setattr(llm, "_live_usd_rates", lambda: ({"USD": 1.0, "KRW": 1400.0, "JPY": 150.0}, "2026-12-11"))
    out = llm._currency_rates("KRW", ["jpy", "JPY", "KRW", "XYZ", None])
    assert out["_rates_date"] == "2026-12-11"
    assert [c["code"] for c in out["_local_currencies"]] == ["JPY", "KRW", "XYZ"]
    jpy, krw, xyz = out["_local_currencies"]
    assert abs(jpy["home_per_local"] - 1400 / 150) < 1e-9
    assert krw["home_per_local"] == 1.0
    assert xyz["home_per_local"] is None
