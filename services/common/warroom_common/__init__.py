from typing import Any

from .models import EvidenceCard, Hypothesis, Remediation

__all__ = [
    "check_db_health",
    "get_connection",
    "setup_tracing",
    "instrument_app",
    "setup_logging",
    "setup_metrics",
    "EvidenceCard",
    "Hypothesis",
    "Remediation",
]


def __getattr__(name: str) -> Any:
    if name in {"check_db_health", "get_connection"}:
        from . import db

        return getattr(db, name)
    if name == "setup_logging":
        from .logging import setup_logging

        return setup_logging
    if name == "setup_metrics":
        from .metrics import setup_metrics

        return setup_metrics
    if name in {"instrument_app", "setup_tracing"}:
        from . import tracing

        return getattr(tracing, name)
    raise AttributeError(f"module 'warroom_common' has no attribute {name!r}")