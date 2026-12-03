import asyncio
import os
import random

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field
from warroom_common import (
    check_db_health,
    get_connection,
    instrument_app,
    setup_logging,
    setup_metrics,
    setup_tracing,
)

SERVICE_NAME = "payments"
logger = setup_logging(SERVICE_NAME)
tracer = setup_tracing(SERVICE_NAME)

app = FastAPI(title="Payments Service")
instrument_app(app)
setup_metrics(app, SERVICE_NAME)

_fault_state: dict[str, float] = {
    "error_rate": float(os.getenv("SIMULATE_ERROR_RATE", "0.0")),
    "latency_ms": float(os.getenv("SIMULATE_LATENCY_MS", "0.0")),
}


class ChargeRequest(BaseModel):
    order_id: int = Field(gt=0)
    amount: float = Field(gt=0)


class FaultConfig(BaseModel):
    error_rate: float = Field(ge=0.0, le=1.0, default=0.0)
    latency_ms: float = Field(ge=0.0, le=30000.0, default=0.0)


@app.get("/health")
def health():
    try:
        check_db_health()
    except Exception as exc:
        logger.error("Database healthcheck failed", exc_info=exc)
        raise HTTPException(status_code=503, detail="database_unavailable") from exc
    return {"status": "ok", "service": SERVICE_NAME}


@app.post("/charge")
async def charge(payload: ChargeRequest):
    with tracer.start_as_current_span("charge_process") as span:
        span.set_attribute("order.id", payload.order_id)
        span.set_attribute("amount", payload.amount)

        if _fault_state["latency_ms"] > 0:
            await asyncio.sleep(_fault_state["latency_ms"] / 1000.0)

        if _fault_state["error_rate"] > 0 and random.random() < _fault_state["error_rate"]:
            logger.error(f"Simulated payment gateway failure for order {payload.order_id}")
            raise HTTPException(status_code=500, detail="Upstream payment processor failure")

        logger.info(
            f"Processing charge for order {payload.order_id}, amount {payload.amount:.2f}"
        )

        try:
            with get_connection() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        INSERT INTO payments (order_id, status, amount)
                        VALUES (%s, %s, %s)
                        RETURNING id, order_id, status, amount
                        """,
                        (payload.order_id, "charged", payload.amount),
                    )
                    row = cur.fetchone()
                conn.commit()
        except Exception as exc:
            logger.error(f"Failed to persist charge for order {payload.order_id}", exc_info=exc)
            raise HTTPException(status_code=500, detail="Payment persistence error") from exc

        return {
            "payment_id": row["id"],
            "status": row["status"],
            "order_id": row["order_id"],
            "amount": float(row["amount"]),
        }


@app.post("/_fault")
def configure_fault(config: FaultConfig):
    """Configure deterministic fault behavior in local/sandbox mode only."""
    if os.getenv("WARROOM_ENV", "local") != "local":
        raise HTTPException(status_code=403, detail="Fault injection disabled outside local env")

    _fault_state["error_rate"] = config.error_rate
    _fault_state["latency_ms"] = config.latency_ms
    logger.warning(
        f"Fault state updated: error_rate={config.error_rate}, latency_ms={config.latency_ms}"
    )
    return {"service": SERVICE_NAME, **_fault_state}