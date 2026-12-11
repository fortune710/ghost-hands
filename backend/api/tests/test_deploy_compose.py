"""Check the production override without touching the user's environment."""

import json
import os
import shutil
import subprocess
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parents[3]


@pytest.mark.skipif(shutil.which("docker") is None, reason="Docker Compose not installed")
def test_production_deployment_forces_stun_only(tmp_path: Path) -> None:
    deploy = tmp_path / "backend/api/deploy"
    deploy.mkdir(parents=True)
    shutil.copyfile(REPO / "compose.production.yaml", tmp_path / "compose.production.yaml")
    shutil.copyfile(
        REPO / "backend/api/deploy/compose.no-turn.yaml", deploy / "compose.no-turn.yaml"
    )
    (tmp_path / ".env").write_text(
        "GH_TURN_PROVIDER=cloudflare\nGH_CLOUDFLARE_TURN_KEY_SECRET=example\n"
    )
    env = {k: v for k, v in os.environ.items() if not k.startswith(("GH_", "COMPOSE_"))}
    result = subprocess.run(
        [
            "docker",
            "compose",
            "-f",
            "compose.production.yaml",
            "-f",
            "backend/api/deploy/compose.no-turn.yaml",
            "config",
            "--format",
            "json",
        ],
        cwd=tmp_path,
        env=env,
        capture_output=True,
        text=True,
        check=True,
    )
    config = json.loads(result.stdout)
    assert config["services"]["backend"]["environment"]["GH_TURN_PROVIDER"] == "none"
    assert all(port["host_ip"] == "127.0.0.1" for port in config["services"]["nginx"]["ports"])

    assets = next(
        volume
        for volume in config["services"]["nginx"]["volumes"]
        if volume["target"] == "/srv/mediapipe"
    )
    assert assets["source"] == str(tmp_path / "mediapipe")
    assert assets["read_only"] is True
