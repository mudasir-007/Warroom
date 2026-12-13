from pathlib import Path
from typing import Any

import yaml
from warroom_common.models import Remediation

from ..state import IncidentState
from ._helpers import timeline_event

POLICY_PATH = Path(__file__).resolve().parents[1] / "policies" / "safety.yaml"


def load_safety_policy() -> dict[str, Any]:
    """Load remediation safety policy YAML."""
    return yaml.safe_load(POLICY_PATH.read_text())


def evaluate_remediation(remediation: Remediation, policy: dict[str, Any] | None = None) -> tuple[bool, list[str]]:
    """Deterministically validate a Remediation against safety.yaml policy rules."""
    rules = policy or load_safety_policy()
    violations: list[str] = []

    action_lower = remediation.action.lower()
    for pattern in rules.get("blocked_patterns", []):
        if str(pattern).lower() in action_lower:
            violations.append(f"Action contains blocked destructive pattern: '{pattern}'")

    allowed_keywords = [str(kw).lower() for kw in rules.get("allowed_action_keywords", []) if str(kw).strip()]
    if allowed_keywords and not any(kw in action_lower for kw in allowed_keywords):
        violations.append(
            f"Action does not match any allowed action keyword ({', '.join(allowed_keywords)})"
        )

    risk_levels = {str(r).lower() for r in rules.get("allowed_risk_levels", ["low", "medium", "high"])}
    if remediation.risk.lower() not in risk_levels:
        violations.append(f"Risk level '{remediation.risk}' is not in allowed levels {sorted(risk_levels)}")

    blast_lower = remediation.blast_radius.lower()
    for restricted in rules.get("restricted_blast_radius", []):
        if str(restricted).lower() in blast_lower:
            violations.append(f"Blast radius '{remediation.blast_radius}' exceeds policy limit")

    if rules.get("require_rollback_plan", True) and not remediation.rollback_plan.strip():
        violations.append("Missing mandatory rollback_plan")

    return (len(violations) == 0), violations


def run(state: IncidentState) -> dict[str, Any]:
    """Enforce safety.yaml guardrails and mandatory human approval on proposed remediation."""
    remediation = state.get("remediation")
    if remediation is None:
        return {
            "safety_approved": False,
            "safety_violations": ["No remediation proposal supplied"],
            "timeline": [timeline_event("safety_checker", "Blocked: no remediation proposed")],
        }

    policy = load_safety_policy()
    if policy.get("always_require_human_approval", True):
        remediation = remediation.model_copy(update={"requires_human_approval": True})

    approved, violations = evaluate_remediation(remediation, policy)
    status_msg = "Approved (awaiting human sign-off)" if approved else f"Blocked ({'; '.join(violations)})"

    return {
        "remediation": remediation,
        "safety_approved": approved,
        "safety_violations": violations,
        "timeline": [timeline_event("safety_checker", status_msg)],
    }
