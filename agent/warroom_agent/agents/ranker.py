from typing import Any

from warroom_common.models import Hypothesis

from ..state import IncidentState
from ._helpers import timeline_event


def run(state: IncidentState) -> dict[str, Any]:
    """Score and rank surviving hypotheses by corroboration and skeptic review."""
    evidence_map = {e.id: e for e in state.get("evidence", [])}
    scored: list[Hypothesis] = []

    for hyp in state.get("hypotheses", []):
        cited = [evidence_map[eid] for eid in hyp.evidence_ids if eid in evidence_map]
        distinct_sources = len({c.source for c in cited})
        avg_rel = (sum(c.reliability for c in cited) / len(cited)) if cited else 0.3

        penalty = 0.12 * len(hyp.skeptic_objections)
        bonus = 0.08 * min(distinct_sources, 3)
        adjusted = max(0.05, min(0.99, round((hyp.confidence * 0.6 + avg_rel * 0.4 + bonus - penalty), 3)))

        scored.append(
            hyp.model_copy(
                update={
                    "confidence": adjusted,
                    "status": "ranked" if not hyp.skeptic_objections else "surviving_with_caveats",
                }
            )
        )

    ranked = sorted(scored, key=lambda h: h.confidence, reverse=True)
    top_summary = ranked[0].root_cause if ranked else "none"
    return {
        "ranked_hypotheses": ranked,
        "timeline": [timeline_event("ranker", f"Ranked {len(ranked)} hypotheses; top='{top_summary}'")],
    }
