import importlib.util
from pathlib import Path
from unittest.mock import MagicMock, patch

import pytest

_CLI_PATH = Path(__file__).resolve().parents[1] / "warroom_faults" / "cli.py"
_SPEC = importlib.util.spec_from_file_location("warroom_faults_cli", _CLI_PATH)
cli = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(cli)


def test_all_scenarios_validate():
    names = cli.list_scenarios()
    assert set(names) == {"bad_deploy", "db_lock", "memory_leak"}
    for name in names:
        cfg = cli.load_scenario(name)
        assert cfg.name == name
        assert cfg.endpoint == "/_fault"


def test_refuses_non_local_environment(monkeypatch):
    monkeypatch.setenv("WARROOM_ENV", "production")
    with pytest.raises(RuntimeError, match="WARROOM_ENV must be set to 'local'"):
        cli.assert_safe_environment("http://payments:8000/_fault")


def test_refuses_non_allowlisted_host(monkeypatch):
    monkeypatch.setenv("WARROOM_ENV", "local")
    with pytest.raises(RuntimeError, match="non-local host"):
        cli.assert_safe_environment("https://api.example.com/_fault")


def test_apply_scenario_posts_expected_payload(monkeypatch):
    monkeypatch.setenv("WARROOM_ENV", "local")
    scenario = cli.load_scenario("bad_deploy")
    mock_res = MagicMock()
    mock_res.json.return_value = {"service": "payments", "error_rate": 0.75}

    with patch.object(cli.httpx, "post", return_value=mock_res) as mock_post:
        result = cli.apply_scenario(scenario)

    assert result["error_rate"] == 0.75
    mock_post.assert_called_once_with(
        "http://payments:8000/_fault",
        json=scenario.payload,
        timeout=10.0,
    )
