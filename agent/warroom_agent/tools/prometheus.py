import re
from typing import Any

import httpx

from ..config import get_settings

_SAFE_LABEL_RE = re.compile(r"^[a-zA-Z0-9_-]{1,64}$")


def sanitize_service_name(service: str) -> str:
    """Validate service name to prevent PromQL label injection."""
    if not _SAFE_LABEL_RE.match(service):
        raise ValueError(f"Invalid service identifier: {service!r}")
    return service


def query_prometheus(promql: str) -> list[dict[str, Any]]:
    """Run an instant PromQL query against Prometheus with strict timeouts."""
    settings = get_settings()
    url = f"{settings.prometheus_url.rstrip('/')}/api/v1/query"
    try:
        response = httpx.get(
            url,
            params={"query": promql},
            timeout=settings.tool_timeout_seconds,
        )
        response.raise_for_status()
        payload = response.json()
        if payload.get("status") != "success":
            return []
        return payload.get("data", {}).get("result", [])[:25]
    except Exception:
        return []


def fetch_service_red_metrics(service: str) -> dict[str, Any]:
    """Fetch error rate, request rate, and p95 latency for a service."""
    safe_service = sanitize_service_name(service)
    queries = {
        "request_rate": f'sum(rate(http_requests_total{{service="{safe_service}"}}[2m]))',
        "error_rate_5xx": (
            f'sum(rate(http_requests_total{{service="{safe_service}",status=~"5.."}}[2m]))'
        ),
        "p95_latency_s": (
            "histogram_quantile(0.95, sum by (le) "
            f'(rate(http_request_duration_seconds_bucket{{service="{safe_service}"}}[2m])))'
        ),
        "memory_rss_mb": (
            f'max(process_resident_memory_bytes{{job="{safe_service}"}}) / 1048576'
        ),
    }

    metrics: dict[str, Any] = {}
    for key, expr in queries.items():
        results = query_prometheus(expr)
        if results and isinstance(results[0].get("value"), list) and len(results[0]["value"]) == 2:
            try:
                metrics[key] = float(results[0]["value"][1])
            except (TypeError, ValueError):
                metrics[key] = None
        else:
            metrics[key] = None
    return metrics
