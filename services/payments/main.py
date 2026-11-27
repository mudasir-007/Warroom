from fastapi import FastAPI, HTTPException
from warroom_common import setup_tracing, instrument_app, setup_logging

SERVICE_NAME = "payments"
logger = setup_logging(SERVICE_NAME)
tracer = setup_tracing(SERVICE_NAME)

app = FastAPI(title="Payments Service")
instrument_app(app)

@app.get("/health")
def health():
    return {"status": "ok", "service": SERVICE_NAME}

@app.post("/charge")
async def charge(amount: float, order_id: int):
    with tracer.start_as_current_span("charge_process") as span:
        span.set_attribute("order.id", order_id)
        span.set_attribute("amount", amount)
        
        logger.info(f"Processing charge for order {order_id}, amount {amount}")
        
        if amount <= 0:
            logger.error("Invalid amount")
            raise HTTPException(status_code=400, detail="Invalid amount")
            
        return {"status": "charged", "order_id": order_id, "amount": amount}