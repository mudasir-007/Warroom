from datetime import UTC, datetime
from typing import Any
from uuid import uuid4

from warroom_common.models import EvidenceCard

from ..llm import redact_sensitive_text


def make_evidence(
    source: str,
    service: str,
    summary: str,
    raw_ref: str,
    *,
    reliability: float = 0.85,
) -> EvidenceCard:
    """Construct a redacted, timestamped EvidenceCard."""
    return EvidenceCard(
        id=f"ev-{source}-{uuid4().hex[:8]}",
        source=source,
        service=service,
        timestamp=datetime.now(UTC),
        summary=redact_sensitive_text(summary)[:400],
        raw_ref=redact_sensitive_text(raw_ref)[:300],
        reliability=max(0.0, min(1.0, reliability)),
    )


def timeline_event(agent: str, message: str) -> dict[str, Any]:
    """Build a structured timeline entry for dashboard streaming and postmortems."""
    return {
        "timestamp": datetime.now(UTC).isoformat(),
        "agent": agent,
        "message": redact_sensitive_text(message),
    }
