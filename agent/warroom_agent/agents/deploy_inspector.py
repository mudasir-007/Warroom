from typing import Any

from ..state import IncidentState
from ..tools.git_deploys import fetch_recent_deploys
from ._helpers import make_evidence, timeline_event


def run(state: IncidentState) -> dict[str, Any]:
    """Inspect recent deployments or commits affecting the degraded service."""
    service = state.get("service", "gateway")
    injected = state.get("alert_payload", {}).get("deploys", [])
    deploys = list(injected) + fetch_recent_deploys(service, limit=3)

    if not deploys:
        return {
            "evidence": [],
            "timeline": [timeline_event("deploy_inspector", f"No recent deploys found for {service}")],
        }

    cards = [
        make_evidence(
            source="git_deploys",
            service=service,
            summary=f"Recent change {d.get('commit', 'n/a')}: {d.get('subject', str(d))}",
            raw_ref=f"git:{d.get('commit', 'HEAD')}",
            reliability=0.85 if injected else 0.65,
        )
        for d in deploys[:3]
    ]
    return {
        "evidence": cards,
        "timeline": [timeline_event("deploy_inspector", f"Inspected {len(cards)} recent deploy records")],
    }
