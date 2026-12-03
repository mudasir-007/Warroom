import json
import logging
import sys

from opentelemetry import trace


class _ServiceFilter(logging.Filter):
    def __init__(self, service_name: str) -> None:
        super().__init__()
        self.service_name = service_name

    def filter(self, record: logging.LogRecord) -> bool:
        if not hasattr(record, "service"):
            record.service = self.service_name
        return True


class JSONFormatter(logging.Formatter):
    """Structured JSON formatter with optional OpenTelemetry trace/span correlation."""

    def format(self, record: logging.LogRecord) -> str:
        log_obj: dict[str, object] = {
            "level": record.levelname,
            "message": record.getMessage(),
            "logger": record.name,
            "timestamp": self.formatTime(record, "%Y-%m-%dT%H:%M:%S"),
            "service": getattr(record, "service", "unknown"),
        }

        span = trace.get_current_span()
        span_ctx = span.get_span_context() if span else None
        if span_ctx and span_ctx.is_valid:
            log_obj["trace_id"] = format(span_ctx.trace_id, "032x")
            log_obj["span_id"] = format(span_ctx.span_id, "016x")

        if record.exc_info:
            log_obj["exception"] = self.formatException(record.exc_info)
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