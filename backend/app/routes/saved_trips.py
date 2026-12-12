from __future__ import annotations

import json
import uuid
from typing import Optional, Any, Dict, List

from fastapi import APIRouter, Depends, Header, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Trip, TripListShare
from app.routes.auth import get_current_user

router = APIRouter(prefix="/trips", tags=["trips"])


def _auth(authorization: str = Header(None), db: Session = Depends(get_db)):
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Missing token.")
    token = authorization.split(" ", 1)[1]
    return get_current_user(token, db)


class SaveTripRequest(BaseModel):
    title: str
    origin: str
    destination: str
    start_date: str
    end_date: str
    plan: Dict[str, Any]
    prefs: Dict[str, Any] = {}


class TripSummary(BaseModel):
    id: int
    title: str
    origin: str
    destination: str
    start_date: str
    end_date: str
    created_at: str
    # From the saved preferences, for the trip card.
    group_size: int = 1
    budget: Optional[float] = None
    budget_type: str = "total"
    currency: str = ""


@router.post("", status_code=201)
def save_trip(req: SaveTripRequest, db: Session = Depends(get_db), user=Depends(_auth)):
    trip = Trip(
        user_id=user.id,
        title=req.title.strip() or f"{req.origin} → {req.destination}",
        origin=req.origin,
        destination=req.destination,
        start_date=req.start_date,
        end_date=req.end_date,
        plan_json=json.dumps(req.plan),
        prefs_json=json.dumps(req.prefs),
    )
    db.add(trip)
    db.commit()
    db.refresh(trip)
    return {"id": trip.id, "title": trip.title}


def trip_summaries(db: Session, user_id: int) -> List[TripSummary]:
    trips = (
        db.query(Trip)
        .filter(Trip.user_id == user_id)
        .order_by(Trip.created_at.desc())
        .all()
    )
    return [
        TripSummary(
            id=t.id,
            title=t.title,
            origin=t.origin or "",
            destination=t.destination or "",
            start_date=t.start_date or "",
            end_date=t.end_date or "",
            created_at=t.created_at.isoformat(),
            **_card_fields(t.prefs()),
        )
        for t in trips
    ]


@router.get("", response_model=List[TripSummary])
def list_trips(db: Session = Depends(get_db), user=Depends(_auth)):
    return trip_summaries(db, user.id)


# ── One link to all trips. Declared before /{trip_id} so "share-all" isn't read as an id. ──
@router.get("/share-all")
def get_share_all(db: Session = Depends(get_db), user=Depends(_auth)):
    row = db.query(TripListShare).filter(TripListShare.user_id == user.id).first()
    return {"share_token": row.share_token if row else None}


@router.post("/share-all")
def start_share_all(db: Session = Depends(get_db), user=Depends(_auth)):
    row = db.query(TripListShare).filter(TripListShare.user_id == user.id).first()
    if not row:
        row = TripListShare(user_id=user.id, share_token=uuid.uuid4().hex)
        db.add(row)
        try:
            db.commit()
        except IntegrityError:  # two taps at once: use the link that won
            db.rollback()
            row = db.query(TripListShare).filter(TripListShare.user_id == user.id).one()
    return {"share_token": row.share_token}


@router.delete("/share-all", status_code=204)
def stop_share_all(db: Session = Depends(get_db), user=Depends(_auth)):
    db.query(TripListShare).filter(TripListShare.user_id == user.id).delete()
    db.commit()


def _card_fields(prefs: dict) -> dict:
    def num(v):
        try:
            return float(v)
        except (TypeError, ValueError):
            return None

    group = num(prefs.get("group_size"))
    return {
        "group_size": int(group) if group and group > 0 else 1,
        "budget": num(prefs.get("budget")),
        "budget_type": str(prefs.get("budget_type") or "total"),
        "currency": str(prefs.get("currency") or ""),
    }


@router.get("/{trip_id}")
def get_trip(trip_id: int, db: Session = Depends(get_db), user=Depends(_auth)):
    trip = db.query(Trip).filter(Trip.id == trip_id, Trip.user_id == user.id).first()
    if not trip:
        raise HTTPException(status_code=404, detail="Trip not found.")
    return {
        "id": trip.id,
        "title": trip.title,
        "origin": trip.origin,
        "destination": trip.destination,
        "start_date": trip.start_date,
        "end_date": trip.end_date,
        "plan": trip.plan(),
        "prefs": trip.prefs(),
        "created_at": trip.created_at.isoformat(),
    }


@router.delete("/{trip_id}", status_code=204)
def delete_trip(trip_id: int, db: Session = Depends(get_db), user=Depends(_auth)):
    trip = db.query(Trip).filter(Trip.id == trip_id, Trip.user_id == user.id).first()
    if not trip:
        raise HTTPException(status_code=404, detail="Trip not found.")
    db.delete(trip)
    db.commit()


@router.post("/{trip_id}/share")
def share_trip(trip_id: int, db: Session = Depends(get_db), user=Depends(_auth)):
    trip = db.query(Trip).filter(Trip.id == trip_id, Trip.user_id == user.id).first()
    if not trip:
        raise HTTPException(status_code=404, detail="Trip not found.")
    if not trip.share_token:
        trip.share_token = uuid.uuid4().hex
        db.commit()
        db.refresh(trip)
    return {"share_token": trip.share_token}
