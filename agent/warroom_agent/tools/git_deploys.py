import subprocess
from pathlib import Path
from typing import Any

from ..config import get_settings
from .prometheus import sanitize_service_name


def fetch_recent_deploys(service: str, *, limit: int = 5) -> list[dict[str, Any]]:
    """Inspect recent git commits touching the target service directory."""
    safe_service = sanitize_service_name(service)
    settings = get_settings()
    repo_root = Path(settings.repo_path)
    service_path = repo_root / "services" / safe_service
    target_path = str(service_path) if service_path.exists() else "."

    try:
        proc = subprocess.run(
            [
                "git",
                "-c",
                f"safe.directory={repo_root.resolve()}",
                "-C",
                str(repo_root),
                "log",
                f"-n{max(1, min(limit, 20))}",
                "--pretty=format:%H|%ai|%an|%s",
                "--",
                target_path,
            ],
            check=True,
            capture_output=True,
            text=True,
            timeout=5,
        )
    except Exception:
        return []

    commits: list[dict[str, Any]] = []
    for line in proc.stdout.splitlines():
        parts = line.split("|", 3)
        if len(parts) == 4:
            commits.append(
                {
                    "commit": parts[0][:12],
                    "timestamp": parts[1],
                    "author": parts[2],
                    "subject": parts[3],
                }
            )
    return commits
