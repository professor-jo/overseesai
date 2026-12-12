from __future__ import annotations

import json
import re
import os
from typing import Any, Dict, List, Optional

import httpx as _httpx
from openai import OpenAI

# Fallback rates (USD → currency) used when Frankfurter API is unreachable
_USD_FALLBACK_RATES: Dict[str, float] = {
    "EUR": 0.92, "GBP": 0.79, "CAD": 1.37, "AUD": 1.53,
    "JPY": 157.0, "KRW": 1350.0, "CNY": 7.25, "INR": 83.0,
    "SGD": 1.34, "CHF": 0.89, "SEK": 10.6, "NZD": 1.65,
    "THB": 35.0, "MXN": 17.0, "BRL": 5.0, "MYR": 4.7,
    "IDR": 15900.0, "PHP": 56.0,
}


def _get_usd_rate(currency: str) -> float:
    """Return units of `currency` per 1 USD via Frankfurter (ECB data, free, no key)."""
    if currency == "USD":
        return 1.0
    try:
        resp = _httpx.get(
            "https://api.frankfurter.app/latest",
            params={"from": "USD", "to": currency},
            timeout=5.0,
        )
        resp.raise_for_status()
        return float(resp.json()["rates"][currency])
    except Exception:
        return _USD_FALLBACK_RATES.get(currency, 1.0)


_LIVE_RATES: Dict[str, Any] = {"at": 0.0, "date": "", "rates": {}}


def _live_usd_rates() -> tuple[Dict[str, float], str]:
    """All currencies per 1 USD (open.er-api.com, free, no key), cached for an hour."""
    import time

    if _LIVE_RATES["rates"] and time.time() - _LIVE_RATES["at"] < 3600:
        return _LIVE_RATES["rates"], _LIVE_RATES["date"]
    try:
        resp = _httpx.get("https://open.er-api.com/v6/latest/USD", timeout=5.0)
        resp.raise_for_status()
        data = resp.json()
        rates = {k: float(v) for k, v in (data.get("rates") or {}).items()}
        if rates:
            from datetime import datetime, timezone
            stamp = data.get("time_last_update_unix")
            date = datetime.fromtimestamp(stamp, timezone.utc).date().isoformat() if stamp else ""
            _LIVE_RATES.update(at=time.time(), date=date, rates=rates)
            return rates, date
    except Exception:
        pass
    return {"USD": 1.0, **_USD_FALLBACK_RATES}, ""


def _currency_rates(home: str, local_codes: Any) -> Dict[str, Any]:
    """Exchange rates between the traveler's currency and each destination currency."""
    codes: List[str] = []
    for c in local_codes if isinstance(local_codes, list) else [local_codes]:
        code = str(c or "").strip().upper()[:3]
        if re.fullmatch(r"[A-Z]{3}", code) and code not in codes:
            codes.append(code)
    rates, date = _live_usd_rates()
    out = []
    for code in codes:
        if code == home:
            out.append({"code": code, "home_per_local": 1.0})
        elif code in rates and home in rates and rates[code] > 0:
            out.append({"code": code, "home_per_local": rates[home] / rates[code]})
        else:
            out.append({"code": code, "home_per_local": None})
    return {"_local_currencies": out, "_rates_date": date}


def _convert_prices(plan: Dict[str, Any], rate: float) -> Dict[str, Any]:
    """Multiply every numeric price field in plan by rate (USD → user currency)."""
    if rate == 1.0:
        return plan

    def cv(v: Any) -> Any:
        return round(v * rate) if isinstance(v, (int, float)) else v

    bb = plan.get("budget_breakdown") or {}
    for k in ("hotels_total", "activities_total", "food_total",
              "transport_total", "shopping_misc_total", "grand_total"):
        bb[k] = cv(bb.get(k, 0))
    for k in ("hotels_range", "activities_range", "food_range",
              "transport_range", "shopping_misc_range"):
        rng = bb.get(k) or {}
        rng["min"] = cv(rng.get("min", 0))
        rng["max"] = cv(rng.get("max", 0))
    tb = bb.get("transport_breakdown") or {}
    intl = tb.get("international") or {}
    intl["min"] = cv(intl.get("min", 0))
    intl["max"] = cv(intl.get("max", 0))
    tb["local"] = cv(tb.get("local", 0))

    for h in plan.get("hotels") or []:
        h["price_per_night"] = cv(h.get("price_per_night", 0))
    for a in plan.get("activities") or []:
        a["cost_per_person"] = cv(a.get("cost_per_person", 0))
    for t in plan.get("transportation_options") or []:
        pe = t.get("priceEstimate") or {}
        pe["min"] = cv(pe.get("min", 0))
        pe["max"] = cv(pe.get("max", 0))
    for day in plan.get("itinerary") or []:
        day["estimated_daily_cost"] = cv(day.get("estimated_daily_cost", 0))

    return plan

OPENAI_API_KEY = os.getenv("OPENAI_API_KEY")
OPENAI_MODEL = os.getenv("OPENAI_MODEL", "gpt-4o-mini")

_client: Optional[OpenAI] = None


def _get_client() -> OpenAI:
    global _client
    if _client is not None:
        return _client
    if not OPENAI_API_KEY:
        raise RuntimeError("OPENAI_API_KEY is not set. Add it to backend/.env before starting the server.")
    _client = OpenAI(api_key=OPENAI_API_KEY)
    return _client


def _responses_text(*, instructions: str, user_input: str, max_output_tokens: int = 2000) -> str:
    client = _get_client()
    _MODELS_NO_TEMP = ("o1", "o3", "o4", "gpt-5")
    supports_temp = not any(OPENAI_MODEL.startswith(m) for m in _MODELS_NO_TEMP)
    kwargs: Dict[str, Any] = dict(
        model=OPENAI_MODEL,
        instructions=instructions,
        input=user_input,
        max_output_tokens=max_output_tokens,
    )
    if supports_temp:
        kwargs["temperature"] = 0.5
    resp = client.responses.create(**kwargs)
    return (resp.output_text or "").strip()




def _extract_first_json_object(raw: str) -> Optional[Dict[str, Any]]:
    """Best-effort JSON extraction when model adds surrounding text."""
    decoder = json.JSONDecoder()
    for idx, ch in enumerate(raw):
        if ch != "{":
            continue
        try:
            obj, _ = decoder.raw_decode(raw[idx:])
            if isinstance(obj, dict):
                return obj
        except json.JSONDecodeError:
            continue
    return None


_JSON_STRING_OR_TRAILING_COMMA = re.compile(r'"(?:[^"\\]|\\.)*"|,(?=\s*[}\]])')


def _drop_trailing_commas(raw: str) -> str:
    """Remove commas before a closing bracket, leaving text inside strings alone."""
    return _JSON_STRING_OR_TRAILING_COMMA.sub(lambda m: "" if m.group(0) == "," else m.group(0), raw)


def _is_usable_plan(plan: Dict[str, Any]) -> bool:
    """Every trip has these (hotels are empty on day trips). Places come late in the
    JSON, so they also show that the plan wasn't cut off."""
    return bool(
        plan.get("activities")
        and plan.get("food_spots")
        and (plan.get("itinerary") or plan.get("weekly_plan"))
        and plan.get("recommended_places")
    )


def _default_trip_plan(raw_text: str) -> Dict[str, Any]:
    return {
        "overview": "Could not parse the trip plan. The response may have been too large — try a shorter trip or fewer destinations.",
        "destination_highlights": "",
        "hotels": [],
        "activities": [],
        "food_spots": [],
        "transportation_options": [],
        "itinerary": [],
        "weekly_plan": [],
        "budget_breakdown": {
            "hotels_total": 0, "hotels_range": {"min": 0, "max": 0},
            "activities_total": 0, "activities_range": {"min": 0, "max": 0},
            "food_total": 0, "food_range": {"min": 0, "max": 0},
            "transport_total": 0,
            "transport_range": {"min": 0, "max": 0},
            "transport_breakdown": {"international": {"min": 0, "max": 0, "note": ""}, "local": 0},
            "shopping_misc_total": 0, "shopping_misc_range": {"min": 0, "max": 0},
            "grand_total": 0, "within_budget": True, "savings_tip": ""
        },
        "local_tips": [],
        "recommended_places": [],
        "must_try_foods": [],
        "weather_note": "",
        "currency_note": "",
        "_parse_error": True,
        "_raw": raw_text[:2000],
    }


def _parse_trip_plan_payload(raw: str) -> Dict[str, Any]:
    cleaned = raw.strip()
    if cleaned.startswith("```"):
        cleaned = cleaned.split("```")[1]
        if cleaned.startswith("json"):
            cleaned = cleaned[4:]
        cleaned = cleaned.strip()

    parsed: Optional[Dict[str, Any]] = None
    for candidate in (cleaned, _drop_trailing_commas(cleaned)):
        try:
            data = json.loads(candidate)
            if isinstance(data, str):
                data = json.loads(data)
            if isinstance(data, dict):
                parsed = data
        except json.JSONDecodeError:
            # When the outer object is broken this can find one nested inside it
            # (a single hotel, say), which must not pass for the whole plan.
            found = _extract_first_json_object(candidate)
            if found and _is_usable_plan(found):
                parsed = found
        if parsed:
            break

    if not parsed:
        return _default_trip_plan(cleaned)

    fallback = _default_trip_plan(cleaned)
    fallback.pop("_parse_error", None)
    fallback.pop("_raw", None)
    fallback.update(parsed)

    # Recompute grand_total from components so it's always consistent
    bb = fallback.get("budget_breakdown", {})
    computed_total = (
        (bb.get("hotels_total") or 0)
        + (bb.get("activities_total") or 0)
        + (bb.get("food_total") or 0)
        + (bb.get("transport_total") or 0)
        + (bb.get("shopping_misc_total") or 0)
    )
    if computed_total > 0:
        bb["grand_total"] = computed_total

    return fallback





def _resolve_transport_mode(origin: str, destination: str, transport_mode: str) -> tuple[str, Optional[str]]:
    """
    Returns (effective_mode, override_reason).
    If user chose own_car/car_rental but the route requires crossing an ocean,
    we force 'flight' and return a reason string.
    """
    if transport_mode not in ("own_car", "car_rental"):
        return transport_mode, None

    check = _responses_text(
        instructions="You are a geography expert. Answer with only YES or NO.",
        user_input=(
            f"Can a person physically drive by land from '{origin}' to '{destination}' "
            "without crossing any ocean? Consider all land borders and road connections. "
            "Answer YES only if a continuous land/road route exists."
        ),
        max_output_tokens=5,
    )
    if check.strip().upper().startswith("Y"):
        return transport_mode, None

    label = "Own Car" if transport_mode == "own_car" else "Car Rental"
    reason = (
        f"{label} isn't feasible for this route (no drivable land connection between "
        f"{origin} and {destination}). Switched to flight automatically."
    )
    return "flight", reason


def _build_trip_plan_prompt(preferences: Dict[str, Any]) -> tuple[str, str]:
    """Build and return (instructions, user_input) for trip plan generation."""
    origin = preferences.get("origin", "")
    destination = preferences.get("destination", "")
    destinations = preferences.get("destinations", [])  # multi-city list
    is_multi_city = len(destinations) > 1
    start_date = preferences.get("start_date", "")
    end_date = preferences.get("end_date", "")
    budget = preferences.get("budget", 0)
    currency = preferences.get("currency", "USD")
    budget_priorities = preferences.get("budget_priorities", [])
    activity_preferences = preferences.get("activity_preferences", [])
    trip_type = preferences.get("trip_type", "solo")
    group_size = preferences.get("group_size", 1)
    budget_type = preferences.get("budget_type", "total")
    additional_notes = preferences.get("additional_notes", "")
    transport_modes = preferences.get("transport_modes") or [preferences.get("transport_mode", "flight")]
    transport_mode = transport_modes[0]  # primary mode — used for cabin_rule logic below
    accommodation_type = preferences.get("accommodation_type", "hotel")

    effective_total = budget * group_size if budget_type == "per_person" else budget
    per_person = budget if budget_type == "per_person" else (budget / max(group_size, 1))

    # Compute number of nights (0 for same-day / day-trip)
    try:
        from datetime import date as dt
        d1 = dt.fromisoformat(start_date)
        d2 = dt.fromisoformat(end_date)
        nights = max(0, (d2 - d1).days)
    except Exception:
        nights = 5

    # Map user-facing priority labels to budget_breakdown keys
    _priority_map = {
        "hotels": "hotels_total", "hotel": "hotels_total",
        "activities": "activities_total", "activity": "activities_total",
        "food": "food_total", "food & dining": "food_total", "dining": "food_total",
        "transportation": "transport_total", "transport": "transport_total",
        "shopping": "shopping_misc_total", "entertainment": "activities_total",
    }

    # Formula-based allocation: linear weights from rank, with minimum floors
    _budget_cats = [
        ("hotels_total",       "hotels"),
        ("activities_total",   "activities"),
        ("food_total",         "food"),
        ("transport_total",    "transport"),
        ("shopping_misc_total","shopping_misc"),
    ]
    key_rank: Dict[str, int] = {}
    for i, p in enumerate(budget_priorities):
        mapped = _priority_map.get(p.lower().strip())
        if mapped and mapped not in key_rank:
            key_rank[mapped] = i + 1
    next_r = len(budget_priorities) + 1
    for key, _ in _budget_cats:
        if key not in key_rank:
            key_rank[key] = next_r; next_r += 1

    # Exclude transport from percentage allocation — its cost is determined by pricing rules, not preference
    _alloc_cats = [(k, n) for k, n in _budget_cats if k != "transport_total"]
    n = len(_alloc_cats)
    weights = {key: max(1, n + 1 - key_rank[key]) for key, _ in _alloc_cats}
    total_w = sum(weights.values())
    pcts: Dict[str, float] = {key: weights[key] / total_w for key, _ in _alloc_cats}

    # Enforce minimum floor for shopping
    if pcts.get("shopping_misc_total", 1) < 0.12:
        deficit = 0.12 - pcts["shopping_misc_total"]
        others = [k for k, _ in _alloc_cats if k != "shopping_misc_total"]
        ot = sum(pcts[k] for k in others)
        if ot > 0:
            for k in others:
                pcts[k] -= deficit * pcts[k] / ot
        pcts["shopping_misc_total"] = 0.12

    target_alloc = " | ".join(
        f"{name}: {round(pcts[key] * 100)}%"
        for key, name in _alloc_cats
    )
    priority_allocation = ", ".join(
        f"#{i+1} {p}" for i, p in enumerate(budget_priorities)
    ) if budget_priorities else "none"

    # Rank for each category (1 = highest priority)
    num_cats = len(_budget_cats)
    accom_rank  = key_rank.get("hotels_total",        num_cats)
    food_rank   = key_rank.get("food_total",           num_cats)
    activity_rank = key_rank.get("activities_total",   num_cats)
    shopping_rank = key_rank.get("shopping_misc_total",num_cats)

    def _quality_label(rank):
        if rank <= 2: return "HIGH"
        if rank <= 4: return "MEDIUM"
        return "LOW"

    accom_quality   = _quality_label(accom_rank)
    food_quality    = _quality_label(food_rank)
    activity_quality = _quality_label(activity_rank)
    shopping_quality = _quality_label(shopping_rank)

    is_luxury = "luxury" in [p.lower() for p in activity_preferences]
    transport_rank = next(
        (i + 1 for i, p in enumerate(budget_priorities) if "transport" in p.lower()),
        len(budget_priorities) + 1,
    )
    if is_luxury or transport_rank == 1:
        cabin_rule = "Recommend First Class or Business Class as primary option."
    elif transport_rank <= 3:
        cabin_rule = "Recommend Business Class or Premium Economy as primary option."
    else:
        cabin_rule = "Recommend Economy as primary option."

    long_trip = nights > 7
    num_weeks = -(-nights // 7)  # ceiling division
    billing_days = max(1, nights)  # use 1 day minimum for food/shopping budgets on day trips

    # For multi-city trips, scale counts per city (min 2 each) and add city field to schema
    num_cities = len(destinations) if is_multi_city else 1
    city_field = ',"city":str' if is_multi_city else ""
    hotels_schema = f'{{"name":str,"type":str,"stars":num,"price_per_night":num,"location":str,"why":str,"amenities":[str],"booking_url":str{city_field}}}'
    activities_schema = f'{{"name":str,"category":str,"cost_per_person":num,"duration":str,"description":str,"best_time":str,"tags":[str],"booking_url":str{city_field}}}'
    food_spots_schema = f'{{"name":str,"cuisine":str,"avg_price":str,"neighborhood":str,"popular_dish":str,"why_popular":str,"review_summary":str,"booking_url":str{city_field}}}'

    hotels_count   = 0 if nights == 0 else max(4, 2 * num_cities)
    activities_count_short = max(6, 2 * num_cities)
    activities_count_long  = max(8, 3 * num_cities)
    food_count     = max(6, 2 * num_cities)

    if long_trip:
        schedule_schema = (
            '"weekly_plan":[{"week":num,"dates":str,"theme":str,"focus":str,'
            '"highlights":[str],"suggested_excursions":[str],"pacing_note":str}],'
            '"itinerary":[],'
        )
        counts_line = (
            f"Counts: EXACTLY {num_weeks} weekly_plan entries (one per week), {hotels_count} hotels, "
            f"{activities_count_long} activities, {food_count} food_spots, 5 must_try_foods, 5 recommended_places. "
        )
        weekly_instructions = (
            f"weekly_plan: {num_weeks} entries, one per week. "
            "dates = human-readable range (e.g. 'Jun 3 - Jun 9'). "
            "theme = short catchy title (e.g. 'Settling In & City Highlights'). "
            "focus = 1 sentence on what to prioritise that week. "
            "highlights = 4-5 specific recommended activities/places for that week (real names). "
            "suggested_excursions = 1-2 optional day-trips or nearby towns worth visiting. "
            "pacing_note = 1 practical sentence on pace/logistics for the week.\n"
        )
    else:
        schedule_schema = (
            '"itinerary":[{"day":num,"date":str,"theme":str,"morning":str,"afternoon":str,'
            '"evening":str,"meals":{"breakfast":str,"lunch":str,"dinner":str},"estimated_daily_cost":num}],'
            '"weekly_plan":[],'
        )
        itinerary_days = max(1, nights)
        counts_line = (
            f"Counts: EXACTLY {itinerary_days} itinerary day{'s' if itinerary_days != 1 else ''}, {hotels_count} hotels, {activities_count_short} activities, {food_count} food_spots, "
            "5 must_try_foods, 5 recommended_places. "
        )
        weekly_instructions = ""

    multi_city_instruction = (
        f'MULTI-CITY TRIP: Distribute hotels, activities, and food_spots evenly across all {num_cities} cities: {", ".join(destinations)}. '
        f'Each city must have roughly {hotels_count // num_cities} hotels, {activities_count_short // num_cities} activities, and {food_count // num_cities} food_spots. '
        'Set the "city" field on every hotel, activity, and food_spot to exactly the city name it belongs to.\n'
    ) if is_multi_city else ""

    day_trip_instruction = (
        "DAY TRIP (0 nights): The traveler is NOT staying overnight — this is a same-day visit. "
        "Set hotels_total=0, hotels_range={\"min\":0,\"max\":0}, and output hotels=[]. "
        "Itinerary must have EXACTLY 1 day packed with morning, afternoon, and evening activities. "
        "Focus budget on activities, food, and local transport only.\n"
    ) if nights == 0 else ""

    parts = [
        "You are an expert travel planner. Output STRICT JSON only - no markdown fences, no extra text.\n",
        f'Schema: {{"overview":str,"destination_highlights":str,',
        f'"hotels":[{hotels_schema}],',
        f'"activities":[{activities_schema}],',
        f'"food_spots":[{food_spots_schema}],',
        schedule_schema,
        '"budget_breakdown":{"hotels_total":num,"hotels_range":{"min":num,"max":num},',
        '"activities_total":num,"activities_range":{"min":num,"max":num},',
        '"food_total":num,"food_range":{"min":num,"max":num},',
        '"transport_total":num,',
        '"transport_range":{"min":num,"max":num},',
        '"transport_breakdown":{"international":{"min":num,"max":num,"note":str},"local":num},',
        '"shopping_misc_total":num,"shopping_misc_range":{"min":num,"max":num},',
        '"grand_total":num,"within_budget":bool,"savings_tip":str},',
        '"transportation_options":[{"type":str,"cabin":str,"durationEstimate":str,"why":str,"priceEstimate":{"min":num,"max":num,"currency":str,"confidence":str,"source":"llm_fallback"},"notes":[str]}],',
        '"local_tips":[str],"recommended_places":[{"name":str,"category":str,"why":str,"neighborhood":str}],',
        '"must_try_foods":[{"type":str,"dish":str}],"weather_note":str,"currency_note":str,"local_currencies":[str]}\n',
        counts_line,
        multi_city_instruction,
        day_trip_instruction,
        "Real place names. All prices in user's currency. Be concise.\n",
        f"ACCOMMODATION TYPE: User prefers '{accommodation_type}'. Follow the rules and rate table below exactly.\n",
        "- 'hotel': Traditional hotels, boutique hotels, resorts only. type = 'Hotel', 'Boutique Hotel', 'Resort', etc.\n",
        "- 'airbnb': Vacation rentals, serviced apartments, guesthouses — NOT hotels. type = 'Vacation Rental', 'Airbnb', 'Serviced Apartment', 'Guesthouse'. "
        "booking_url must point to airbnb.com search for the destination.\n",
        "- 'hostel': Hostels and budget stays only. type = 'Hostel', 'Budget Hostel', 'Party Hostel'. "
        "Mix private rooms and dorm beds; use appropriate rate per bed/room type.\n",
        "- 'mixed': At least one hotel, one Airbnb/rental, and one hostel. Apply the matching rate row for each.\n",
        "NIGHTLY RATE REFERENCE TABLE (all in user's currency, per unit, taxes included):\n",
        "Classify the destination into one of three tiers before picking rates:\n",
        "  BUDGET tier — SE Asia (Thailand/Vietnam/Indonesia/Philippines/Cambodia), South Asia (India/Nepal/Sri Lanka), "
        "Eastern Europe (Poland/Hungary/Romania/Bulgaria), Central America, most of Africa, rural/small-city destinations.\n",
        "  MID tier — Southern/Western Europe (Spain/Italy/France/Germany/Portugal), East Asia (Japan/South Korea/Taiwan/HK), "
        "major cities in Latin America (Mexico City/Buenos Aires/São Paulo), Middle East (Dubai/Jordan), Australia/NZ outside city centres.\n",
        "  PREMIUM tier — North America cities (NYC/Toronto/Vancouver/LA/SF/Chicago/Miami), London/Paris/Zurich/Amsterdam/Oslo/Copenhagen/Stockholm/Singapore/Sydney CBD/Tokyo central.\n",
        "  | Accommodation  | BUDGET tier      | MID tier          | PREMIUM tier        |\n",
        "  | Hotel (3★)     | 40–80/night      | 100–180/night     | 180–320/night       |\n",
        "  | Hotel (4–5★)   | 80–160/night     | 180–350/night     | 320–600+/night      |\n",
        "  | Airbnb entire  | 35–75/night      | 90–170/night      | 160–350/night       |\n",
        "  | Airbnb room    | 18–40/night      | 45–90/night       | 80–160/night        |\n",
        "  | Hostel private | 15–30/night      | 30–65/night       | 55–100/night        |\n",
        "  | Hostel dorm    | 6–15/night       | 15–35/night       | 30–60/night         |\n",
        "The priority-based quality rules below determine where within each cell to pick.\n",
        "food_spots.avg_price: '~USD 18-30/person'. popular_dish: one dish. why_popular: 1-2 sentences. review_summary: one line.\n",
        "weather_note: 2 sentences, temp C/F, what to pack.\n",
        "local_currencies: ISO 4217 code of the currency used in each destination, no duplicates, e.g. [\"JPY\"].\n",
        weekly_instructions,
        "CORE RULE: Plan at REALISTIC prices first. NEVER fabricate low prices to fit the budget — "
        "set within_budget=false if realistic grand_total exceeds the user's budget.\n",
        f"PRIORITY-BASED QUALITY — the user ranked their investment priorities as: {priority_allocation}.\n",
        "Each category has a priority level (HIGH/MEDIUM/LOW) that controls BOTH the quality chosen AND the price point within the tier range:\n",
        "  HIGH priority  → pick from the UPPER third of the tier range; upgrade quality (nicer room, finer restaurants, more activities).\n",
        "  MEDIUM priority → pick from the MIDDLE of the tier range.\n",
        "  LOW priority   → pick from the LOWER-MIDDLE of the tier range, but never below the absolute floor.\n",
        f"ACCOMMODATION PRICING (accommodation priority = {accom_quality}, rank #{accom_rank}):\n",
        f"STEP A — classify the destination tier (Budget/Mid/Premium) using the rate table above.\n",
        f"STEP B — pick price_per_night based on priority:\n",
        f"  HIGH  priority: upper third of tier cell (e.g. Hotel Mid → 250–350/night, Airbnb Mid → 140–170/night)\n",
        f"  MEDIUM priority: middle of tier cell    (e.g. Hotel Mid → 150–220/night, Airbnb Mid → 110–140/night)\n",
        f"  LOW   priority: lower-middle of tier cell but ≥ floor (e.g. Hotel Mid → 110–150/night)\n",
        f"STEP C — hotels_total = price_per_night × {nights} nights × rooms (1 room for solo/couple, 2 for group ≥3).\n",
        f"STEP D — this value is authoritative. Never reduce it below Step C to hit a budget percentage.\n",
        f"ABSOLUTE MINIMUM price_per_night (floor, regardless of priority):\n",
        f"  Hotel: Budget 50 | Mid 110 | Premium 200\n",
        f"  Airbnb entire home: Budget 40 | Mid 95 | Premium 170\n",
        f"  Airbnb private room: Budget 20 | Mid 50 | Premium 90\n",
        f"  Hostel private room: Budget 18 | Mid 35 | Premium 60\n",
        f"  Hostel dorm bed: Budget 8 | Mid 18 | Premium 35\n",
        f"stars field: set for hotels (3 or 4 or 5). Set to 0 for Airbnb and hostels.\n",
        f"FOOD BUDGET RULES (food priority = {food_quality}, rank #{food_rank}):\n",
        f"- Base food rate scales with priority:\n",
        f"  HIGH  priority: ~{billing_days * group_size * 85} {currency} target "
        f"(≈85/person/day — nicer restaurants, multi-course meals, wine, desserts).\n",
        f"  MEDIUM priority: ~{billing_days * group_size * 60} {currency} target "
        f"(≈60/person/day — mix of sit-down and casual).\n",
        f"  LOW   priority: minimum {billing_days * group_size * 45} {currency} "
        f"(≈45/person/day floor — mostly casual and street food).\n",
        f"- Use the target matching food priority ({food_quality}) as food_total. "
        f"Never go below the LOW floor of {billing_days * group_size * 45} {currency}.\n",
        f"ACTIVITIES BUDGET (activity priority = {activity_quality}, rank #{activity_rank}):\n",
        f"- {activity_quality} priority: "
        + ("plan premium experiences, guided tours, entrance fees to top attractions — allocate generously.\n" if activity_quality == "HIGH"
           else "mix of paid and free activities — moderate allocation.\n" if activity_quality == "MEDIUM"
           else "mostly free/low-cost activities; only 1-2 paid experiences.\n"),
        f"- activities_total target: {round(pcts.get('activities_total', 0.15) * effective_total)} {currency} "
        f"({round(pcts.get('activities_total', 0.15) * 100)}% of effective budget).\n",
        f"SHOPPING & MISC (shopping priority = {shopping_quality}, rank #{shopping_rank}):\n",
        f"- shopping_misc covers: Uber/taxi, metro/bus, coffee, snacks, tips, souvenirs, SIM cards, pharmacy, laundry.\n",
        f"- {shopping_quality} priority target: "
        + (f"{billing_days * group_size * 50}–{billing_days * group_size * 80} {currency} (generous shopping + souvenirs).\n" if shopping_quality == "HIGH"
           else f"{billing_days * group_size * 30}–{billing_days * group_size * 50} {currency} (moderate incidentals).\n" if shopping_quality == "MEDIUM"
           else f"{billing_days * group_size * 20}–{billing_days * group_size * 35} {currency} (essentials only).\n"),
        f"- shopping_misc_total must be at least {billing_days * group_size * 20} {currency}. Never set to 0.\n",
        f"REMAINING BUDGET RULE: after setting all category values from the rules above, "
        f"if the sum is below the effective budget ({effective_total} {currency}), "
        f"allocate the surplus to the highest-ranked category (rank #{accom_rank if accom_rank < food_rank else food_rank} "
        f"= {'accommodation' if accom_rank <= food_rank else 'food'}) by upgrading quality further.\n",
        "If grand_total exceeds effective budget, set within_budget=false. Do NOT compress floors to force within_budget=true.\n",
        f"TRANSPORT BUDGET RULES — use explicit arithmetic, never invent totals:\n",
        f"SELECTED TRANSPORT MODES: {', '.join(transport_modes)}\n",
        "COMBINATION SEMANTICS:\n",
        f"  - If 'flight' is in the list: flight covers the intercity leg to {destination}.\n",
        f"  - If 'car_rental' is ALSO in the list alongside 'flight': it means a rental car at {destination} for local use (NOT driving there). Price it as a local rental.\n",
        f"  - If 'bus_train' is ALSO in the list alongside 'flight': it means local rail/bus passes at {destination}, not an intercity train.\n",
        "  - If 'own_car' is the only mode: the user drives their own car the entire route.\n",
        "  - If 'car_rental' is the only mode: the user drives a rented car the entire intercity route.\n",
        "  - If 'bus_train' is the only mode: the user takes trains/buses for the entire journey.\n",
        f"STEP 1 — intercity transport cost (primary mode = {transport_mode}):\n",
        *(
            [
                f"  FLIGHT: per-person round-trip economy based on ACTUAL origin '{origin}' and destination '{destination}'.\n",
                "  Route reference table (per-person round-trip economy, taxes included, booked 4-8 weeks out):\n",
                "    Intra-East-Asia <=3h (Seoul/Tokyo/Osaka/Taipei/HK to each other): USD 220-440.\n",
                "    Intra-SE-Asia <=4h (Bangkok/Singapore/KL/Manila/Bali to each other): USD 180-400.\n",
                "    Asia cross-regional 4-8h (Korea/Japan to SE Asia, Japan to India): USD 440-880.\n",
                "    Asia to Oceania 8-10h (Tokyo/Seoul to Sydney/Auckland): USD 730-1315.\n",
                "    North America to East Asia 10-14h (Vancouver/Toronto to Tokyo/Seoul/Beijing): USD 1020-1825.\n",
                "    North America to Europe 7-10h (Toronto/NYC to London/Paris/Frankfurt): USD 660-1385.\n",
                "    North America to SE Asia/South Asia 14h+ (Toronto to Bangkok/Singapore/Mumbai): USD 1170-2335.\n",
                "    Intra-Europe (budget carriers): USD 110-365.\n",
                "    Europe to Middle East/Africa 4-8h: USD 440-1020.\n",
                "  IMPORTANT: Use realistic midpoint fares, not flash-sale lows.\n",
                "  Set: flight_low_pp = lower quarter of range, flight_high_pp = upper quarter.\n",
                f"  international.min = flight_low_pp x {group_size}  (group total)\n",
                f"  international.max = flight_high_pp x {group_size} (group total)\n",
            ] if transport_mode == "flight" else
            [
                f"  OWN_CAR: international.min/max = round-trip fuel for all {group_size} travelers. Fuel ~0.14-0.18/km.\n",
                f"  international.note = 'Estimated X km round-trip; fuel and tolls only.'\n",
            ] if transport_mode == "own_car" else
            [
                f"  CAR_RENTAL (intercity): international.min = economy ~45-65/day x {billing_days} day{'s' if billing_days != 1 else ''} + low fuel (group total).\n",
                f"  international.max = mid-size ~80-120/day x {billing_days} day{'s' if billing_days != 1 else ''} + high fuel (group total).\n",
            ] if transport_mode == "car_rental" else
            [
                f"  BUS_TRAIN: international.min/max = total round-trip ticket cost for all travelers.\n",
            ]
        ),
        "STEP 2 — local transport at destination:\n",
        *(
            [
                f"  'car_rental' selected as local mode: rental car at {destination} (NOT driving there).\n",
                f"  Local rental: economy ~45-65/day x {billing_days} day{'s' if billing_days != 1 else ''} for the group. Add airport pick-up (~0-30 extra).\n",
                "  Set local = rental_car_group_total (replaces standard 10-20/person/day estimate).\n",
            ] if "car_rental" in transport_modes and transport_mode != "car_rental" else
            [
                f"  'bus_train' selected as local mode: local rail/bus passes at {destination}.\n",
                f"  Local passes: ~15-35/person/day x {billing_days} day{'s' if billing_days != 1 else ''}. Set local = local_pp x {group_size}.\n",
            ] if "bus_train" in transport_modes and transport_mode != "bus_train" else
            [
                f"  Standard local transport: ~10-20/person/day x {billing_days} day{'s' if billing_days != 1 else ''}. Add airport transfer if needed (~15-40 each way).\n",
                f"  Set: local_pp = total local per person. local = local_pp x {group_size}.\n",
            ]
        ),
        "STEP 3 — arithmetic:\n",
        f"  transport_pp_low  = (international.min / {group_size}) + (local / {group_size})\n",
        f"  transport_pp_high = (international.max / {group_size}) + (local / {group_size})\n",
        "STEP 4 — scale to group:\n",
        f"  transport_range.min = international.min + local\n",
        f"  transport_range.max = international.max + local\n",
        f"  transport_total = round((transport_range.min + transport_range.max) / 2)\n",
        f"  transportation_options[0].priceEstimate.min = international.min\n",
        f"  transportation_options[0].priceEstimate.max = international.max\n",
        "CONSISTENCY CHECK before outputting:\n",
        "  check: transport_range.min = international.min + local\n",
        "  check: transport_total = midpoint of range\n",
        f"  check: priceEstimate.min = international.min (group total; frontend divides by group_size={group_size})\n",
        "  check: grand_total = hotels + activities + food + transport_total + shopping\n",
        f"CABIN (flights only - applies when 'flight' is in transport modes): {cabin_rule} Provide 2-3 options from recommended down to economy. ",
        "priceEstimate.source='llm_fallback'. confidence=low|medium|high. ",
        "notes must say that the price is a round-trip estimate and that prices vary by airline and booking date (in the plan's language).\n",
        f"savings_tip: Write ONE specific, practical money-saving tip as if you are a long-time local resident of {destination} - ",
        "not a generic travel tip. Reference a real neighbourhood, market, transit line, local habit, or insider trick that only ",
        "someone who has lived there for years would know. Make it feel personal and place-specific. One sentence, vivid and actionable.",
    ]
    parts.append(_money_text_rule())
    parts.append(_language_rule(preferences.get("language"), destinations or [destination]))
    instructions = "".join(parts)

    home_currency = preferences.get("home_currency") or currency
    user_input = (
        f"DESTINATION: {destination}\n"
        f"TRAVEL DATES: {start_date} to {end_date} ({nights} night{'s' if nights != 1 else ''}{' — single-day trip, no overnight stays' if nights == 0 else ''})\n"
        f"BUDGET (as entered): {budget} {currency} {'per person' if budget_type == 'per_person' else 'total for the group'}\n"
        f"EFFECTIVE TOTAL BUDGET: {effective_total:.2f} {currency} (for all {group_size} travelers)\n"
        f"PER-PERSON BUDGET: {per_person:.2f} {currency}\n"
        f"BUDGET PRIORITIES (most important first): {', '.join(budget_priorities)}\n"
        f"ACTIVITY PREFERENCES: {', '.join(activity_preferences)}\n"
        f"TRIP TYPE: {trip_type}\n"
        f"GROUP SIZE: {group_size} person(s)\n"
        f"TRANSPORT MODES: {', '.join(transport_modes)} (from {origin} to {destination})\n"
        f"ADDITIONAL NOTES: {additional_notes or 'None'}\n"
        f"TRAVELER'S HOME CURRENCY: {home_currency} (output every amount in {currency} anyway; "
        f"amounts are converted to {home_currency} afterwards. currency_note should compare "
        f"{home_currency} with the destination's local currency.)\n\n"
        "Generate a complete trip plan as JSON. Use EFFECTIVE TOTAL BUDGET for hotels/activities/food/shopping allocations. "
        "transport_total MUST be derived from the transport pricing rules (midpoint of international range + local), not from the budget percentage.\n"
        "For each non-transport category, set _total to the realistic midpoint and _range.min/max as follows:\n"
        "  hotels_range: min = budget option within tier (lower quarter), max = nicer option within tier (upper quarter).\n"
        "  activities_range: min = fewer/free activities, max = more paid experiences.\n"
        "  food_range: min = mostly street food / casual, max = mix of upscale restaurants.\n"
        "  shopping_misc_range: min = minimal shopping, max = active shopping. Range ~±20-30% of total.\n"
        "grand_total = hotels_total + activities_total + food_total + transport_total + shopping_misc_total."
    )

    return instructions, user_input



# ─── Language & money-in-text helpers ────────────────────────────────────────
# 1,200 or 1200 or 12.50 — a comma only counts as a thousands separator.
_NUM = r"(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)"
_MONEY_TOKEN = re.compile(r"\[\[\s*USD\s*" + _NUM + r"\s*\]\]")
# The model sometimes reuses the token style for temperatures: [[C 10]], [[°F 50]].
# A trailing Korean "도" (degrees) is absorbed so "[[C 15]]도" reads "15°C".
_TEMP_TOKEN = re.compile(r"\[\[\s*°?\s*([CF])\s*(-?(?:" + _NUM[1:-1] + r"))\s*\]\](?:도(?![가-힣]))?")
# Any other leftover token, e.g. [[JPY 1500]] or [[10]]: drop the brackets.
_OTHER_TOKEN = re.compile(r"\[\[\s*([^\[\]]*?)\s*\]\]")
# A bare "$12" / "$1,200" / "USD 12" the model wrote despite instructions.
# Lookbehind skips prefixed dollars like "HK$" or "S$", which aren't USD.
_BARE_USD = re.compile(r"(?<![A-Za-z])(?:US)?\$\s?" + _NUM + r"|\bUSD\s?" + _NUM)


def _money_text_rule() -> str:
    return (
        "\nMONEY INSIDE TEXT: Whenever any text field mentions an amount of money (savings_tip, notes, "
        "why, review_summary, itinerary text, etc.), write it as a token like [[USD 25]] — never with "
        "$ or any other symbol or currency. food_spots.avg_price must use the same token, "
        "e.g. \"[[USD 15]]\" or \"[[USD 10]]–[[USD 20]]\". The tokens are converted for the traveler. "
        "Use tokens ONLY for money: write temperatures plainly, e.g. \"10°C (50°F)\".\n"
    )


def _language_rule(language: Optional[str], cities: List[str]) -> str:
    if language != "ko":
        return ""
    keep = ", ".join(c for c in cities if c)
    return (
        "\nLANGUAGE: Write every human-readable string value in natural Korean (한국어): overview, "
        "highlights, names' descriptions, why, tips, itinerary text, meals, themes, notes, categories, "
        "types, cabins, tags, cuisines, durations, weather and currency notes. For place, hotel, "
        "restaurant and dish names use the common Korean name, adding the original name in "
        "parentheses when helpful, e.g. \"센소지 (Senso-ji)\". Keep these EXACTLY as given in English: "
        f"JSON keys, numbers, URLs, priceEstimate.currency/confidence/source, and every \"city\" "
        f"field (must be one of: {keep}).\n"
    )


# Same rounding and Korean units as the frontend (frontend/src/i18n/money.js).
_ROUND_UNIT = {
    "KRW": 10000, "JPY": 1000, "VND": 100000, "IDR": 100000,
    "CNY": 100, "HKD": 100, "TWD": 100, "THB": 100, "PHP": 100, "INR": 100, "MXN": 100,
}
_KO_UNITS = {
    "KRW": "원", "JPY": "엔", "USD": "달러", "EUR": "유로", "CNY": "위안", "GBP": "파운드",
    "CAD": " 캐나다 달러", "AUD": " 호주 달러", "HKD": " 홍콩 달러", "TWD": " 대만 달러",
    "SGD": " 싱가포르 달러", "THB": "바트", "VND": "동",
}


def _round_nice(value: float, currency: str) -> int:
    """Round to a unit worth about 10,000 won, keeping two significant digits."""
    unit = _ROUND_UNIT.get(currency, 10)
    while unit > 1 and abs(value) < unit * 10:
        unit //= 10
    return int(round(value / unit) * unit)


def _localize_money_text(obj: Any, rate: float, currency: str, language: str = "en") -> Any:
    """Convert USD amounts written inside strings into the traveler's currency."""

    def fmt(raw: str) -> str:
        try:
            amount = float(raw.replace(",", "")) * rate
        except ValueError:
            return raw
        n = _round_nice(amount, currency)
        if language == "ko" and currency in _KO_UNITS:
            return f"{n:,}{_KO_UNITS[currency]}"
        return f"{currency} {n:,}"

    def fix(text: str) -> str:
        text = _MONEY_TOKEN.sub(lambda m: fmt(m.group(1)), text)
        text = _BARE_USD.sub(lambda m: fmt(m.group(1) or m.group(2)), text)
        if "[[" in text:
            text = _TEMP_TOKEN.sub(lambda m: f"{m.group(2)}°{m.group(1)}", text)
            text = _OTHER_TOKEN.sub(lambda m: m.group(1), text)
        return text

    if isinstance(obj, str):
        return fix(obj)
    if isinstance(obj, list):
        return [_localize_money_text(v, rate, currency, language) for v in obj]
    if isinstance(obj, dict):
        return {k: (v if k.startswith("_") or k in ("booking_url", "currency", "source") else _localize_money_text(v, rate, currency, language))
                for k, v in obj.items()}
    return obj


def iter_trip_plan_events(preferences: Dict[str, Any]):
    """Streaming generator. Yields {"type":"delta","text":str} chunks, then {"type":"done","result":dict}."""
    currency = preferences.get("currency", "USD")
    rate = _get_usd_rate(currency)  # units of user's currency per 1 USD

    # Normalise to USD so the LLM always works with familiar price magnitudes,
    # then convert all price fields back to the user's currency after generation.
    usd_prefs = dict(preferences)
    if rate != 1.0:
        usd_prefs["budget"] = preferences.get("budget", 0) / rate
        usd_prefs["currency"] = "USD"
    usd_prefs["home_currency"] = currency

    instructions, user_input = _build_trip_plan_prompt(usd_prefs)
    client = _get_client()

    _MODELS_NO_TEMP = ("o1", "o3", "o4", "gpt-5")
    supports_temp = not any(OPENAI_MODEL.startswith(m) for m in _MODELS_NO_TEMP)
    kwargs: Dict[str, Any] = dict(
        model=OPENAI_MODEL,
        instructions=instructions,
        input=user_input,
        max_output_tokens=16000,
        # Not JSON mode: it sends this model into minutes of blank lines and cut-off
        # plans. Stray commas are repaired in _parse_trip_plan_payload instead.
    )
    if supports_temp:
        kwargs["temperature"] = 0.5

    for _ in range(2):  # one retry if the plan comes back unreadable or incomplete
        buffer = ""
        with client.responses.stream(**kwargs) as stream:
            for event in stream:
                if getattr(event, "type", None) == "response.output_text.delta":
                    delta = getattr(event, "delta", "") or ""
                    if delta:
                        buffer += delta
                        yield {"type": "delta", "text": delta}
        result = _parse_trip_plan_payload(buffer)
        if _is_usable_plan(result):
            break
    else:
        # An error the traveler can act on, rather than a plan with empty tabs.
        raise RuntimeError(
            "일정을 제대로 만들지 못했어요. 다시 시도해 주세요." if preferences.get("language") == "ko"
            else "The plan didn't come out right. Please try again."
        )

    # Convert all USD price fields back to the user's chosen currency
    if rate != 1.0:
        result = _convert_prices(result, rate)
        for opt in result.get("transportation_options") or []:
            pe = opt.get("priceEstimate") or {}
            pe["currency"] = currency

    # Amounts the model wrote inside text ([[USD n]] tokens, or stray "$n")
    # aren't covered by _convert_prices; convert and format them too.
    result = _localize_money_text(result, rate, currency, preferences.get("language") or "en")

    result["_currency"] = currency
    result["_exchange_rate"] = rate
    result.update(_currency_rates(currency, result.get("local_currencies") or []))
    yield {"type": "done", "result": result}


def generate_trip_plan(preferences: Dict[str, Any]) -> Dict[str, Any]:
    for event in iter_trip_plan_events(preferences):
        if event["type"] == "done":
            return event["result"]
    return _default_trip_plan("")


def generate_city_recommendations(country: str, limit: int = 5, language: str = "en") -> Dict[str, Any]:
    """Generate top city recommendations for a selected country."""
    limit = max(1, min(int(limit or 5), 10))

    instructions = (
        "You are an expert travel recommender. "
        "Recommend top cities for tourism in the given country. "
        "Output STRICT JSON only with this schema: "
        "{\"country\": string, \"cities\": [{"
        "\"name\": string, \"lat\": number, \"lon\": number, "
        "\"style_fit\": string, \"description\": string, "
        "\"attractions\": [string], \"vibe\": string, \"best_for\": string"
        "}]}. "
        "Return exactly the number of cities requested with unique city names. "
        "Use real cities and realistic latitude/longitude values. "
        "style_fit: 1 sentence on traveler fit. "
        "description: 1 sentence overview. "
        "attractions: exactly 3 iconic must-see places or experiences (short phrases). "
        "vibe: 1 sentence capturing the city's atmosphere and feel. "
        "best_for: 1 sentence on who should visit (e.g. history lovers, foodies, families, adventure seekers)."
    )
    if language == "ko":
        instructions += (
            " Write style_fit, description, attractions, vibe and best_for in natural Korean (한국어). "
            "Write \"name\" as the city's standard Korean name (e.g. 교토, 바르셀로나)."
        )
    user_input = (
        f"COUNTRY: {country}\n"
        f"CITY_COUNT: {limit}\n"
        "Generate recommendations now."
    )

    raw = _responses_text(instructions=instructions, user_input=user_input, max_output_tokens=1800)

    if raw.startswith("```"):
        raw = raw.split("```")[1]
        if raw.startswith("json"):
            raw = raw[4:]
        raw = raw.strip()

    try:
        data = json.loads(raw)
        cities = data.get("cities") if isinstance(data, dict) else []
        cleaned = []
        for item in (cities or []):
            name = str(item.get("name", "")).strip()
            if not name:
                continue
            attractions = item.get("attractions", [])
            if not isinstance(attractions, list):
                attractions = []
            cleaned.append({
                "name": name,
                "lat": float(item.get("lat", 0)),
                "lon": float(item.get("lon", 0)),
                "style_fit": str(item.get("style_fit", "Great for many traveler styles.")).strip(),
                "description": str(item.get("description", "A popular city with memorable travel experiences.")).strip(),
                "attractions": [str(a).strip() for a in attractions[:3]],
                "vibe": str(item.get("vibe", "")).strip(),
                "best_for": str(item.get("best_for", "")).strip(),
            })
            if len(cleaned) >= limit:
                break

        return {"country": country, "cities": cleaned}
    except Exception:
        return {"country": country, "cities": []}


# ─── Translation (language toggle on an existing plan) ───────────────────────
_LANG_NAMES = {"en": "English", "ko": "Korean (한국어)"}
_TRANSLATE_CHUNK = 40


def _translate_chunk(strings: List[str], language: str) -> List[str]:
    target = _LANG_NAMES.get(language, "English")
    example = (
        '"하카타 (Hakata)" → "Hakata"; "서울특별시, 대한민국" → "Seoul, South Korea"'
        if language == "en"
        else '"Hakata" → "하카타 (Hakata)"; "Seoul, South Korea" → "서울특별시, 대한민국"'
    )
    instructions = (
        f"You translate travel-plan text into natural {target}. Input is a JSON array of strings. "
        'Return STRICT JSON only: {"t": [...]} with exactly one translation per input string, same order, same count. '
        "Translate every string fully; use the common local name for places, hotels, restaurants and dishes "
        f"(e.g. {example}). Keep numbers, prices, currency codes, units like °C/°F, URLs and emoji exactly as they are. "
        "If a string is already in the target language, return it unchanged."
    )
    raw = _responses_text(
        instructions=instructions,
        user_input=json.dumps(strings, ensure_ascii=False),
        max_output_tokens=min(16000, 400 + sum(len(s) for s in strings) * 4),
    )
    cleaned = raw.strip()
    if cleaned.startswith("```"):
        cleaned = cleaned.split("```")[1]
        if cleaned.startswith("json"):
            cleaned = cleaned[4:]
    data = _extract_first_json_object(cleaned) or {}
    out = data.get("t")
    if not isinstance(out, list) or len(out) != len(strings):
        return strings  # keep the originals rather than misalign them
    return [o if isinstance(o, str) and o.strip() else s for o, s in zip(out, strings)]


def translate_strings(strings: List[str], language: str) -> List[str]:
    """Translate a list of UI/plan strings, in parallel chunks, preserving order."""
    from concurrent.futures import ThreadPoolExecutor

    unique = list(dict.fromkeys(s for s in strings if isinstance(s, str) and s.strip()))
    chunks = [unique[i:i + _TRANSLATE_CHUNK] for i in range(0, len(unique), _TRANSLATE_CHUNK)]
    mapping: Dict[str, str] = {}
    with ThreadPoolExecutor(max_workers=min(8, max(1, len(chunks)))) as pool:
        for chunk, result in zip(chunks, pool.map(lambda c: _translate_chunk(c, language), chunks)):
            mapping.update(zip(chunk, result))
    return [mapping.get(s, s) for s in strings]
