import json
import os
import subprocess
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[3]
SCRIPT = REPO / "scripts/deploy/update-env.py"


def config():
    return {
        "GH_PUBLIC_API_URL": "https://ghosthandsapi.fortunealebiosu.dev",
        "GH_POINTER_BASE_URL": "https://ghosthands.fortunealebiosu.dev",
        "GH_JOIN_BASE_URL": "https://ghosthands.fortunealebiosu.dev",
        "GH_CORS_ORIGINS": "https://ghosthands.fortunealebiosu.dev",
    }


def test_update_preserves_other_settings_and_replaces_duplicates(tmp_path):
    env = tmp_path / ".env"
    env.write_text("GH_OTHER=keep\nGH_PUBLIC_API_URL=old\nexport GH_PUBLIC_API_URL=older\n")
    payload = tmp_path / "config.json"
    payload.write_text(json.dumps(config()))
    subprocess.run([sys.executable, str(SCRIPT), str(payload), str(env)], check=True)
    result = env.read_text()
    assert "GH_OTHER=keep" in result
    assert result.count("GH_PUBLIC_API_URL=") == 1
    assert 'GH_PUBLIC_API_URL="https://ghosthandsapi.fortunealebiosu.dev"' in result
    assert os.stat(env).st_mode & 0o777 == 0o600


def test_invalid_configuration_does_not_replace_environment(tmp_path):
    env = tmp_path / ".env"
    env.write_text("GH_OTHER=keep\n")
    values = config()
    values["GH_CORS_ORIGINS"] = "https://example.com"
    payload = tmp_path / "config.json"
    payload.write_text(json.dumps(values))
    result = subprocess.run(
        [sys.executable, str(SCRIPT), str(payload), str(env)], capture_output=True
    )
    assert result.returncode != 0
    assert env.read_text() == "GH_OTHER=keep\n"
