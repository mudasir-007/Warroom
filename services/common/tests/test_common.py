import json
from datetime import UTC, datetime

from fastapi import FastAPI
from fastapi.testclient import TestClient

from warroom_common import (
    EvidenceCard,
    Hypothesis,
    Remediation,
    setup_logging,
    setup_metrics,
)


def test_models_defaults_and_bounds():
    card = EvidenceCard(
        id="ev-1",
        source="prometheus",
        service="payments",
        timestamp=datetime.now(UTC),
        summary="5xx spike",
        raw_ref="http_requests_total{status='500'}",
    )
    assert card.reliability == 1.0

    hyp = Hypothesis(id="hyp-1", root_cause="DB pool exhaustion")
    assert hyp.confidence == 0.0
    assert hyp.status == "pending"

    rem = Remediation(
        action="Rollback payments to v1.2.3",
        risk="low",
        blast_radius="payments service only",
        rollback_plan="Redeploy v1.2.4",
    )
    assert rem.requires_human_approval is True


def test_structured_logging_outputs_valid_json(capsys):
    logger = setup_logging("test-service")
    logger.info("hello warroom")
    captured = capsys.readouterr()
    payload = json.loads(captured.out.strip())
    assert payload["level"] == "INFO"
    assert payload["message"] == "hello warroom"
    assert payload["service"] == "test-service"
    assert payload["logger"] == "test-service"


def test_metrics_middleware_and_endpoint():
    app = FastAPI()
    setup_metrics(app, "test-service")

    @app.get("/items/{item_id}")
    def read_item(item_id: int):
        return {"item_id": item_id}

    client = TestClient(app)
    res = client.get("/items/42")
    assert res.status_code == 200

    metrics_res = client.get("/metrics")
    assert metrics_res.status_code == 200
    body = metrics_res.text
    assert 'http_requests_total{method="GET",path="/items/{item_id}",service="test-service",status="200"}' in body
    assert 'http_request_duration_seconds_count{method="GET",path="/items/{item_id}",service="test-service"}' in body


def test_loki_push_handler_attaches_when_configured(monkeypatch):
    from warroom_common.logging import _LokiPushHandler, redact_log_text

    monkeypatch.setenv("LOKI_PUSH_URL", "https://loki.example.com")
    logger = setup_logging("loki-test-service")
    assert any(isinstance(h, _LokiPushHandler) for h in logger.handlers)
    assert "[REDACTED]" in redact_log_text("https://x?key=AQ.Ab8RN6Kg1k2oPaqV")
