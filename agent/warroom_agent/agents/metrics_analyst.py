from typing import Any

from ..state import IncidentState
from ..tools.prometheus import fetch_service_red_metrics
from ._helpers import make_evidence, timeline_event


def run(state: IncidentState) -> dict[str, Any]:
    """Analyze Prometheus RED metrics and injected metric snapshots for anomalies."""
    service = state.get("service", "gateway")
    injected = state.get("alert_payload", {}).get("metrics", {})
    live = fetch_service_red_metrics(service)
    metrics = {k: v for k, v in {**live, **injected}.items() if v is not None}

    if not metrics:
        return {
            "evidence": [],
            "timeline": [timeline_event("metrics_analyst", f"No Prometheus metric spikes observed for {service}")],
        }

    cards = []
    error_rate = metrics.get("error_rate_5xx")
    if isinstance(error_rate, (int, float)) and error_rate > 0:
        cards.append(
            make_evidence(
                source="prometheus",
                service=service,
                summary=f"5xx error rate elevated at {error_rate:.4f} req/s",
                raw_ref=f'http_requests_total{{service="{service}",status=~"5.."}}',
                reliability=0.95,
            )
        )

    p95 = metrics.get("p95_latency_s")
    if isinstance(p95, (int, float)) and p95 > 0.5:
        cards.append(
            make_evidence(
                source="prometheus",
                service=service,
                summary=f"P95 request latency elevated at {p95:.2f}s",
                raw_ref=f'http_request_duration_seconds_bucket{{service="{service}"}}',
                reliability=0.9,
            )
        )

    memory_mb = metrics.get("memory_rss_mb")
    if isinstance(memory_mb, (int, float)) and memory_mb > 128:
        cards.append(
            make_evidence(
                source="prometheus",
                service=service,
                summary=f"Memory RSS elevated at {memory_mb:.1f} MB",
                raw_ref=f'process_resident_memory_bytes{{service="{service}"}}',
                reliability=0.9,
            )
        )

    return {
        "evidence": cards,
        "timeline": [timeline_event("metrics_analyst", f"Collected {len(cards)} metric evidence cards")],
    }
