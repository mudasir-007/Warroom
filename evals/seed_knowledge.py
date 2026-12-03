import argparse
import os
from typing import Any

RUNBOOKS: list[dict[str, str]] = [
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

PAST_INCIDENTS: list[dict[str, str]] = [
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


def seed_database(database_url: str, *, dry_run: bool = False) -> dict[str, int]:
    """Idempotently seed runbooks and past_incidents into PostgreSQL."""
    if dry_run:
        return {"runbooks": len(RUNBOOKS), "past_incidents": len(PAST_INCIDENTS)}

    import psycopg

    inserted_runbooks = 0
    inserted_incidents = 0
    with psycopg.connect(database_url, connect_timeout=5) as conn:
        with conn.cursor() as cur:
            for rb in RUNBOOKS:
                cur.execute("SELECT 1 FROM runbooks WHERE title = %s", (rb["title"],))
                if not cur.fetchone():
                    cur.execute(
                        "INSERT INTO runbooks (title, service, body) VALUES (%s, %s, %s)",
                        (rb["title"], rb["service"], rb["body"]),
                    )
                    inserted_runbooks += 1

            for inc in PAST_INCIDENTS:
                cur.execute("SELECT 1 FROM past_incidents WHERE title = %s", (inc["title"],))
                if not cur.fetchone():
                    cur.execute(
                        """
                        INSERT INTO past_incidents (title, service, root_cause, summary)
                        VALUES (%s, %s, %s, %s)
                        """,
                        (inc["title"], inc["service"], inc["root_cause"], inc["summary"]),
                    )
                    inserted_incidents += 1
        conn.commit()

    return {"runbooks": inserted_runbooks, "past_incidents": inserted_incidents}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Seed War Room runbooks and past incidents.")
    parser.add_argument("--dry-run", action="store_true", help="Validate fixtures without DB writes")
    args = parser.parse_args(argv)

    db_url = os.getenv("DATABASE_URL", "postgresql://warroom:change_me@localhost:5432/warroom")
    counts: dict[str, Any] = seed_database(db_url, dry_run=args.dry_run)
    print(f"Seed complete (dry_run={args.dry_run}): {counts}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
