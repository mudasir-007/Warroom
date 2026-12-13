import json
import logging
from typing import Any

from fastapi.encoders import jsonable_encoder

from .config import get_settings

logger = logging.getLogger("warroom-agent.storage")

DEFAULT_RUNBOOKS: list[dict[str, str]] = [
    {
        "title": "Payments 5xx Spike After Release",
        "service": "payments",
        "body": (
            "Check recent deploys on services/payments and Prometheus http_requests_total 5xx ratio. "
            "If correlated with a new release tag, roll back to the previous stable container image "
            "and verify /health and /charge latency recover below 200ms."
        ),
    },
    {
        "title": "Inventory PostgreSQL Row Lock Contention",
        "service": "inventory",
        "body": (
            "Inspect pg_stat_activity and Jaeger spans for blocked SELECT ... FOR UPDATE queries on "
            "the inventory table. Identify and terminate blocking idle-in-transaction PIDs with "
            "human approval, then verify checkout p95 latency."
        ),
    },
    {
        "title": "Service Memory Leak / RSS Saturation",
        "service": "inventory",
        "body": (
            "Verify container RSS growth and warning logs for retained allocations. Perform a rolling "
            "restart of the affected container to reclaim memory while preserving capacity, then "
            "capture heap diagnostics."
        ),
    },
    {
        "title": "Gateway Downstream 502 / 503 Mitigation",
        "service": "gateway",
        "body": (
            "Inspect GET /health downstream status across orders, payments, and inventory. Enable "
            "circuit breaking or tighten rate limits if upstream saturation cascades."
        ),
    },
]

DEFAULT_PAST_INCIDENTS: list[dict[str, str]] = [
    {
        "title": "INC-2025-041: Payments v2.3.0 Timeout Regression",
        "service": "payments",
        "root_cause": "Faulty release introduced unhandled upstream processor errors and 1.5s latency",
        "summary": "Rolled back payments release to v2.2.9; 5xx rate returned to 0% within 2 minutes.",
    },
    {
        "title": "INC-2025-078: Inventory Lock Contention During Flash Sale",
        "service": "inventory",
        "root_cause": "Uncommitted FOR UPDATE transaction held row lock on SKU-LAPTOP",
        "summary": "Terminated blocking transaction after SRE sign-off; checkout p95 dropped from 4.5s to 80ms.",
    },
    {
        "title": "INC-2026-012: Inventory Unbounded Cache Allocation",
        "service": "inventory",
        "root_cause": "In-memory buffer growth caused RSS saturation and elevated GC pauses",
        "summary": "Executed rolling restart of inventory replica and deployed bounded buffer fix.",
    },
]


def _connect():
    import psycopg
    from psycopg.rows import dict_row

    settings = get_settings()
    return psycopg.connect(
        settings.database_url,
        row_factory=dict_row,
        connect_timeout=int(settings.tool_timeout_seconds),
    )


def init_storage_and_seed() -> bool:
    """Create durable incident table and seed default knowledge when PostgreSQL is reachable."""
    try:
        with _connect() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    CREATE TABLE IF NOT EXISTS warroom_incidents (
                        incident_id TEXT PRIMARY KEY,
                        status TEXT NOT NULL,
                        created_at TIMESTAMPTZ NOT NULL,
                        updated_at TIMESTAMPTZ NOT NULL,
                        last_node TEXT,
                        error TEXT,
                        remediation_decision JSONB,
                        execution_result JSONB,
                        state JSONB NOT NULL
                    )
                    """
                )
                cur.execute("ALTER TABLE warroom_incidents ADD COLUMN IF NOT EXISTS execution_result JSONB")

                cur.execute("SELECT to_regclass('public.runbooks') AS tbl")
                if cur.fetchone()["tbl"]:
                    cur.execute("SELECT COUNT(*) AS cnt FROM runbooks")
                    if cur.fetchone()["cnt"] == 0:
                        for rb in DEFAULT_RUNBOOKS:
                            cur.execute(
                                "INSERT INTO runbooks (title, service, body) VALUES (%s, %s, %s)",
                                (rb["title"], rb["service"], rb["body"]),
                            )

                cur.execute("SELECT to_regclass('public.past_incidents') AS tbl")
                if cur.fetchone()["tbl"]:
                    cur.execute("SELECT COUNT(*) AS cnt FROM past_incidents")
                    if cur.fetchone()["cnt"] == 0:
                        for inc in DEFAULT_PAST_INCIDENTS:
                            cur.execute(
                                """
                                INSERT INTO past_incidents (title, service, root_cause, summary)
                                VALUES (%s, %s, %s, %s)
                                """,
                                (inc["title"], inc["service"], inc["root_cause"], inc["summary"]),
                            )
            conn.commit()
        return True
    except Exception as exc:
        logger.warning("PostgreSQL storage initialization skipped (offline fallback): %s", exc)
        return False


def load_incidents_from_db(limit: int = 50) -> list[dict[str, Any]]:
    """Hydrate recent incidents from PostgreSQL."""
    try:
        with _connect() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT incident_id, status, created_at, updated_at, last_node,
                           error, remediation_decision, execution_result, state
                    FROM warroom_incidents
                    ORDER BY created_at DESC
                    LIMIT %s
                    """,
                    (limit,),
                )
                rows = cur.fetchall()
        records: list[dict[str, Any]] = []
        for row in rows:
            records.append(
                {
                    "incident_id": row["incident_id"],
                    "status": row["status"],
                    "created_at": row["created_at"].isoformat(),
                    "updated_at": row["updated_at"].isoformat(),
                    "last_node": row.get("last_node"),
                    "error": row.get("error"),
                    "remediation_decision": row.get("remediation_decision"),
                    "execution_result": row.get("execution_result"),
                    "state": row["state"],
                }
            )
        return records
    except Exception as exc:
        logger.warning("Could not load incidents from PostgreSQL: %s", exc)
        return []


def persist_incident_to_db(record: dict[str, Any]) -> None:
    """Upsert an incident record into PostgreSQL; fail open in offline/unit-test environments."""
    payload = jsonable_encoder(record)
    try:
        with _connect() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO warroom_incidents (
                        incident_id, status, created_at, updated_at, last_node,
                        error, remediation_decision, execution_result, state
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, %s::jsonb, %s::jsonb, %s::jsonb)
                    ON CONFLICT (incident_id) DO UPDATE SET
                        status = EXCLUDED.status,
                        updated_at = EXCLUDED.updated_at,
                        last_node = EXCLUDED.last_node,
                        error = EXCLUDED.error,
                        remediation_decision = EXCLUDED.remediation_decision,
                        execution_result = EXCLUDED.execution_result,
                        state = EXCLUDED.state
                    """,
                    (
                        payload["incident_id"],
                        payload["status"],
                        payload["created_at"],
                        payload["updated_at"],
                        payload.get("last_node"),
                        payload.get("error"),
                        json.dumps(payload.get("remediation_decision"))
                        if payload.get("remediation_decision") is not None
                        else None,
                        json.dumps(payload.get("execution_result"))
                        if payload.get("execution_result") is not None
                        else None,
                        json.dumps(payload["state"]),
                    ),
                )
            conn.commit()
    except Exception as exc:
        logger.debug("Skipping incident DB persistence (%s): %s", payload.get("incident_id"), exc)
