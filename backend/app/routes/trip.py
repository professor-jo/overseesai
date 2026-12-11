from __future__ import annotations

import asyncio
import json
import threading
from datetime import date
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from app.services import llm

router = APIRouter()


class TripPreferences(BaseModel):
    origin: str
    destination: str
    start_date: str
    end_date: str
    budget: float
    currency: str = "USD"
    budget_priorities: List[str] = Field(default_factory=list)
    activity_preferences: List[str] = Field(default_factory=list)
    trip_type: str = "solo"
    group_size: int = 1
    budget_type: str = "total"
    transport_modes: List[str] = Field(default_factory=lambda: ["flight"])
    transport_mode: str = "flight"
    accommodation_type: str = "hotel"
    additional_notes: Optional[str] = None
    # Multi-city trips. Without these declared, pydantic silently dropped them
    # and the multi-city prompt never ran.
    destinations: List[str] = Field(default_factory=list)
    auto_distribute_days: bool = True
    day_assignments: Optional[List[str]] = None
    # UI language: "en" or "ko". Text in the plan is written in this language.
    language: str = "en"

    def model_post_init(self, __context: object) -> None:
        # If caller sent only the legacy transport_mode string, promote it to list
        if self.transport_mode != "flight" and self.transport_modes == ["flight"]:
            self.transport_modes = [self.transport_mode]
        # Always keep legacy field in sync with primary mode
        if self.transport_modes:
            self.transport_mode = self.transport_modes[0]


class CityRecommendationsRequest(BaseModel):
    country: str
    limit: int = 5
    language: str = "en"



@router.post("/plan")
async def create_trip_plan(prefs: TripPreferences) -> Dict[str, Any]:
    if not prefs.origin.strip():
        raise HTTPException(status_code=400, detail="Origin is required.")
    if not prefs.destination.strip():
        raise HTTPException(status_code=400, detail="Destination is required.")
    if not prefs.start_date or not prefs.end_date:
        raise HTTPException(status_code=400, detail="Travel dates are required.")
    try:
        start = date.fromisoformat(prefs.start_date)
        end = date.fromisoformat(prefs.end_date)
    except ValueError:
        raise HTTPException(status_code=400, detail="Travel dates must use YYYY-MM-DD format.")
    if end < start:  # same-day trips (end == start) are allowed
        raise HTTPException(status_code=400, detail="End date must be on or after start date.")
    if prefs.budget <= 0:
        raise HTTPException(status_code=400, detail="Budget must be greater than 0.")

    try:
        plan = llm.generate_trip_plan(prefs.model_dump())
        return plan
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to generate trip plan: {str(e)}")



@router.post("/plan/stream")
async def stream_trip_plan(prefs: TripPreferences) -> StreamingResponse:
    if not prefs.origin.strip():
        raise HTTPException(status_code=400, detail="Origin is required.")
    if not prefs.destination.strip():
        raise HTTPException(status_code=400, detail="Destination is required.")
    if not prefs.start_date or not prefs.end_date:
        raise HTTPException(status_code=400, detail="Travel dates are required.")
    try:
        start = date.fromisoformat(prefs.start_date)
        end = date.fromisoformat(prefs.end_date)
    except ValueError:
        raise HTTPException(status_code=400, detail="Travel dates must use YYYY-MM-DD format.")
    if end < start:  # same-day trips (end == start) are allowed
        raise HTTPException(status_code=400, detail="End date must be on or after start date.")
    if prefs.budget <= 0:
        raise HTTPException(status_code=400, detail="Budget must be greater than 0.")

    loop = asyncio.get_event_loop()
    queue: asyncio.Queue = asyncio.Queue()

    def run():
        try:
            for event in llm.iter_trip_plan_events(prefs.model_dump()):
                asyncio.run_coroutine_threadsafe(queue.put(event), loop)
        except Exception as e:
            asyncio.run_coroutine_threadsafe(
                queue.put({"type": "error", "message": str(e)}), loop
            )
        asyncio.run_coroutine_threadsafe(queue.put(None), loop)

    threading.Thread(target=run, daemon=True).start()

    async def event_gen():
        while True:
            item = await queue.get()
            if item is None:
                break
            yield f"data: {json.dumps(item)}\n\n"

    return StreamingResponse(
        event_gen(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


class TranslateRequest(BaseModel):
    strings: List[str]
    language: str


@router.post("/translate")
async def translate(payload: TranslateRequest) -> Dict[str, Any]:
    """Translate plan text when the user switches language on an existing plan."""
    if payload.language not in ("en", "ko"):
        raise HTTPException(status_code=400, detail="language must be 'en' or 'ko'.")
    if len(payload.strings) > 1000 or sum(len(s) for s in payload.strings) > 120_000:
        raise HTTPException(status_code=413, detail="Too much text to translate at once.")
    try:
        import anyio
        out = await anyio.to_thread.run_sync(llm.translate_strings, payload.strings, payload.language)
        return {"strings": out}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Translation failed: {str(e)}")


@router.post("/recommend-cities")
async def recommend_cities(payload: CityRecommendationsRequest) -> Dict[str, Any]:
    if not payload.country.strip():
        raise HTTPException(status_code=400, detail="Country is required.")

    try:
        if not hasattr(llm, "generate_city_recommendations"):
            raise RuntimeError("City recommendation feature is unavailable. Please update backend/app/services/llm.py and restart the server.")
        return llm.generate_city_recommendations(payload.country.strip(), payload.limit, payload.language)
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to generate city recommendations: {str(e)}")