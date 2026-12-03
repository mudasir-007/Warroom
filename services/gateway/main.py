import os
import time
from collections import defaultdict, deque

import httpx
from fastapi import FastAPI, HTTPException, Request
from pydantic import BaseModel, Field
from warroom_common import instrument_app, setup_logging, setup_metrics, setup_tracing

SERVICE_NAME = "gateway"
logger = setup_logging(SERVICE_NAME)
tracer = setup_tracing(SERVICE_NAME)

app = FastAPI(title="War Room API Gateway")
instrument_app(app)
setup_metrics(app, SERVICE_NAME)

ORDERS_URL = os.getenv("ORDERS_URL", "http://orders:8000")
INVENTORY_URL = os.getenv("INVENTORY_URL", "http://inventory:8000")
PAYMENTS_URL = os.getenv("PAYMENTS_URL", "http://payments:8000")
RATE_LIMIT_RPM = int(os.getenv("RATE_LIMIT_RPM", "600"))

_request_buckets: dict[str, deque[float]] = defaultdict(deque)


class CheckoutRequest(BaseModel):
    sku: str = Field(min_length=1, max_length=64)
    quantity: int = Field(gt=0, le=100)
    unit_price: float = Field(gt=0, le=100000.0)


@app.middleware("http")
async def security_and_rate_limit_middleware(request: Request, call_next):
    if request.url.path not in ("/health", "/metrics") and RATE_LIMIT_RPM > 0:
        client_ip = request.client.host if request.client else "unknown"
        now = time.monotonic()
        bucket = _request_buckets[client_ip]
        while bucket and now - bucket[0] > 60.0:
            bucket.popleft()
        if len(bucket) >= RATE_LIMIT_RPM:
            logger.warning(f"Rate limit exceeded for client={client_ip}")
            raise HTTPException(status_code=429, detail="Rate limit exceeded")
        bucket.append(now)

    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Cache-Control"] = "no-store"
    return response


async def _proxy_json(method: str, url: str, json_body: dict | None = None) -> dict:
    async with httpx.AsyncClient(timeout=10.0) as client:
        try:
            res = await client.request(method, url, json=json_body)
        except httpx.HTTPError as exc:
            logger.error(f"Downstream request error for {url}", exc_info=exc)
            raise HTTPException(status_code=503, detail="Downstream service unavailable") from exc

    if res.status_code >= 400:
        detail = res.json().get("detail", "Downstream error") if res.content else "Downstream error"
        raise HTTPException(status_code=res.status_code, detail=detail)
    return res.json()


@app.get("/health")
async def health():
    targets = {
        "orders": f"{ORDERS_URL}/health",
        "inventory": f"{INVENTORY_URL}/health",
        "payments": f"{PAYMENTS_URL}/health",
    }
    statuses: dict[str, str] = {}
    async with httpx.AsyncClient(timeout=2.0) as client:
        for name, url in targets.items():
            try:
                res = await client.get(url)
                statuses[name] = "ok" if res.status_code == 200 else "unhealthy"
            except Exception:
                statuses[name] = "unreachable"

    overall = "ok" if all(v == "ok" for v in statuses.values()) else "degraded"
    return {"status": overall, "service": SERVICE_NAME, "downstream": statuses}


@app.get("/items")
async def get_items():
    return await _proxy_json("GET", f"{INVENTORY_URL}/items")


@app.post("/checkout")
async def checkout(payload: CheckoutRequest):
    logger.info(f"Gateway checkout sku={payload.sku} qty={payload.quantity}")
    return await _proxy_json("POST", f"{ORDERS_URL}/orders", payload.model_dump())


@app.get("/orders/{order_id}")
async def get_order(order_id: int):
    return await _proxy_json("GET", f"{ORDERS_URL}/orders/{order_id}")
