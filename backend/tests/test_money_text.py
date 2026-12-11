"""Amounts written inside plan text are converted to the traveler's currency."""
from __future__ import annotations

from app.services.llm import _language_rule, _localize_money_text


def test_tokens_are_converted_and_formatted():
    out = _localize_money_text({"savings_tip": "Save [[USD 600]] by flying mid-week."}, 1.4, "CAD")
    assert out["savings_tip"] == "Save CAD 840 by flying mid-week."


def test_food_price_ranges_are_converted():
    out = _localize_money_text({"food_spots": [{"avg_price": "[[USD 10]]–[[USD 20]]"}]}, 1350, "KRW")
    assert out["food_spots"][0]["avg_price"] == "KRW 14,000–KRW 27,000"


def test_stray_dollar_amounts_are_converted():
    out = _localize_money_text({"note": "Lunch is about $15, dinner USD 1,200"}, 2.0, "EUR")
    assert out["note"] == "Lunch is about EUR 30, dinner EUR 2,400"


def test_other_dollar_currencies_are_left_alone():
    out = _localize_money_text({"note": "A taxi costs HK$80"}, 1.4, "CAD")
    assert out["note"] == "A taxi costs HK$80"


def test_urls_and_internal_fields_are_untouched():
    plan = {"booking_url": "https://x.com/$5", "_raw": "$5", "priceEstimate": {"currency": "USD"}}
    assert _localize_money_text(plan, 2.0, "CAD") == plan


def test_usd_trip_still_strips_tokens():
    assert _localize_money_text("[[USD 25]]", 1.0, "USD") == "USD 25"


def test_korean_rule_keeps_city_names_in_english():
    rule = _language_rule("ko", ["Tokyo, Japan", "Kyoto, Japan"])
    assert "한국어" in rule and "Tokyo, Japan, Kyoto, Japan" in rule
    assert _language_rule("en", ["Tokyo"]) == ""


def test_temperature_tokens_become_degrees():
    note = "2월의 후쿠오카는 평균 기온이 [[C 10]]에서 [[C 15]]도 사이로, 쌀쌀해요."
    out = _localize_money_text({"weather_note": note}, 1350, "KRW")
    assert out["weather_note"] == "2월의 후쿠오카는 평균 기온이 10°C에서 15°C 사이로, 쌀쌀해요."
    assert _localize_money_text("Nights of [[C -2]] or [[°F 41]].", 1.0, "USD") == "Nights of -2°C or 41°F."


def test_leftover_tokens_lose_their_brackets():
    assert _localize_money_text("Snacks [[JPY 1,500]]", 1.0, "USD") == "Snacks JPY 1,500"


def test_amounts_are_rounded_and_korean_uses_units():
    out = _localize_money_text({"tip": "Save [[USD 685]] here"}, 1350, "KRW", "ko")
    assert out["tip"] == "Save 920,000원 here"  # 924,750 → 만원 scale
    assert _localize_money_text("[[USD 4]]", 1350, "KRW", "ko") == "5,400원"  # small stays precise
    assert _localize_money_text("[[USD 412]]", 1.0, "USD") == "USD 410"
