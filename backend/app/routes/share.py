from __future__ import annotations

import json
import uuid
from typing import Any, Dict

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import SharedPlan, Trip

router = APIRouter(tags=["share"])

# Generated plans are ~10–40 KB of JSON; anything far beyond that isn't a plan.
MAX_SHARE_BYTES = 512 * 1024


class ShareRequest(BaseModel):
    title: str = ""
    origin: str = ""
    destination: str = ""
    start_date: str = ""
    end_date: str = ""
    plan: Dict[str, Any]
    prefs: Dict[str, Any] = {}


@router.post("/share", status_code=201)
def share_without_account(req: ShareRequest, db: Session = Depends(get_db)):
    """Create a share link for a plan without requiring an account."""
    plan_json = json.dumps(req.plan)
    prefs_json = json.dumps(req.prefs)
    if len(plan_json) + len(prefs_json) > MAX_SHARE_BYTES:
        raise HTTPException(status_code=413, detail="Trip is too large to share.")
    if not req.plan:
        raise HTTPException(status_code=400, detail="Nothing to share.")

    shared = SharedPlan(
        share_token=uuid.uuid4().hex,
        title=(req.title.strip() or f"{req.origin} → {req.destination}")[:256],
        origin=req.origin[:128],
        destination=req.destination[:128],
        start_date=req.start_date[:16],
        end_date=req.end_date[:16],
        plan_json=plan_json,
        prefs_json=prefs_json,
    )
    db.add(shared)
    db.commit()
    return {"share_token": shared.share_token}


@router.get("/shared/{share_token}")
def get_shared_trip(share_token: str, db: Session = Depends(get_db)):
    trip = (
        db.query(Trip).filter(Trip.share_token == share_token).first()
        or db.query(SharedPlan).filter(SharedPlan.share_token == share_token).first()
    )
    if not trip:
        raise HTTPException(status_code=404, detail="Trip not found or link has expired.")
    return {
        "title": trip.title,
        "origin": trip.origin,
        "destination": trip.destination,
        "start_date": trip.start_date,
        "end_date": trip.end_date,
        "plan": trip.plan(),
        "prefs": trip.prefs(),
    }
