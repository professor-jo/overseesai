"""The model's JSON is sometimes broken; that must never become an empty plan."""
from __future__ import annotations

import json
from types import SimpleNamespace

import pytest

from app.services import llm

PLAN = {
    "overview": "Eat, walk, }, repeat,]",
    "hotels": [{"name": "H", "price_per_night": 100}],
    "activities": [{"name": "A"}],
    "food_spots": [{"name": "F"}],
    "itinerary": [{"day": 1}],
    "recommended_places": [{"name": "P"}],
    "budget_breakdown": {"hotels_total": 100, "savings_tip": 'Say "ciao",}'},
}
GOOD = json.dumps(PLAN)
TRAILING_COMMA = GOOD[:-2] + ",\n  }}"
BROKEN = GOOD.replace('"activities":', '"activities"')
PREFS = {"origin": "Seoul", "destination": "Rome", "start_date": "2027-03-23", "end_date": "2027-03-27",
         "budget": 3000, "currency": "USD"}


def _fake_model(monkeypatch, *outputs):
    calls = []

    class Stream(list):
        def __enter__(self):
            return self

        def __exit__(self, *exc):
            return False

    def stream(**kwargs):
        calls.append(kwargs)
        return Stream([SimpleNamespace(type="response.output_text.delta", delta=outputs[len(calls) - 1])])

    monkeypatch.setattr(llm, "_get_client", lambda: SimpleNamespace(responses=SimpleNamespace(stream=stream)))
    monkeypatch.setattr(llm, "_currency_rates", lambda *a: {})
    return calls


def test_trailing_comma_is_repaired_without_touching_text():
    with pytest.raises(json.JSONDecodeError):
        json.loads(TRAILING_COMMA)
    plan = llm._parse_trip_plan_payload(TRAILING_COMMA)
    assert plan["food_spots"] == PLAN["food_spots"]
    assert plan["overview"] == PLAN["overview"]
    assert plan["budget_breakdown"]["savings_tip"] == PLAN["budget_breakdown"]["savings_tip"]


def test_nested_object_is_not_mistaken_for_the_plan():
    assert llm._parse_trip_plan_payload(BROKEN)["_parse_error"] is True


def test_broken_plan_is_generated_again(monkeypatch):
    calls = _fake_model(monkeypatch, BROKEN, GOOD)
    assert llm.generate_trip_plan(PREFS)["food_spots"] == PLAN["food_spots"]
    assert len(calls) == 2


def test_cut_off_plan_is_generated_again(monkeypatch):
    cut_off = json.dumps({k: v for k, v in PLAN.items() if k != "recommended_places"})
    calls = _fake_model(monkeypatch, cut_off, GOOD)
    assert llm.generate_trip_plan(PREFS)["recommended_places"] == PLAN["recommended_places"]
    assert len(calls) == 2


def test_two_broken_plans_give_an_error_not_empty_tabs(monkeypatch):
    _fake_model(monkeypatch, BROKEN, BROKEN)
    with pytest.raises(RuntimeError, match="try again"):
        llm.generate_trip_plan(PREFS)
