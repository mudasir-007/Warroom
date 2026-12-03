from typing import Any

from warroom_common.models import Hypothesis

from ..state import IncidentState
from ._helpers import timeline_event


def run(state: IncidentState) -> dict[str, Any]:
    """Challenge each hypothesis by checking evidence diversity and reliability."""
    evidence_map = {e.id: e for e in state.get("evidence", [])}
    challenged: list[Hypothesis] = []

    for hyp in state.get("hypotheses", []):
        objections = list(hyp.skeptic_objections)
        cited_cards = [evidence_map[eid] for eid in hyp.evidence_ids if eid in evidence_map]
        sources = {c.source for c in cited_cards}

        if not cited_cards:
            objections.append("No direct EvidenceCards cited; relies on weak inference.")
        elif len(sources) == 1:
            only_source = next(iter(sources))
            objections.append(
                f"Single-source bias: corroborated only by '{only_source}' without cross-signal confirmation."
            )

        if cited_cards and sum(c.reliability for c in cited_cards) / len(cited_cards) < 0.7:
            objections.append("Average reliability of supporting evidence is below 0.70.")

        status = "challenged" if objections else "corroborated"
        challenged.append(
            hyp.model_copy(update={"skeptic_objections": objections, "status": status})
        )

    return {
        "hypotheses": challenged,
        "timeline": [timeline_event("skeptic", f"Reviewed {len(challenged)} hypotheses for contradictions")],
    }
