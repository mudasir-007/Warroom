from typing import Any

from ..state import IncidentState
from ..tools.vector_search import search_knowledge_base
from ._helpers import make_evidence, timeline_event


def run(state: IncidentState) -> dict[str, Any]:
    """Retrieve matching past incidents from pgvector/Postgres knowledge tables."""
    service = state.get("service", "gateway")
    title = state.get("title", "")
    injected = state.get("alert_payload", {}).get("past_incidents", [])
    matches = list(injected) + search_knowledge_base("past_incidents", service, title)

    cards = [
        make_evidence(
            source="past_incidents",
            service=service,
            summary=f"Past incident '{m.get('title', 'Unknown')}': root_cause={m.get('root_cause', 'n/a')}",
            raw_ref=f"past_incidents:{m.get('id', 'fixture')}",
            reliability=0.75,
        )
        for m in matches[:3]
    ]
    return {
        "evidence": cards,
        "timeline": [timeline_event("past_incident_retriever", f"Matched {len(cards)} past incidents")],
    }
