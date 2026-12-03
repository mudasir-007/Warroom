import os

import httpx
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

SERVICE_NAME = "orders"
logger = setup_logging(SERVICE_NAME)
tracer = setup_tracing(SERVICE_NAME)

app = FastAPI(title="Orders Service")
instrument_app(app)
setup_metrics(app, SERVICE_NAME)

INVENTORY_URL = os.getenv("INVENTORY_URL", "http://inventory:8000")
PAYMENTS_URL = os.getenv("PAYMENTS_URL", "http://payments:8000")


class CreateOrderRequest(BaseModel):
    sku: str = Field(min_length=1, max_length=64)
    quantity: int = Field(gt=0, le=100)
    unit_price: float = Field(gt=0, le=100000.0)


def _update_order_status(order_id: int, status: str) -> None:
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("UPDATE orders SET status = %s WHERE id = %s", (status, order_id))
        conn.commit()


@app.get("/health")
def health():
    try:
        check_db_health()
    except Exception as exc:
        logger.error("Database healthcheck failed", exc_info=exc)
        raise HTTPException(status_code=503, detail="database_unavailable") from exc
    return {"status": "ok", "service": SERVICE_NAME}


@app.get("/orders/{order_id}")
def get_order(order_id: int):
    with get_connection(autocommit=True) as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT id, status, amount, created_at FROM orders WHERE id = %s",
                (order_id,),
            )
            row = cur.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Order not found")
    return {
        "order_id": row["id"],
        "status": row["status"],
        "amount": float(row["amount"]),
        "created_at": row["created_at"],
    }


@app.post("/orders")
async def create_order(payload: CreateOrderRequest):
    total_amount = round(payload.quantity * payload.unit_price, 2)

    with tracer.start_as_current_span("order_create") as span:
        span.set_attribute("order.sku", payload.sku)
        span.set_attribute("order.quantity", payload.quantity)
        span.set_attribute("order.amount", total_amount)

        with get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO orders (status, amount)
                    VALUES (%s, %s)
                    RETURNING id
                    """,
                    ("pending", total_amount),
                )
                order_id = cur.fetchone()["id"]
            conn.commit()

        span.set_attribute("order.id", order_id)
        logger.info(
            f"Created pending order {order_id} for sku={payload.sku} qty={payload.quantity}"
        )

        async with httpx.AsyncClient(timeout=5.0) as client:
            try:
                inv_res = await client.post(
                    f"{INVENTORY_URL}/reserve",
                    json={"sku": payload.sku, "quantity": payload.quantity},
                )
                if inv_res.status_code >= 400:
                    _update_order_status(order_id, "failed")
                    detail = inv_res.json().get("detail", "Inventory reservation failed")
                    raise HTTPException(status_code=inv_res.status_code, detail=detail)
            except HTTPException:
                raise
            except httpx.HTTPError as exc:
                _update_order_status(order_id, "failed")
                logger.error(f"Inventory unreachable for order {order_id}", exc_info=exc)
                raise HTTPException(status_code=503, detail="Inventory unavailable") from exc

            try:
                pay_res = await client.post(
                    f"{PAYMENTS_URL}/charge",
                    json={"order_id": order_id, "amount": total_amount},
                )
                if pay_res.status_code >= 400:
                    raise httpx.HTTPStatusError(
                        "Payment rejected", request=pay_res.request, response=pay_res
                    )
            except Exception as exc:
                logger.error(f"Payment failed for order {order_id}; releasing inventory", exc_info=exc)
                try:
                    await client.post(
                        f"{INVENTORY_URL}/release",
                        json={"sku": payload.sku, "quantity": payload.quantity},
                    )
                except Exception as rel_exc:
                    logger.error(
                        f"Failed to compensate inventory for order {order_id}",
                        exc_info=rel_exc,
                    )
                _update_order_status(order_id, "failed")
                raise HTTPException(status_code=502, detail="Payment processing failed") from exc

        _update_order_status(order_id, "confirmed")
        logger.info(f"Confirmed order {order_id}")
        return {
            "order_id": order_id,
            "status": "confirmed",
            "sku": payload.sku,
            "quantity": payload.quantity,
            "amount": total_amount,
        }
