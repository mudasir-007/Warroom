from typing import Any

from ..state import IncidentState
from ._helpers import timeline_event


def run(state: IncidentState) -> dict[str, Any]:
    """Emit concise operator-ready status updates for the War Room CommsFeed."""
    incident_id = state.get("incident_id", "inc-unknown")
    service = state.get("service", "gateway")
    ranked = state.get("ranked_hypotheses", [])
    remediation = state.get("remediation")
    approved = state.get("safety_approved", False)

    top_hyp = ranked[0] if ranked else None
    hyp_text = (
        f"Top root cause ({top_hyp.confidence:.0%} confidence): {top_hyp.root_cause}"
        if top_hyp
        else "No conclusive root cause identified yet."
    )

    if remediation and approved:
        rem_text = f"Proposed safe remediation (requires human approval): {remediation.action}"
    elif remediation:
        violations = ", ".join(state.get("safety_violations", []))
        rem_text = f"Proposed remediation BLOCKED by safety policy: {violations}"
    else:
        rem_text = "No remediation generated."

    update = f"[{incident_id}] Service '{service}' — {hyp_text} | {rem_text}"
    return {
        "comms": [update],
        "timeline": [timeline_event("communicator", "Published incident status update")],
    }
