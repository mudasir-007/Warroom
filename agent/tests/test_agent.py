import sys
from pathlib import Path

import pytest
from warroom_common.models import Remediation

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from warroom_agent.agents.safety_checker import evaluate_remediation, run as run_safety
from warroom_agent.llm import redact_sensitive_text
from warroom_agent.tools.prometheus import sanitize_service_name


def test_safety_checker_blocks_destructive_commands():
    unsafe = Remediation(
        action="DROP TABLE payments; --force",
        risk="high",
        blast_radius="single_service:payments",
        rollback_plan="Restore from snapshot",
    )
    approved, violations = evaluate_remediation(unsafe)
    assert approved is False
    assert any("drop table" in v.lower() for v in violations)


def test_safety_checker_blocks_restricted_blast_radius_and_forces_human_approval():
    unsafe_blast = Remediation(
        action="restart: restart cluster",
        risk="medium",
        blast_radius="all_services",
        rollback_plan="Restart again",
        requires_human_approval=False,
    )
    res = run_safety({"remediation": unsafe_blast})
    assert res["safety_approved"] is False
    assert res["remediation"].requires_human_approval is True


def test_safety_checker_approves_safe_rollback():
    safe = Remediation(
        action="rollback: Roll back payments to v2.4.0",
        risk="low",
        blast_radius="single_service:payments",
        rollback_plan="Re-deploy v2.4.1 after fix",
        requires_human_approval=False,
    )
    res = run_safety({"remediation": safe})
    assert res["safety_approved"] is True
    assert res["safety_violations"] == []
    assert res["remediation"].requires_human_approval is True


def test_sanitize_service_name_rejects_promql_injection():
    assert sanitize_service_name("payments-v2") == "payments-v2"
    with pytest.raises(ValueError):
        sanitize_service_name('payments"} or up==1 #')


def test_redact_sensitive_text_masks_secrets():
    raw = "Error connecting with api_key=sk-secret123 and Bearer abc.def.ghi"
    cleaned = redact_sensitive_text(raw)
    assert "sk-secret123" not in cleaned
    assert "abc.def.ghi" not in cleaned
    assert "[REDACTED]" in cleaned
