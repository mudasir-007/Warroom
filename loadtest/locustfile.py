import os
import random

from locust import HttpUser, between, task

SKUS = [
    ("SKU-LAPTOP", 1299.0),
    ("SKU-MONITOR", 499.0),
    ("SKU-KEYBOARD", 149.0),
]


class WarRoomUser(HttpUser):
    """Simulates steady baseline e-commerce traffic against the API gateway."""

    wait_time = between(0.5, 2.0)
    host = os.getenv("GATEWAY_URL", "http://localhost:8000")

    @task(3)
    def browse_items(self) -> None:
        self.client.get("/items", name="/items")

    @task(2)
    def checkout_order(self) -> None:
        sku, unit_price = random.choice(SKUS)
        quantity = random.randint(1, 2)
        with self.client.post(
            "/checkout",
            json={"sku": sku, "quantity": quantity, "unit_price": unit_price},
            name="/checkout",
            catch_response=True,
        ) as response:
            if response.status_code == 200:
                order_id = response.json().get("order_id")
                if order_id is not None:
                    self.client.get(f"/orders/{order_id}", name="/orders/[id]")
                response.success()
            elif response.status_code == 409:
                # Expected stock depletion during prolonged runs
                response.success()
            else:
                response.failure(f"Unexpected status {response.status_code}")

    @task(1)
    def health_check(self) -> None:
        self.client.get("/health", name="/health")
