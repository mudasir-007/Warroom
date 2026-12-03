from typing import Any

import httpx

from ..config import get_settings
from .prometheus import sanitize_service_name


def fetch_recent_traces(service: str, *, limit: int = 10) -> list[dict[str, Any]]:
    """Query recent Jaeger traces for a service and summarize duration/error spans."""
    safe_service = sanitize_service_name(service)
    settings = get_settings()
    url = f"{settings.jaeger_url.rstrip('/')}/api/traces"

    try:
        response = httpx.get(
            url,
            params={"service": safe_service, "limit": str(max(1, min(limit, 25)))},
            timeout=settings.tool_timeout_seconds,
        )
        response.raise_for_status()
        traces = response.json().get("data", [])
    except Exception:
        return []

    summaries: list[dict[str, Any]] = []
    for trace in traces:
        spans = trace.get("spans", [])
        if not spans:
            continue
        max_duration_ms = max(s.get("duration", 0) / 1000.0 for s in spans)
        error_ops = [
            s.get("operationName", "unknown")
            for s in spans
            if any(
                tag.get("key") == "error" and tag.get("value") is True
                for tag in s.get("tags", [])
            )
        ]
        summaries.append(
            {
                "trace_id": trace.get("traceID"),
                "span_count": len(spans),
                "max_duration_ms": round(max_duration_ms, 2),
                "error_operations": error_ops[:10],
            }
        )
    return summaries
