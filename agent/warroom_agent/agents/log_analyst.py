from typing import Any

from ..state import IncidentState
from ..tools.loki import query_loki_logs
from ._helpers import make_evidence, timeline_event


def run(state: IncidentState) -> dict[str, Any]:
    """Analyze Loki logs and alert log fixtures for errors and warning patterns."""
    service = state.get("service", "gateway")
    injected_logs = state.get("alert_payload", {}).get("logs", [])
    live_logs = query_loki_logs(service)
    combined = list(injected_logs) + live_logs

    if not combined:
        return {
            "evidence": [],
            "timeline": [timeline_event("log_analyst", f"No error logs found for {service}")],
        }

    cards = [
        make_evidence(
            source="loki",
            service=service,
            summary=f"Log anomaly: {entry.get('line', str(entry))}",
            raw_ref=f'{{service="{service}"}}',
            reliability=0.9 if "error" in str(entry).lower() else 0.75,
        )
        for entry in combined[:5]
    ]
    return {
        "evidence": cards,
        "timeline": [timeline_event("log_analyst", f"Collected {len(cards)} log evidence cards")],
    }
