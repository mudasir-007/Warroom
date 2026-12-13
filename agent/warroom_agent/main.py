import asyncio
from contextlib import asynccontextmanager
from datetime import UTC, datetime
from typing import Any
from uuid import uuid4

from fastapi import FastAPI, HTTPException, Query, Request, WebSocket, WebSocketDisconnect
from fastapi.encoders import jsonable_encoder
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from warroom_common import instrument_app, setup_logging, setup_metrics, setup_tracing

from .config import get_settings
from .graph import run_investigation, stream_investigation
from .llm import get_provider_circuit_status
from .sandbox_api import execute_sandbox_remediation
from .sandbox_api import router as sandbox_router
from .state import IncidentState
from .storage import init_storage_and_seed, load_incidents_from_db, persist_incident_to_db

SERVICE_NAME = "warroom-agent"
logger = setup_logging(SERVICE_NAME)
tracer = setup_tracing(SERVICE_NAME)
settings = get_settings()

_incidents: dict[str, dict[str, Any]] = {}
_ws_clients: set[WebSocket] = set()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    db_ok = await asyncio.to_thread(init_storage_and_seed)
    if db_ok:
        for rec in await asyncio.to_thread(load_incidents_from_db):
            _incidents.setdefault(rec["incident_id"], rec)
        logger.info("Loaded %d persisted incidents from PostgreSQL", len(_incidents))
    yield


app = FastAPI(title="Incident War Room Agent API", lifespan=lifespan)
instrument_app(app)
setup_metrics(app, SERVICE_NAME)
app.include_router(sandbox_router)

allowed_origins = [o.strip() for o in settings.cors_origins.split(",") if o.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type", "Authorization", "X-API-Key"],
)


@app.middleware("http")
async def optional_api_key_middleware(request: Request, call_next):
    configured_key = get_settings().agent_api_key
    if configured_key and request.method == "POST" and request.url.path not in ("/health", "/metrics"):
        header_key = request.headers.get("x-api-key", "")
        auth_header = request.headers.get("authorization", "")
        bearer_key = auth_header[7:].strip() if auth_header.startswith("Bearer ") else ""
        if header_key != configured_key and bearer_key != configured_key:
            return JSONResponse(status_code=401, content={"detail": "Invalid or missing API key"})
    return await call_next(request)


class IncidentTriggerRequest(BaseModel):
    title: str = Field(min_length=3, max_length=200)
    service: str = Field(pattern="^[a-zA-Z0-9_-]{1,64}$")
    severity: str = Field(default="high", pattern="^(critical|high|medium|low)$")
    alert_payload: dict[str, Any] = Field(default_factory=dict)


class RemediationDecisionRequest(BaseModel):
    approved: bool
    operator: str = Field(min_length=1, max_length=64)
    note: str = Field(default="", max_length=500)


async def _broadcast(event: dict[str, Any]) -> None:
    payload = jsonable_encoder(event)
    stale: list[WebSocket] = []
    for ws in list(_ws_clients):
        try:
            await ws.send_json(payload)
        except Exception:
            stale.append(ws)
    for ws in stale:
        _ws_clients.discard(ws)


def _initial_state(incident_id: str, req: IncidentTriggerRequest) -> IncidentState:
    return {
        "incident_id": incident_id,
        "title": req.title,
        "service": req.service,
        "severity": req.severity,
        "alert_payload": req.alert_payload,
        "selected_investigators": [],
        "evidence": [],
        "hypotheses": [],
        "ranked_hypotheses": [],
        "remediation": None,
        "safety_approved": False,
        "safety_violations": [],
        "comms": [],
        "postmortem": "",
        "timeline": [],
    }


def _merge_update(record: dict[str, Any], node_name: str, update: dict[str, Any]) -> None:
    state = record["state"]
    for key, value in update.items():
        if key in {"evidence", "comms", "timeline"} and isinstance(value, list):
            state[key] = list(state.get(key, [])) + value
        else:
            state[key] = value
    record["updated_at"] = datetime.now(UTC).isoformat()
    record["last_node"] = node_name


async def _execute_investigation(incident_id: str, initial_state: IncidentState) -> None:
    record = _incidents[incident_id]
    record["status"] = "investigating"
    await _broadcast({"type": "incident_started", "incident_id": incident_id, "state": record["state"]})

    loop = asyncio.get_running_loop()
    queue: asyncio.Queue[dict[str, Any] | Exception | None] = asyncio.Queue()

    def _run_stream() -> None:
        try:
            for chunk in stream_investigation(initial_state):
                loop.call_soon_threadsafe(queue.put_nowait, chunk)
        except Exception as exc:
            loop.call_soon_threadsafe(queue.put_nowait, exc)
        finally:
            loop.call_soon_threadsafe(queue.put_nowait, None)

    worker = asyncio.create_task(asyncio.to_thread(_run_stream))
    try:
        while True:
            item = await queue.get()
            if item is None:
                break
            if isinstance(item, Exception):
                raise item
            for node_name, update in item.items():
                if isinstance(update, dict):
                    _merge_update(record, node_name, update)
                    await _broadcast(
                        {
                            "type": "node_update",
                            "incident_id": incident_id,
                            "node": node_name,
                            "update": update,
                            "state": record["state"],
                        }
                    )
        await worker
        record["status"] = "awaiting_approval"
        await asyncio.to_thread(persist_incident_to_db, record)
        await _broadcast({"type": "incident_completed", "incident_id": incident_id, "state": record["state"]})
    except Exception as exc:
        await worker
        record["status"] = "error"
        record["error"] = str(exc)
        await asyncio.to_thread(persist_incident_to_db, record)
        logger.error(f"Investigation failed for {incident_id}", exc_info=exc)
        await _broadcast({"type": "incident_error", "incident_id": incident_id, "error": str(exc)})


@app.get("/health")
def health():
    return {
        "status": "ok",
        "service": SERVICE_NAME,
        "environment": get_settings().warroom_env,
        "active_incidents": len(_incidents),
        "llm_providers": get_provider_circuit_status(),
    }


@app.post("/incidents")
async def create_incident(
    payload: IncidentTriggerRequest,
    wait: bool = Query(default=False, description="Block until investigation completes"),
):
    incident_id = f"inc-{uuid4().hex[:8]}"
    initial_state = _initial_state(incident_id, payload)
    record: dict[str, Any] = {
        "incident_id": incident_id,
        "status": "queued",
        "created_at": datetime.now(UTC).isoformat(),
        "updated_at": datetime.now(UTC).isoformat(),
        "remediation_decision": None,
        "execution_result": None,
        "state": dict(initial_state),
    }
    _incidents[incident_id] = record
    await asyncio.to_thread(persist_incident_to_db, record)
    logger.info(f"Triggered investigation {incident_id} for service={payload.service}")

    if wait:
        final_state = await asyncio.to_thread(run_investigation, initial_state)
        record["state"] = dict(final_state)
        record["status"] = "awaiting_approval"
        record["updated_at"] = datetime.now(UTC).isoformat()
        await asyncio.to_thread(persist_incident_to_db, record)
        await _broadcast({"type": "incident_completed", "incident_id": incident_id, "state": record["state"]})
        return jsonable_encoder(record)

    asyncio.create_task(_execute_investigation(incident_id, initial_state))
    return jsonable_encoder(record)


@app.post("/alerts/prometheus")
async def prometheus_alert_webhook(payload: dict[str, Any]):
    """Accept Prometheus Alertmanager webhook payloads and start an investigation."""
    alerts = payload.get("alerts", [])
    if not alerts:
        raise HTTPException(status_code=400, detail="No alerts provided")

    first = alerts[0]
    labels = first.get("labels", {})
    annotations = first.get("annotations", {})
    service = str(labels.get("service") or labels.get("job") or "gateway")
    title = str(annotations.get("summary") or labels.get("alertname") or "Prometheus alert")
    severity = str(labels.get("severity", "high")).lower()
    if severity not in {"critical", "high", "medium", "low"}:
        severity = "high"

    req = IncidentTriggerRequest(
        title=title[:200],
        service=service,
        severity=severity,
        alert_payload={"prometheus_alert": first},
    )
    return await create_incident(req, wait=False)


@app.get("/incidents")
def list_incidents():
    items = sorted(_incidents.values(), key=lambda x: x["created_at"], reverse=True)
    return jsonable_encoder({"incidents": items})


@app.get("/incidents/{incident_id}")
def get_incident(incident_id: str):
    record = _incidents.get(incident_id)
    if not record:
        raise HTTPException(status_code=404, detail="Incident not found")
    return jsonable_encoder(record)


@app.post("/incidents/{incident_id}/remediation/decision")
async def decide_remediation(incident_id: str, decision: RemediationDecisionRequest):
    record = _incidents.get(incident_id)
    if not record:
        raise HTTPException(status_code=404, detail="Incident not found")

    if decision.approved and not record["state"].get("safety_approved", False):
        raise HTTPException(
            status_code=409,
            detail="Cannot approve remediation blocked by safety policy.",
        )

    execution_result = None
    if decision.approved:
        remediation = record["state"].get("remediation")
        action_text = remediation.get("action", "") if isinstance(remediation, dict) else getattr(remediation, "action", "")
        service_name = str(record["state"].get("service", "gateway"))
        execution_result = await execute_sandbox_remediation(service_name, str(action_text))

    record["remediation_decision"] = {
        "approved": decision.approved,
        "operator": decision.operator,
        "note": decision.note,
        "decided_at": datetime.now(UTC).isoformat(),
    }
    record["execution_result"] = execution_result
    record["status"] = "resolved" if decision.approved else "remediation_rejected"
    record["updated_at"] = datetime.now(UTC).isoformat()
    await asyncio.to_thread(persist_incident_to_db, record)
    await _broadcast(
        {
            "type": "remediation_decision",
            "incident_id": incident_id,
            "decision": record["remediation_decision"],
            "execution_result": execution_result,
            "status": record["status"],
        }
    )
    return jsonable_encoder(record)


@app.websocket("/ws/incidents")
async def incidents_websocket(websocket: WebSocket):
    origin = websocket.headers.get("origin")
    if origin and origin not in allowed_origins:
        logger.warning(f"Rejected WebSocket connection from untrusted origin={origin}")
        await websocket.close(code=1008)
        return

    await websocket.accept()
    _ws_clients.add(websocket)
    try:
        await websocket.send_json(
            jsonable_encoder({"type": "snapshot", "incidents": list(_incidents.values())})
        )
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        _ws_clients.discard(websocket)
    except Exception:
        _ws_clients.discard(websocket)
