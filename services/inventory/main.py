import os
import threading
import time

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

SERVICE_NAME = "inventory"
logger = setup_logging(SERVICE_NAME)
tracer = setup_tracing(SERVICE_NAME)

app = FastAPI(title="Inventory Service")
instrument_app(app)
setup_metrics(app, SERVICE_NAME)

_leaked_chunks: list[bytearray] = []


class StockMutationRequest(BaseModel):
    sku: str = Field(min_length=1, max_length=64)
    quantity: int = Field(gt=0, le=1000)


class InventoryFaultRequest(BaseModel):
    mode: str = Field(pattern="^(db_lock|memory_leak|reset)$")
    sku: str = "SKU-LAPTOP"
    duration_seconds: float = Field(ge=1.0, le=120.0, default=15.0)
    megabytes: int = Field(ge=0, le=512, default=32)


def _hold_db_lock(sku: str, duration_seconds: float) -> None:
    try:
        with get_connection(autocommit=False) as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT sku, stock FROM inventory WHERE sku = %s FOR UPDATE", (sku,))
                cur.fetchone()
                logger.warning(f"Holding row lock on {sku} for {duration_seconds}s")
                time.sleep(duration_seconds)
            conn.commit()
    except Exception as exc:
        logger.error("Fault db_lock worker error", exc_info=exc)


@app.get("/health")
def health():
    try:
        check_db_health()
    except Exception as exc:
        logger.error("Database healthcheck failed", exc_info=exc)
        raise HTTPException(status_code=503, detail="database_unavailable") from exc
    return {"status": "ok", "service": SERVICE_NAME}


@app.get("/items")
def list_items():
    with get_connection(autocommit=True) as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT sku, name, stock, updated_at FROM inventory ORDER BY sku")
            rows = cur.fetchall()
    return {"items": rows}


@app.post("/reserve")
def reserve_stock(payload: StockMutationRequest):
    with tracer.start_as_current_span("inventory_reserve") as span:
        span.set_attribute("inventory.sku", payload.sku)
        span.set_attribute("inventory.quantity", payload.quantity)

        with get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT stock FROM inventory WHERE sku = %s", (payload.sku,))
                existing = cur.fetchone()
                if not existing:
                    raise HTTPException(status_code=404, detail=f"Unknown SKU: {payload.sku}")

                cur.execute(
                    """
                    UPDATE inventory
                    SET stock = stock - %s, updated_at = now()
                    WHERE sku = %s AND stock >= %s
                    RETURNING sku, stock
                    """,
                    (payload.quantity, payload.sku, payload.quantity),
                )
                updated = cur.fetchone()
                if not updated:
                    conn.rollback()
                    logger.warning(f"Insufficient stock for {payload.sku}")
                    raise HTTPException(status_code=409, detail="Insufficient inventory")
            conn.commit()

        logger.info(
            f"Reserved {payload.quantity} of {payload.sku}; remaining={updated['stock']}"
        )
        return {"sku": updated["sku"], "remaining_stock": updated["stock"]}


@app.post("/release")
def release_stock(payload: StockMutationRequest):
    with tracer.start_as_current_span("inventory_release") as span:
        span.set_attribute("inventory.sku", payload.sku)
        span.set_attribute("inventory.quantity", payload.quantity)

        with get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    UPDATE inventory
                    SET stock = stock + %s, updated_at = now()
                    WHERE sku = %s
                    RETURNING sku, stock
                    """,
                    (payload.quantity, payload.sku),
                )
                updated = cur.fetchone()
                if not updated:
                    raise HTTPException(status_code=404, detail=f"Unknown SKU: {payload.sku}")
            conn.commit()

        logger.info(f"Released {payload.quantity} of {payload.sku}; stock={updated['stock']}")
        return {"sku": updated["sku"], "remaining_stock": updated["stock"]}


@app.post("/_fault")
def inject_fault(payload: InventoryFaultRequest):
    """Trigger controlled db_lock or memory_leak fault in local/sandbox mode only."""
    if os.getenv("WARROOM_ENV", "local") != "local":
        raise HTTPException(status_code=403, detail="Fault injection disabled outside local env")

    if payload.mode == "db_lock":
        thread = threading.Thread(
            target=_hold_db_lock,
            args=(payload.sku, payload.duration_seconds),
            daemon=True,
        )
        thread.start()
        return {"status": "db_lock_started", "sku": payload.sku, "duration": payload.duration_seconds}

    if payload.mode == "memory_leak":
        _leaked_chunks.append(bytearray(payload.megabytes * 1024 * 1024))
        total_mb = sum(len(chunk) for chunk in _leaked_chunks) // (1024 * 1024)
        logger.warning(f"Simulated memory allocation: total_retained_mb={total_mb}")
        return {"status": "memory_allocated", "retained_mb": total_mb}

    _leaked_chunks.clear()
    return {"status": "reset", "retained_mb": 0}
