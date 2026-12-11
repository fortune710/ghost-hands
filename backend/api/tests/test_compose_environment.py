"""Verify Compose reads the root environment without accessing real credentials."""

import json
import os
import shutil
import subprocess
from pathlib import Path

import pytest

from app.settings import Settings

REPO = Path(__file__).resolve().parents[3]


def compose_config(root: Path, compose_file: str, cwd: Path) -> dict:
    env = {
        key: value
        for key, value in os.environ.items()
        if not key.startswith(("GH_", "VITE_", "COMPOSE_"))
    }
    result = subprocess.run(
        ["docker", "compose", "-f", str(root / compose_file), "config", "--format", "json"],
        cwd=cwd,
        env=env,
        capture_output=True,
        text=True,
        check=True,
    )
    return json.loads(result.stdout)


@pytest.mark.skipif(shutil.which("docker") is None, reason="Docker Compose not installed")
@pytest.mark.parametrize(
    ("compose_file", "service", "cwd_name"),
    [
        ("backend/api/docker-compose.yml", "api", "backend/api"),
        ("compose.production.yaml", "backend", "."),
    ],
)
def test_compose_reads_optional_root_env_and_falls_back(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, compose_file: str, service: str, cwd_name: str
) -> None:
    (tmp_path / "backend/api").mkdir(parents=True)
    shutil.copyfile(REPO / compose_file, tmp_path / compose_file)
    cwd = tmp_path / cwd_name

    empty_env = compose_config(tmp_path, compose_file, cwd)["services"][service].get(
        "environment", {}
    )
    assert "GH_CLOUDFLARE_TURN_KEY_SECRET" not in empty_env
    if service == "backend":
        assert empty_env["GH_ENV"] == "production"
        assert empty_env["GH_TRUSTED_PROXY_IPS"] == "172.30.43.2"

    for key in list(os.environ):
        if key.startswith("GH_"):
            monkeypatch.delenv(key)
    defaults = Settings(_env_file=None)
    assert defaults.join_base_url == "http://localhost:5173"
    assert defaults.turn_provider == "coturn"
    assert defaults.cloudflare_turn_key_secret == ""

    (tmp_path / ".env").write_text(
        "GH_TURN_PROVIDER=cloudflare\n"
        "GH_CLOUDFLARE_TURN_KEY_ID=testkey\n"
        "GH_CLOUDFLARE_TURN_KEY_SECRET=testsecret\n"
        "GH_TURN_CREDENTIAL_TTL_S=7200\n"
        "GH_ENV=staging\n"
        "GH_TRUSTED_PROXY_IPS=172.30.43.2,127.0.0.1\n"
    )
    resolved = compose_config(tmp_path, compose_file, cwd)["services"][service]["environment"]
    assert resolved["GH_TURN_PROVIDER"] == "cloudflare"
    assert resolved["GH_CLOUDFLARE_TURN_KEY_ID"] == "testkey"
    assert resolved["GH_CLOUDFLARE_TURN_KEY_SECRET"] == "testsecret"
    assert resolved["GH_TURN_CREDENTIAL_TTL_S"] == "7200"
    assert resolved["GH_ENV"] == "staging"
    assert resolved["GH_TRUSTED_PROXY_IPS"] == "172.30.43.2,127.0.0.1"
