from typing import Any

from ..llm import invoke_llm_json
from ..state import IncidentState
from ._helpers import timeline_event

ALL_INVESTIGATORS = [
    "log_analyst",
    "metrics_analyst",
    "trace_analyst",
    "deploy_inspector",
    "past_incident_retriever",
    "runbook_retriever",
]


def run(state: IncidentState) -> dict[str, Any]:
    """Classify incident severity and select parallel investigator agents."""
    title = state.get("title", "Service degradation")
    service = state.get("service", "gateway")
    severity = state.get("severity", "high")

    llm_result = invoke_llm_json(
        "You are an SRE triage commander. Return JSON with keys: severity (critical|high|medium|low) and investigators (list).",
        f"Incident: {title}\nService: {service}\nAlert payload: {state.get('alert_payload', {})}",
        tier="fast",
    )

    if llm_result:
        candidate_sev = str(llm_result.get("severity", severity)).lower()
        if candidate_sev in {"critical", "high", "medium", "low"}:
            severity = candidate_sev
        chosen = [
            name
            for name in llm_result.get("investigators", [])
            if name in ALL_INVESTIGATORS
        ]
        selected = chosen or ALL_INVESTIGATORS
    else:
        lower_title = title.lower()
        if any(k in lower_title for k in ("down", "outage", "5xx", "500", "critical", "lock")):
            severity = "critical"
        selected = ALL_INVESTIGATORS

    return {
        "severity": severity,
        "selected_investigators": selected,
        "comms": [f"[Triage] Incident classified as {severity.upper()} on '{service}'. Dispatching {len(selected)} investigators."],
        "timeline": [timeline_event("triage", f"Dispatched {', '.join(selected)} (severity={severity})")],
    }
