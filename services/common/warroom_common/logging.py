import json
import logging
import re
import sys
from datetime import UTC, datetime

from opentelemetry import trace

_SECRET_PATTERNS = [
    re.compile(r"(?i)(api[_-]?key|token|password|secret)\s*[:=]\s*['\"]?([^\s,'\";]+)"),
    re.compile(r"Bearer\s+[A-Za-z0-9\-._~+/]+=*"),
    re.compile(r"(?:gsk_|lsv2_|sk-|AIza|pcsk_|AQ\.)[A-Za-z0-9\-_.]{8,}"),
    re.compile(r"(postgresql(?:\+\w+)?://[^:\s]+:)([^@\s]+)(@)"),
    re.compile(r"([?&]key=)([^&\s'\"]+)"),
]


def redact_log_text(text: str) -> str:
    """Redact API keys, bearer tokens, and DB passwords before emitting logs."""
    redacted = text
    for idx, pattern in enumerate(_SECRET_PATTERNS):
        if idx == 0:
            redacted = pattern.sub(r"\1=[REDACTED]", redacted)
        elif idx == 1:
            redacted = pattern.sub("Bearer [REDACTED]", redacted)
        elif idx == 3:
            redacted = pattern.sub(r"\1[REDACTED]\3", redacted)
        elif idx == 4:
            redacted = pattern.sub(r"\1[REDACTED]", redacted)
        else:
            redacted = pattern.sub("[REDACTED]", redacted)
    return redacted


class _ServiceFilter(logging.Filter):
    def __init__(self, service_name: str) -> None:
        super().__init__()
        self.service_name = service_name

    def filter(self, record: logging.LogRecord) -> bool:
        if not hasattr(record, "service"):
            record.service = self.service_name
        return True


class JSONFormatter(logging.Formatter):
    """Structured JSON formatter with UTC millisecond timestamps and OpenTelemetry trace/span correlation."""

    def format(self, record: logging.LogRecord) -> str:
        ts = datetime.fromtimestamp(record.created, tz=UTC).isoformat(timespec="milliseconds")
        log_obj: dict[str, object] = {
            "level": record.levelname,
            "message": redact_log_text(record.getMessage()),
            "logger": record.name,
            "timestamp": ts,
            "service": getattr(record, "service", "unknown"),
        }

        span = trace.get_current_span()
        span_ctx = span.get_span_context() if span else None
        if span_ctx and span_ctx.is_valid:
            log_obj["trace_id"] = format(span_ctx.trace_id, "032x")
            log_obj["span_id"] = format(span_ctx.span_id, "016x")

        if record.exc_info:
            log_obj["exception"] = redact_log_text(self.formatException(record.exc_info))
        return json.dumps(log_obj)


def setup_logging(service_name: str) -> logging.Logger:
    """Configure a structured stdout JSON logger for a microservice."""
    logger = logging.getLogger(service_name)
    logger.setLevel(logging.INFO)
    logger.propagate = False

    if not logger.handlers:
        handler = logging.StreamHandler(sys.stdout)
        handler.setFormatter(JSONFormatter())
        handler.addFilter(_ServiceFilter(service_name))
        logger.addHandler(handler)

    return logger