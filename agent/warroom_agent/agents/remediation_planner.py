from typing import Any

from warroom_common.models import Remediation

from ..state import IncidentState
from ._helpers import timeline_event


def run(state: IncidentState) -> dict[str, Any]:
    """Draft a concrete remediation plan with blast radius and rollback strategy."""
    service = state.get("service", "gateway")
    ranked = state.get("ranked_hypotheses", [])
    top_cause = ranked[0].root_cause.lower() if ranked else ""

    if "lock" in top_cause:
        remediation = Remediation(
            action=f"kill_query: Terminate long-running blocking PostgreSQL transaction impacting {service}",
            risk="medium",
            blast_radius=f"single_service:{service}",
            rollback_plan="Re-run failed client checkout requests cleanly via idempotent retry",
            requires_human_approval=True,
        )
    elif "memory" in top_cause or "leak" in top_cause:
        remediation = Remediation(
            action=f"restart: Perform rolling restart of {service} and reset retained memory pool",
            risk="low",
            blast_radius=f"single_service:{service}",
            rollback_plan="Scale previous healthy container replica if error rate rises post-restart",
            requires_human_approval=True,
        )
    elif "deploy" in top_cause or "release" in top_cause or "5xx" in top_cause:
        remediation = Remediation(
            action=f"rollback: Roll back {service} to the previous stable release and reset fault flags",
            risk="low",
            blast_radius=f"single_service:{service}",
            rollback_plan=f"Re-promote target {service} image tag after hotfix validation",
            requires_human_approval=True,
        )
    else:
        remediation = Remediation(
            action=f"investigate: Enable circuit_breaker and inspect downstream health for {service}",
            risk="low",
            blast_radius=f"single_service:{service}",
            rollback_plan="Disable circuit breaker flag once downstream latency normalizes",
            requires_human_approval=True,
        )

    return {
        "remediation": remediation,
        "timeline": [timeline_event("remediation_planner", f"Proposed remediation: {remediation.action}")],
    }
