import time
from typing import Any

import httpx

from ..config import get_settings
from ..llm import redact_sensitive_text
from .prometheus import sanitize_service_name


def query_loki_logs(
    service: str,
    *,
    level: str = "ERROR|WARNING",
    lookback_minutes: int = 15,
    limit: int = 30,
) -> list[dict[str, Any]]:
    """Query bounded recent JSON logs for a service from Grafana Loki."""
    safe_service = sanitize_service_name(service)
    safe_level = level if level in {"ERROR", "WARNING", "INFO", "ERROR|WARNING"} else "ERROR"
    capped_limit = max(1, min(limit, 100))
    end_ns = int(time.time() * 1_000_000_000)
    start_ns = end_ns - (max(1, min(lookback_minutes, 120)) * 60 * 1_000_000_000)

    logql = f'{{service="{safe_service}"}} |~ "{safe_level}"'
    settings = get_settings()
    url = f"{settings.loki_url.rstrip('/')}/loki/api/v1/query_range"

    try:
        response = httpx.get(
            url,
            params={
                "query": logql,
                "start": str(start_ns),
                "end": str(end_ns),
                "limit": str(capped_limit),
                "direction": "backward",
            },
            timeout=settings.tool_timeout_seconds,
        )
        response.raise_for_status()
        streams = response.json().get("data", {}).get("result", [])
    except Exception:
        return []

    entries: list[dict[str, Any]] = []
    for stream in streams:
        labels = stream.get("stream", {})
        for ts, line in stream.get("values", []):
            entries.append(
                {
                    "timestamp_ns": ts,
                    "labels": labels,
                    "line": redact_sensitive_text(str(line))[:500],
                }
            )
            if len(entries) >= capped_limit:
                return entries
    return entries
