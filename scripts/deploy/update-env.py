#!/usr/bin/env python3
"""Apply validated deployment settings without discarding other VPS settings."""
import json
import os
import re
import sys
import tempfile
from pathlib import Path

config_path, env_path = map(Path, sys.argv[1:])
values = json.loads(config_path.read_text())
expected = {
    "GH_PUBLIC_API_URL": "https://ghosthandsapi.fortunealebiosu.dev",
    "GH_POINTER_BASE_URL": "https://ghosthands.fortunealebiosu.dev",
    "GH_JOIN_BASE_URL": "https://ghosthands.fortunealebiosu.dev",
}
if not isinstance(values, dict) or any(values.get(k) != v for k, v in expected.items()):
    raise SystemExit("Invalid production URL configuration")
cors = values.get("GH_CORS_ORIGINS")
if not isinstance(cors, str) or any(c in cors for c in "\r\n\0"):
    raise SystemExit("Invalid CORS configuration")
if expected["GH_POINTER_BASE_URL"] not in [origin.strip() for origin in cors.split(",")]:
    raise SystemExit("Production pointer origin is missing")
expected["GH_CORS_ORIGINS"] = cors
existing = env_path.read_text() if env_path.exists() else ""
managed = re.compile(r"^\s*(?:export\s+)?(" + "|".join(expected) + r")\s*=")
lines = [line for line in existing.splitlines() if not managed.match(line)]
lines.extend(f"{key}={json.dumps(value)}" for key, value in expected.items())
fd, temporary = tempfile.mkstemp(prefix=".ghosthands-env-", dir=env_path.parent)
try:
    os.fchmod(fd, 0o600)
    with os.fdopen(fd, "w") as out:
        out.write("\n".join(lines) + "\n")
    os.replace(temporary, env_path)
finally:
    if os.path.exists(temporary):
        os.unlink(temporary)
