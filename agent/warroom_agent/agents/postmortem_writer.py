from typing import Any

from ..state import IncidentState
from ._helpers import timeline_event


def run(state: IncidentState) -> dict[str, Any]:
    """Draft a structured blameless postmortem report from the investigation state."""
    incident_id = state.get("incident_id", "inc-unknown")
    title = state.get("title", "Production Incident")
    service = state.get("service", "gateway")
    severity = state.get("severity", "high").upper()
    evidence = state.get("evidence", [])
    ranked = state.get("ranked_hypotheses", [])
    remediation = state.get("remediation")
    safety_approved = state.get("safety_approved", False)

    top_hyp = ranked[0] if ranked else None
    evidence_lines = "\n".join(
        f"- **[{e.source}]** `{e.id}` (reliability {e.reliability:.2f}): {e.summary}"
        for e in evidence[:10]
    ) or "- No telemetry evidence recorded."

    objections_lines = (
        "\n".join(f"- {obj}" for obj in top_hyp.skeptic_objections)
        if top_hyp and top_hyp.skeptic_objections
        else "- None; corroborated across multiple signals."
    )

    rem_section = (
        f"- **Action:** {remediation.action}\n"
        f"- **Risk / Blast Radius:** {remediation.risk} / {remediation.blast_radius}\n"
        f"- **Rollback Plan:** {remediation.rollback_plan}\n"
        f"- **Safety Gate:** {'Passed (human approval required)' if safety_approved else 'Blocked'}"
        if remediation
        else "- No remediation generated."
    )

    postmortem = (
        f"# Postmortem: {title} (`{incident_id}`)\n\n"
        f"**Service:** `{service}` | **Severity:** `{severity}`\n\n"
        f"## Root Cause\n"
        f"{top_hyp.root_cause if top_hyp else 'Undetermined'} "
        f"({top_hyp.confidence:.0%} confidence)\n\n"
        f"## Skeptic Review\n{objections_lines}\n\n"
        f"## Evidence Collected ({len(evidence)} cards)\n{evidence_lines}\n\n"
        f"## Remediation & Safety Verification\n{rem_section}\n"
    )

    return {
        "postmortem": postmortem,
        "timeline": [timeline_event("postmortem_writer", "Drafted blameless postmortem")],
    }
