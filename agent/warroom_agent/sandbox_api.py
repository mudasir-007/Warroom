import asyncio
import time
from datetime import UTC, datetime
from typing import Any, Literal

import httpx
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from .config import get_settings
from .llm import get_provider_circuit_status

router = APIRouter(prefix="/sandbox", tags=["sandbox"])


class TrafficRequest(BaseModel):
    count: int = Field(default=6, ge=1, le=30)
    sku: str = Field(default="SKU-LAPTOP", pattern=r"^SKU-[A-Z0-9_-]{1,32}$")
    quantity: int = Field(default=1, ge=1, le=10)
    unit_price: float = Field(default=1299.0, gt=0, le=100000.0)


class SandboxFaultRequest(BaseModel):
    scenario: Literal["bad_deploy", "db_lock", "memory_leak", "reset"]
    generate_traffic: bool = True
    traffic_count: int = Field(default=6, ge=1, le=20)
    trigger_investigation: bool = False


async def _probe_http(client: httpx.AsyncClient, url: str) -> dict[str, Any]:
    started = time.monotonic()
    try:
        res = await client.get(url)
        latency_ms = round((time.monotonic() - started) * 1000.0, 1)
        return {
            "status": "ok" if res.status_code < 400 else "degraded",
            "http_status": res.status_code,
            "latency_ms": latency_ms,
        }
    except Exception as exc:
        return {
            "status": "unreachable",
            "http_status": None,
            "latency_ms": None,
            "error": str(exc)[:120],
        }


def _check_postgres_status() -> dict[str, Any]:
    settings = get_settings()
    try:
        import psycopg

        with psycopg.connect(settings.database_url, connect_timeout=2) as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT 1")
                cur.fetchone()
        return {"status": "ok"}
    except Exception as exc:
        return {"status": "unreachable", "error": str(exc)[:120]}


async def run_traffic_burst(req: TrafficRequest) -> dict[str, Any]:
    """Send real requests through the gateway microservice to generate telemetry."""
    settings = get_settings()
    gateway = settings.gateway_url.rstrip("/")
    succeeded = 0
    failed = 0
    latencies: list[float] = []
    errors: list[str] = []

    async with httpx.AsyncClient(timeout=8.0) as client:
        for idx in range(req.count):
            started = time.monotonic()
            try:
                if idx % 3 == 0:
                    res = await client.get(f"{gateway}/items")
                else:
                    res = await client.post(
                        f"{gateway}/checkout",
                        json={
                            "sku": req.sku,
                            "quantity": req.quantity,
                            "unit_price": req.unit_price,
                        },
                    )
                latencies.append((time.monotonic() - started) * 1000.0)
                if res.status_code < 400:
                    succeeded += 1
                else:
                    failed += 1
                    errors.append(f"HTTP {res.status_code}: {res.text[:120]}")
            except Exception as exc:
                latencies.append((time.monotonic() - started) * 1000.0)
                failed += 1
                errors.append(str(exc)[:120])

    avg_ms = round(sum(latencies) / len(latencies), 1) if latencies else 0.0
    return {
        "total": req.count,
        "succeeded": succeeded,
        "failed": failed,
        "avg_latency_ms": avg_ms,
        "sample_errors": errors[:5],
    }


def _assert_sandbox_enabled() -> None:
    settings = get_settings()
    if settings.warroom_env != "local":
        raise HTTPException(
            status_code=403,
            detail="Sandbox fault injection is restricted to WARROOM_ENV=local",
        )


async def execute_sandbox_remediation(service: str, action: str) -> dict[str, Any]:
    """Execute safe sandbox remediation reset when approved in local sandbox mode."""
    settings = get_settings()
    if settings.warroom_env != "local":
        return {
            "executed": False,
            "mode": settings.warroom_env,
            "message": "Approved for operator execution (automatic sandbox execution disabled outside local mode).",
        }

    payments = settings.payments_url.rstrip("/")
    inventory = settings.inventory_url.rstrip("/")
    actions_taken: list[str] = []
    async with httpx.AsyncClient(timeout=4.0) as client:
        if service in {"payments", "orders", "gateway"} or "rollback" in action.lower():
            try:
                res = await client.post(f"{payments}/_fault", json={"error_rate": 0.0, "latency_ms": 0.0})
                if res.status_code < 400:
                    actions_taken.append("Reset payments fault hook (error_rate=0, latency_ms=0)")
            except Exception:
                pass
        if service in {"inventory", "orders"} or any(k in action.lower() for k in ("restart", "lock", "kill_query")):
            try:
                res = await client.post(f"{inventory}/_fault", json={"mode": "reset"})
                if res.status_code < 400:
                    actions_taken.append("Reset inventory fault hook & freed retained memory chunks")
            except Exception:
                pass

    return {
        "executed": bool(actions_taken),
        "actions_taken": actions_taken,
        "verified_at": datetime.now(UTC).isoformat(),
    }


@router.get("/status")
async def sandbox_status():
    """Return live health of sandbox microservices, observability stack, inventory, and LLM circuits."""
    settings = get_settings()
    async with httpx.AsyncClient(timeout=2.0) as client:
        probes = await asyncio.gather(
            _probe_http(client, f"{settings.gateway_url.rstrip('/')}/health"),
            _probe_http(client, f"{settings.orders_url.rstrip('/')}/health"),
            _probe_http(client, f"{settings.inventory_url.rstrip('/')}/health"),
            _probe_http(client, f"{settings.payments_url.rstrip('/')}/health"),
            _probe_http(client, f"{settings.prometheus_url.rstrip('/')}/-/healthy"),
            _probe_http(client, f"{settings.loki_url.rstrip('/')}/ready"),
            _probe_http(client, f"{settings.jaeger_url.rstrip('/')}/"),
        )

        items: list[dict[str, Any]] = []
        try:
            inv_res = await client.get(f"{settings.gateway_url.rstrip('/')}/items")
            if inv_res.status_code == 200:
                items = inv_res.json().get("items", [])
        except Exception:
            items = []

    pg_status = await asyncio.to_thread(_check_postgres_status)

    return {
        "environment": settings.warroom_env,
        "services": {
            "gateway": probes[0],
            "orders": probes[1],
            "inventory": probes[2],
            "payments": probes[3],
        },
        "observability": {
            "postgres": pg_status,
            "prometheus": probes[4],
            "loki": probes[5],
            "jaeger": probes[6],
        },
        "inventory": items,
        "llm_providers": get_provider_circuit_status(),
    }


@router.post("/traffic")
async def generate_traffic(req: TrafficRequest):
    """Send live checkout/item requests through the sandbox gateway."""
    _assert_sandbox_enabled()
    return await run_traffic_burst(req)


@router.post("/fault")
async def trigger_fault(req: SandboxFaultRequest):
    """Inject or reset a real fault on the sandbox microservices and optionally trigger live investigation."""
    _assert_sandbox_enabled()
    settings = get_settings()
    payments = settings.payments_url.rstrip("/")
    inventory = settings.inventory_url.rstrip("/")

    scenario_meta: dict[str, dict[str, Any]] = {
        "bad_deploy": {
            "service": "payments",
            "title": "Live fault: Payments 5xx spike & latency regression",
            "severity": "critical",
            "target_url": f"{payments}/_fault",
            "payload": {"error_rate": 0.8, "latency_ms": 850.0},
        },
        "db_lock": {
            "service": "inventory",
            "title": "Live fault: Inventory PostgreSQL row lock contention",
            "severity": "critical",
            "target_url": f"{inventory}/_fault",
            "payload": {"mode": "db_lock", "sku": "SKU-LAPTOP", "duration_seconds": 25.0},
        },
        "memory_leak": {
            "service": "inventory",
            "title": "Live fault: Inventory RSS memory leak saturation",
            "severity": "high",
            "target_url": f"{inventory}/_fault",
            "payload": {"mode": "memory_leak", "megabytes": 160},
        },
    }

    async with httpx.AsyncClient(timeout=5.0) as client:
        if req.scenario == "reset":
            for url, body in (
                (f"{payments}/_fault", {"error_rate": 0.0, "latency_ms": 0.0}),
                (f"{inventory}/_fault", {"mode": "reset"}),
            ):
                try:
                    await client.post(url, json=body)
                except Exception as exc:
                    raise HTTPException(status_code=503, detail=f"Failed resetting sandbox fault: {exc}") from exc
            return {"scenario": "reset", "status": "cleared"}

        meta = scenario_meta[req.scenario]
        try:
            res = await client.post(meta["target_url"], json=meta["payload"])
            res.raise_for_status()
            fault_response = res.json()
        except Exception as exc:
            raise HTTPException(status_code=503, detail=f"Sandbox fault injection failed: {exc}") from exc

    traffic_result = None
    if req.generate_traffic:
        traffic_result = await run_traffic_burst(TrafficRequest(count=req.traffic_count))

    triggered_incident = None
    if req.trigger_investigation:
        from .main import IncidentTriggerRequest, create_incident

        incident_req = IncidentTriggerRequest(
            title=meta["title"],
            service=meta["service"],
            severity=meta["severity"],
            alert_payload={},
        )
        triggered_incident = await create_incident(incident_req, wait=False)

    return {
        "scenario": req.scenario,
        "fault_response": fault_response,
        "traffic": traffic_result,
        "incident": triggered_incident,
    }
