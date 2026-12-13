from typing import Any

from warroom_common.models import EvidenceCard, Hypothesis

from ..llm import invoke_llm_json
from ..state import IncidentState
from ._helpers import timeline_event


def _deterministic_hypotheses(service: str, evidence: list[EvidenceCard]) -> list[Hypothesis]:
    """Synthesize candidate hypotheses from collected evidence when offline or as fallback."""
    joined = " ".join(f"{e.source} {e.summary}" for e in evidence).lower()
    all_ids = [e.id for e in evidence]
    candidates: list[Hypothesis] = []

    lock_ids = [e.id for e in evidence if any(w in e.summary.lower() for w in ("lock", "for update", "latency", "blocked"))]
    if any(w in joined for w in ("row lock", "for update", "db_lock", "deadlock", "lock")):
        candidates.append(
            Hypothesis(
                id="hyp-db-lock",
                root_cause=f"PostgreSQL row lock contention on {service} blocking concurrent transactions",
                evidence_ids=lock_ids or all_ids[:3],
                confidence=0.82,
            )
        )

    mem_ids = [e.id for e in evidence if any(w in e.summary.lower() for w in ("memory", "rss", "oom", "leak", "retained_mb"))]
    if any(w in joined for w in ("memory", "rss", "oom", "leak", "retained_mb")):
        candidates.append(
            Hypothesis(
                id="hyp-memory-leak",
                root_cause=f"Unbounded in-memory retention / memory leak in {service} causing resource saturation",
                evidence_ids=mem_ids or all_ids[:3],
                confidence=0.8,
            )
        )

    deploy_ids = [
        e.id
        for e in evidence
        if e.source == "git_deploys"
        or any(w in e.summary.lower() for w in ("5xx", "500", "gateway failure", "deploy", "release"))
    ]
    if any(w in joined for w in ("5xx", "500", "payment gateway failure", "deploy", "release")):
        candidates.append(
            Hypothesis(
                id="hyp-bad-deploy",
                root_cause=f"Faulty recent deployment/release in {service} causing elevated 5xx errors and latency",
                evidence_ids=deploy_ids or all_ids[:3],
                confidence=0.84,
            )
        )

    if not candidates:
        candidates.append(
            Hypothesis(
                id="hyp-degradation",
                root_cause=f"Transient upstream or dependency degradation impacting {service}",
                evidence_ids=all_ids[:3],
                confidence=0.55 if evidence else 0.35,
            )
        )

    return candidates


def run(state: IncidentState) -> dict[str, Any]:
    """Generate candidate root-cause hypotheses from gathered EvidenceCards."""
    service = state.get("service", "gateway")
    evidence = state.get("evidence", [])
    evidence_text = "\n".join(f"- [{e.id}] ({e.source}) {e.summary}" for e in evidence)

    llm_result = invoke_llm_json(
        "You are a principal SRE. Return JSON with key 'hypotheses': list of {id, root_cause, evidence_ids, confidence}.",
        f"Service: {service}\nTitle: {state.get('title', '')}\nEvidence:\n{evidence_text}",
        tier="reasoning",
    )

    hypotheses: list[Hypothesis] = []
    if llm_result and isinstance(llm_result.get("hypotheses"), list):
        valid_ids = {e.id for e in evidence}
        for idx, item in enumerate(llm_result["hypotheses"][:4], start=1):
            if not isinstance(item, dict) or not item.get("root_cause"):
                continue
            cited = [eid for eid in item.get("evidence_ids", []) if eid in valid_ids]
            hypotheses.append(
                Hypothesis(
                    id=str(item.get("id") or f"hyp-{idx}"),
                    root_cause=str(item["root_cause"]),
                    evidence_ids=cited,
                    confidence=max(0.0, min(1.0, float(item.get("confidence", 0.6)))),
                )
            )

    if not hypotheses:
        hypotheses = _deterministic_hypotheses(service, evidence)

    return {
        "hypotheses": hypotheses,
        "timeline": [timeline_event("hypothesis_generator", f"Proposed {len(hypotheses)} candidate hypotheses")],
    }
