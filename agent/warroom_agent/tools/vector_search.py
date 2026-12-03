from typing import Any

from ..config import get_settings


def search_knowledge_base(
    table: str,
    service: str,
    query_text: str,
    *,
    limit: int = 3,
) -> list[dict[str, Any]]:
    """Search runbooks or past_incidents in PostgreSQL (with safe fallback when unavailable)."""
    if table not in {"runbooks", "past_incidents"}:
        raise ValueError(f"Unsupported knowledge table: {table!r}")

    settings = get_settings()
    capped_limit = max(1, min(limit, 10))
    search_like = f"%{query_text.strip()[:100]}%"

    try:
        import psycopg
        from psycopg.rows import dict_row

        with psycopg.connect(
            settings.database_url,
            row_factory=dict_row,
            connect_timeout=int(settings.tool_timeout_seconds),
        ) as conn:
            with conn.cursor() as cur:
                if table == "runbooks":
                    cur.execute(
                        """
                        SELECT id, title, service, body
                        FROM runbooks
                        WHERE (service = %s OR service IS NULL)
                          AND (title ILIKE %s OR body ILIKE %s)
                        ORDER BY (service = %s) DESC, id ASC
                        LIMIT %s
                        """,
                        (service, search_like, search_like, service, capped_limit),
                    )
                else:
                    cur.execute(
                        """
                        SELECT id, title, service, root_cause, summary
                        FROM past_incidents
                        WHERE (service = %s OR service IS NULL)
                          AND (title ILIKE %s OR summary ILIKE %s OR root_cause ILIKE %s)
                        ORDER BY (service = %s) DESC, id ASC
                        LIMIT %s
                        """,
                        (service, search_like, search_like, search_like, service, capped_limit),
                    )
                return list(cur.fetchall())
    except Exception:
        return []
