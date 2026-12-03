import importlib.util
from pathlib import Path
from unittest.mock import AsyncMock, MagicMock, patch

from fastapi.testclient import TestClient


def _load_service_module(service_name: str):
    path = Path(__file__).resolve().parents[1] / service_name / "main.py"
    spec = importlib.util.spec_from_file_location(f"service_{service_name}", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_gateway_security_headers_and_checkout_validation():
    gateway = _load_service_module("gateway")
    client = TestClient(gateway.app)

    res = client.post("/checkout", json={"sku": "SKU-LAPTOP", "quantity": 0, "unit_price": 10.0})
    assert res.status_code == 422
    assert res.headers["X-Content-Type-Options"] == "nosniff"
    assert res.headers["X-Frame-Options"] == "DENY"


def test_payments_fault_gate_outside_local(monkeypatch):
    payments = _load_service_module("payments")
    monkeypatch.setenv("WARROOM_ENV", "production")
    client = TestClient(payments.app)

    res = client.post("/_fault", json={"error_rate": 0.5, "latency_ms": 0})
    assert res.status_code == 403


def test_orders_compensates_inventory_on_payment_failure():
    orders = _load_service_module("orders")
    client = TestClient(orders.app)

    mock_conn = MagicMock()
    mock_cursor = MagicMock()
    mock_cursor.fetchone.return_value = {"id": 101}
    mock_conn.cursor.return_value.__enter__.return_value = mock_cursor

    inv_ok = MagicMock(status_code=200, json=lambda: {"sku": "SKU-LAPTOP", "remaining_stock": 9})
    pay_fail = MagicMock(status_code=500, json=lambda: {"detail": "processor down"})
    rel_ok = MagicMock(status_code=200, json=lambda: {"sku": "SKU-LAPTOP", "remaining_stock": 10})

    mock_http = AsyncMock()
    mock_http.post.side_effect = [inv_ok, pay_fail, rel_ok]
    mock_http.__aenter__.return_value = mock_http

    with (
        patch.object(orders, "get_connection") as mock_get_conn,
        patch.object(orders.httpx, "AsyncClient", return_value=mock_http),
    ):
        mock_get_conn.return_value.__enter__.return_value = mock_conn
        res = client.post(
            "/orders",
            json={"sku": "SKU-LAPTOP", "quantity": 1, "unit_price": 999.0},
        )

    assert res.status_code == 502
    assert mock_http.post.call_count == 3
    assert mock_http.post.call_args_list[2].args[0].endswith("/release")
