from typing import Any

from ..state import IncidentState
from ..tools.jaeger import fetch_recent_traces
from ._helpers import make_evidence, timeline_event


def run(state: IncidentState) -> dict[str, Any]:
    """Analyze Jaeger distributed traces for failing hops or high-duration spans."""
    service = state.get("service", "gateway")
    injected = state.get("alert_payload", {}).get("traces", [])
    traces = list(injected) + fetch_recent_traces(service)

    cards = []
    for trace in traces[:5]:
        errors = trace.get("error_operations", [])
        duration = trace.get("max_duration_ms", 0)
        if errors or duration > 500:
            cards.append(
                make_evidence(
                    source="jaeger",
                    service=service,
                    summary=f"Trace {trace.get('trace_id', 'unknown')}: max_duration={duration}ms errors={errors}",
                    raw_ref=f"jaeger:trace:{trace.get('trace_id', 'unknown')}",
                    reliability=0.9 if errors else 0.8,
                )
            )

    return {
        "evidence": cards,
        "timeline": [timeline_event("trace_analyst", f"Collected {len(cards)} trace evidence cards")],
    }
