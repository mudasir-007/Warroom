import operator
from typing import Annotated, Any, TypedDict

from warroom_common.models import EvidenceCard, Hypothesis, Remediation


class IncidentState(TypedDict, total=False):
    """Shared LangGraph state passed across all 14 investigation agents."""

    incident_id: str
    title: str
    service: str
    severity: str
    alert_payload: dict[str, Any]
    selected_investigators: list[str]
    evidence: Annotated[list[EvidenceCard], operator.add]
    hypotheses: list[Hypothesis]
    ranked_hypotheses: list[Hypothesis]
    remediation: Remediation | None
    safety_approved: bool
    safety_violations: list[str]
    comms: Annotated[list[str], operator.add]
    postmortem: str
    timeline: Annotated[list[dict[str, Any]], operator.add]
