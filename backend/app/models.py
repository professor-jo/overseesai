from __future__ import annotations

import json
from datetime import datetime

from sqlalchemy import Column, Integer, String, DateTime, Text, ForeignKey, UniqueConstraint
from sqlalchemy.orm import relationship

from app.database import Base


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    username = Column(String(64), unique=True, index=True, nullable=False)
    email = Column(String(320), unique=True, index=True, nullable=False)
    # "" for accounts that only sign in with Google (the column predates Google sign-in).
    hashed_password = Column(String(256), nullable=False)
    google_sub = Column(String(64), unique=True, index=True, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    trips = relationship("Trip", back_populates="owner", cascade="all, delete-orphan")


class Trip(Base):
    __tablename__ = "trips"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    title = Column(Text, nullable=False)
    origin = Column(Text)
    destination = Column(Text)
    start_date = Column(String(64))
    end_date = Column(String(64))
    plan_json = Column(Text, nullable=False)
    prefs_json = Column(Text, nullable=True)
    share_token = Column(String(64), unique=True, index=True, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    owner = relationship("User", back_populates="trips")

    def plan(self) -> dict:
        return json.loads(self.plan_json)

    def prefs(self) -> dict:
        return json.loads(self.prefs_json) if self.prefs_json else {}


class TripListShare(Base):
    """A link to every trip on one account. Deleting the row turns the link off.

    Its own table, so databases that already exist need no column migration.
    """

    __tablename__ = "trip_list_shares"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), unique=True, nullable=False)
    share_token = Column(String(64), unique=True, index=True, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)


class SharedPlan(Base):
    """A trip shared by link without an account.

    Kept separate from Trip (whose user_id is required) so anonymous sharing
    needs no migration of the existing table.
    """

    __tablename__ = "shared_plans"

    id = Column(Integer, primary_key=True, index=True)
    share_token = Column(String(64), unique=True, index=True, nullable=False)
    title = Column(Text, nullable=False)
    origin = Column(Text)
    destination = Column(Text)
    start_date = Column(String(64))
    end_date = Column(String(64))
    plan_json = Column(Text, nullable=False)
    prefs_json = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    def plan(self) -> dict:
        return json.loads(self.plan_json)

    def prefs(self) -> dict:
        return json.loads(self.prefs_json) if self.prefs_json else {}
