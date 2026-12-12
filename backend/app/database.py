from __future__ import annotations

import os
from typing import Optional

from sqlalchemy import create_engine
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker, Session

DB_PATH = os.path.join(os.path.dirname(__file__), "..", "users.db")


def resolve_database_url(raw: Optional[str]) -> str:
    """DATABASE_URL (hosted Postgres) when set, otherwise the local SQLite file."""
    url = (raw or "").strip().strip("'\"")
    if not url:
        return f"sqlite:///{os.path.abspath(DB_PATH)}"
    # Providers hand out postgres:// or postgresql://; name the driver explicitly.
    for prefix in ("postgres://", "postgresql://"):
        if url.startswith(prefix):
            return "postgresql+psycopg2://" + url[len(prefix):]
    return url


DATABASE_URL = resolve_database_url(os.getenv("DATABASE_URL"))
IS_SQLITE = DATABASE_URL.startswith("sqlite")

if IS_SQLITE:
    engine = create_engine(DATABASE_URL, connect_args={"check_same_thread": False})
else:
    # Hosted databases close idle connections: test each one before using it.
    engine = create_engine(
        DATABASE_URL,
        pool_pre_ping=True,
        pool_recycle=300,
        connect_args={"connect_timeout": 15},
    )
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


def get_db():
    db: Session = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db():
    from app import models  # noqa: F401 – registers models with Base
    Base.metadata.create_all(bind=engine)
    if not IS_SQLITE:
        return  # create_all made every column; the upgrades below are for old users.db files
    from sqlalchemy import text
    with engine.connect() as conn:
        try:
            conn.execute(text("ALTER TABLE trips ADD COLUMN share_token VARCHAR(64)"))
            conn.commit()
        except Exception:
            pass  # Column already exists
    with engine.connect() as conn:
        try:
            conn.execute(text("ALTER TABLE users ADD COLUMN google_sub VARCHAR(64)"))
            conn.commit()
        except Exception:
            pass  # Column already exists
        conn.execute(text("CREATE UNIQUE INDEX IF NOT EXISTS ix_users_google_sub ON users (google_sub)"))
        conn.commit()
