import os
from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any


def normalize_database_url(url: str) -> str:
    """Normalize postgres:// URLs (e.g. Render/Neon) for psycopg compatibility."""
    if url.startswith("postgres://"):
        return "postgresql://" + url[len("postgres://") :]
    return url


def get_database_url() -> str:
    """Return DATABASE_URL from environment with a local development fallback."""
    raw = os.getenv(
        "DATABASE_URL",
        "postgresql://warroom:change_me@postgres:5432/warroom",
    )
    return normalize_database_url(raw)


@contextmanager
def get_connection(autocommit: bool = False) -> Iterator[Any]:
    """Yield a psycopg connection configured with dict rows."""
    import psycopg
    from psycopg.rows import dict_row

    conn = psycopg.connect(
        get_database_url(),
        row_factory=dict_row,
        connect_timeout=5,
        autocommit=autocommit,
    )
    try:
        yield conn
    finally:
        conn.close()


def check_db_health() -> bool:
    """Return True if PostgreSQL responds to a lightweight SELECT 1 probe."""
    with get_connection(autocommit=True) as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT 1")
            cur.fetchone()
    return True
