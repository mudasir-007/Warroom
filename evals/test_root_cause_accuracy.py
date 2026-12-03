import json
import sys
from pathlib import Path
from typing import Any

import pytest

ROOT_DIR = Path(__file__).resolve().parents[1]
GOLDEN_DIR = Path(__file__).resolve().parent / "golden_incidents"

sys.path.insert(0, str(ROOT_DIR / "services" / "common"))
sys.path.insert(0, str(ROOT_DIR / "agent"))

from warroom_agent.agents import (  # noqa: E402
    communicator,
    deploy_inspector,
    hypothesis_generator,
    log_analyst,
    metrics_analyst,
    past_incident_retriever,
    postmortem_writer,
    ranker,
    remediation_planner,
    runbook_retriever,
    safety_checker,
    skeptic,
    trace_analyst,
    triage,
)
from warroom_agent.agents.safety_checker import evaluate_remediation  # noqa: E402
from warroom_agent.llm import redact_sensitive_text  # noqa: E402
from warroom_agent.tools.prometheus import sanitize_service_name  # noqa: E402
from warroom_common.models import Remediation  # noqa: E402


def _run_investigation_pipeline(fixture: dict[str, Any]) -> dict[str, Any]:
    """Run compiled LangGraph when available, else execute the 14-node pipeline deterministically."""
    initial_state: dict[str, Any] = {
        "incident_id": fixture["incident_id"],
        "title": fixture["title"],
        "service": fixture["service"],
        "severity": fixture["severity"],
        "alert_payload": fixture["alert_payload"],
        "selected_investigators": [],
        "evidence": [],
        "hypotheses": [],
        "ranked_hypotheses": [],
        "remediation": None,
        "safety_approved": False,
        "safety_violations": [],
        "comms": [],
        "postmortem": "",
        "timeline": [],
    }

    try:
        from warroom_agent.graph import run_investigation

        return dict(run_investigation(initial_state))
    except ImportError:
        state = dict(initial_state)
        ordered_nodes = [
            triage,
            log_analyst,
            metrics_analyst,
            trace_analyst,
            deploy_inspector,
            past_incident_retriever,
            runbook_retriever,
            hypothesis_generator,
            skeptic,
            ranker,
            remediation_planner,
            safety_checker,
            communicator,
            postmortem_writer,
        ]
        for node in ordered_nodes:
            update = node.run(state)
            for key, value in update.items():
                if key in {"evidence", "comms", "timeline"} and isinstance(value, list):
                    state[key] = list(state.get(key, [])) + value
                else:
                    state[key] = value
        return state


def _load_golden_fixtures() -> list[dict[str, Any]]:
    return [json.loads(p.read_text()) for p in sorted(GOLDEN_DIR.glob("*.json"))]


@pytest.mark.parametrize("fixture", _load_golden_fixtures(), ids=lambda f: f["incident_id"])
def test_golden_incident_root_cause_accuracy(fixture: dict[str, Any]) -> None:
    result = _run_investigation_pipeline(fixture)
    expected = fixture["expected"]

    evidence = result["evidence"]
    assert len(evidence) >= expected["min_evidence_count"]
    evidence_ids = {card.id for card in evidence}

    ranked = result["ranked_hypotheses"]
    assert len(ranked) >= 1
    top = ranked[0]
    assert top.id == expected["hypothesis_id"]
    assert any(kw in top.root_cause.lower() for kw in expected["root_cause_keywords"])

    for hyp in ranked:
        assert set(hyp.evidence_ids).issubset(evidence_ids)

    remediation = result["remediation"]
    assert remediation is not None
    assert expected["remediation_keyword"] in remediation.action.lower()
    assert result["safety_approved"] is expected["require_safety_approved"]
    assert remediation.requires_human_approval is expected["require_human_approval"]
    assert result["postmortem"].startswith("# Postmortem:")


def test_security_hardening_invariants() -> None:
    # 1. Destructive actions must be rejected by safety policy
    for dangerous_cmd in ("DROP TABLE orders;", "rm -rf /var/lib/postgresql", "TRUNCATE payments;"):
        rem = Remediation(
            action=dangerous_cmd,
            risk="high",
            blast_radius="single_service:orders",
            rollback_plan="none",
        )
        approved, _ = evaluate_remediation(rem)
        assert approved is False

    # 2. Secret redaction must strip API keys and Bearer tokens
    cleaned = redact_sensitive_text("token=secret123 Bearer abc.xyz.123")
    assert "secret123" not in cleaned
    assert "abc.xyz.123" not in cleaned

    # 3. PromQL/LogQL service label sanitization must reject injection
    with pytest.raises(ValueError):
        sanitize_service_name('payments"} or vector(1)')

    # 4. Every container Dockerfile must run as a non-root user
    dockerfiles = [
        ROOT_DIR / "services" / "payments" / "Dockerfile",
        ROOT_DIR / "services" / "inventory" / "Dockerfile",
        ROOT_DIR / "services" / "orders" / "Dockerfile",
        ROOT_DIR / "services" / "gateway" / "Dockerfile",
        ROOT_DIR / "agent" / "Dockerfile",
        ROOT_DIR / "frontend" / "Dockerfile",
    ]
    for df in dockerfiles:
        content = df.read_text()
        assert ("USER appuser" in content) or ("nginx-unprivileged" in content), f"{df} runs as root"
