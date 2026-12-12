"""Choosing between the local SQLite file and a hosted database."""
from app.database import resolve_database_url


def test_defaults_to_local_sqlite():
    for raw in (None, "", "  "):
        assert resolve_database_url(raw).startswith("sqlite:///")


def test_postgres_urls_use_the_installed_driver():
    want = "postgresql+psycopg2://u:p@h/db?sslmode=require"
    assert resolve_database_url("postgres://u:p@h/db?sslmode=require") == want
    assert resolve_database_url("postgresql://u:p@h/db?sslmode=require") == want
    assert resolve_database_url(" 'postgresql://u:p@h/db?sslmode=require' ") == want
