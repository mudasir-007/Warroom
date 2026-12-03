import argparse
import json
import os
import subprocess
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import httpx
import yaml
from pydantic import BaseModel, Field

SCENARIOS_DIR = Path(__file__).resolve().parents[1] / "scenarios"
ALLOWED_HOSTS = {"localhost", "127.0.0.1", "payments", "inventory", "orders", "gateway"}


class ScenarioConfig(BaseModel):
    name: str
    service: str = Field(pattern="^(payments|inventory|orders|gateway)$")
    severity: str = "high"
    description: str
    endpoint: str = "/_fault"
    duration_seconds: int = Field(gt=0, le=300, default=60)
    payload: dict[str, Any]
    reset_payload: dict[str, Any]
    expected_signals: list[str] = []


def assert_safe_environment(target_url: str | None = None) -> None:
    """Fail closed unless running strictly in a local sandbox environment."""
    env = os.getenv("WARROOM_ENV", "").strip().lower()
    if env != "local":
        raise RuntimeError(
            "Refusing to run fault injector: WARROOM_ENV must be set to 'local'."
        )

    if target_url:
        parsed = urlparse(target_url)
        if parsed.hostname not in ALLOWED_HOSTS:
            raise RuntimeError(
                f"Refusing to target non-local host '{parsed.hostname}'. "
                f"Allowed hosts: {sorted(ALLOWED_HOSTS)}"
            )


def list_scenarios() -> list[str]:
    """Return available scenario names from fault_injector/scenarios/."""
    return sorted(p.stem for p in SCENARIOS_DIR.glob("*.yaml"))


def load_scenario(name: str) -> ScenarioConfig:
    """Load and validate a fault scenario YAML file."""
    path = SCENARIOS_DIR / f"{name}.yaml"
    if not path.exists():
        raise FileNotFoundError(f"Scenario '{name}' not found at {path}")
    data = yaml.safe_load(path.read_text())
    return ScenarioConfig.model_validate(data)


def _resolve_base_url(service: str) -> str:
    env_key = f"{service.upper()}_URL"
    return os.getenv(env_key, f"http://{service}:8000").rstrip("/")


def apply_scenario(
    scenario: ScenarioConfig,
    *,
    reset: bool = False,
    via_docker: bool = False,
) -> dict[str, Any]:
    """Apply or reset a fault scenario against a local War Room microservice."""
    body = scenario.reset_payload if reset else scenario.payload

    if via_docker:
        assert_safe_environment()
        inline_script = (
            "import json, urllib.request; "
            f"req = urllib.request.Request('http://localhost:8000{scenario.endpoint}', "
            f"data=json.dumps({json.dumps(body)}).encode(), "
            "headers={'Content-Type': 'application/json'}, method='POST'); "
            "print(urllib.request.urlopen(req, timeout=10).read().decode())"
        )
        proc = subprocess.run(
            ["docker", "compose", "exec", "-T", scenario.service, "python", "-c", inline_script],
            check=True,
            capture_output=True,
            text=True,
        )
        return json.loads(proc.stdout.strip())

    base_url = _resolve_base_url(scenario.service)
    url = f"{base_url}{scenario.endpoint}"
    assert_safe_environment(url)
    response = httpx.post(url, json=body, timeout=10.0)
    response.raise_for_status()
    return response.json()


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="warroom-fault",
        description="Controlled local fault injector for Incident War Room.",
    )
    parser.add_argument("--list", action="store_true", help="List available scenarios")
    parser.add_argument("--scenario", help="Scenario name (e.g. bad_deploy, db_lock, memory_leak)")
    parser.add_argument("--reset", action="store_true", help="Reset fault state for the scenario")
    parser.add_argument(
        "--via-docker",
        action="store_true",
        help="Execute inside the target Docker Compose service container",
    )
    args = parser.parse_args(argv)

    if args.list:
        for name in list_scenarios():
            print(name)
        return 0

    if not args.scenario:
        parser.error("Provide --scenario <name> or --list")

    scenario = load_scenario(args.scenario)
    result = apply_scenario(scenario, reset=args.reset, via_docker=args.via_docker)
    action = "reset" if args.reset else "injected"
    print(json.dumps({"action": action, "scenario": scenario.name, "result": result}, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
