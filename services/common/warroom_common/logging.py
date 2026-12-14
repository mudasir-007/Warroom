import json
import logging
import os
import queue
import re
import sys
import threading
import time
import urllib.request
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


class _LokiPushHandler(logging.Handler):
    """Non-blocking background HTTP batch pusher for Loki when LOKI_PUSH_URL is set."""

    def __init__(self, service_name: str, push_url: str) -> None:
        super().__init__()
        self.service_name = service_name
        self.endpoint = f"{push_url.rstrip('/')}/loki/api/v1/push"
        self._queue: queue.Queue[tuple[str, str, str]] = queue.Queue(maxsize=500)
        self._worker = threading.Thread(target=self._run, daemon=True, name=f"loki-push-{service_name}")
        self._worker.start()

    def emit(self, record: logging.LogRecord) -> None:
        try:
            line = self.format(record)
            ts_ns = str(int(record.created * 1_000_000_000))
            self._queue.put_nowait((record.levelname, ts_ns, line))
        except Exception:
            pass

    def _run(self) -> None:
        while True:
            try:
                first = self._queue.get()
            except Exception:
                return
            batches: dict[str, list[list[str]]] = {}
            level, ts_ns, line = first
            batches.setdefault(level, []).append([ts_ns, line])
            deadline = time.monotonic() + 1.0
            while len(batches.get(level, [])) < 20 and time.monotonic() < deadline:
                try:
                    lvl, t_ns, ln = self._queue.get(timeout=0.2)
                    batches.setdefault(lvl, []).append([t_ns, ln])
                except queue.Empty:
                    break

            streams = [
                {
                    "stream": {"service": self.service_name, "level": lvl, "compose_service": self.service_name},
                    "values": values,
                }
                for lvl, values in batches.items()
            ]
            payload = json.dumps({"streams": streams}).encode("utf-8")
            req = urllib.request.Request(
                self.endpoint,
                data=payload,
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            try:
                with urllib.request.urlopen(req, timeout=3):
                    pass
            except Exception:
                pass


def setup_logging(service_name: str) -> logging.Logger:
    """Configure a structured stdout JSON logger (plus optional Loki HTTP push) for a microservice."""
    logger = logging.getLogger(service_name)
    logger.setLevel(logging.INFO)
    logger.propagate = False

    if not logger.handlers:
        formatter = JSONFormatter()
        service_filter = _ServiceFilter(service_name)

        handler = logging.StreamHandler(sys.stdout)
        handler.setFormatter(formatter)
        handler.addFilter(service_filter)
        logger.addHandler(handler)

        loki_push_url = os.getenv("LOKI_PUSH_URL", "").strip()
        if loki_push_url.startswith(("http://", "https://")):
            loki_handler = _LokiPushHandler(service_name, loki_push_url)
            loki_handler.setFormatter(formatter)
            loki_handler.addFilter(service_filter)
            logger.addHandler(loki_handler)

    return logger