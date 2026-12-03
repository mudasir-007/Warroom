from typing import Any

from ..state import IncidentState
from ..tools.vector_search import search_knowledge_base
from ._helpers import make_evidence, timeline_event


def run(state: IncidentState) -> dict[str, Any]:
    """Retrieve operational runbooks matching the service and incident title."""
    service = state.get("service", "gateway")
    title = state.get("title", "")
    injected = state.get("alert_payload", {}).get("runbooks", [])
    matches = list(injected) + search_knowledge_base("runbooks", service, title)

    cards = [
        make_evidence(
            source="runbooks",
            service=service,
            summary=f"Runbook '{r.get('title', 'Unknown')}': {str(r.get('body', ''))[:200]}",
            raw_ref=f"runbooks:{r.get('id', 'fixture')}",
            reliability=0.8,
        )
        for r in matches[:3]
    ]
    return {
        "evidence": cards,
        "timeline": [timeline_event("runbook_retriever", f"Retrieved {len(cards)} runbook entries")],
    }
