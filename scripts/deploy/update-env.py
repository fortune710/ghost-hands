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
assignment = re.compile(r"^[ \t]*(?:export[ \t]+)?([A-Za-z_][A-Za-z0-9_]*)[ \t]*=[ \t]*(.*)$")
lines = []
quote = None
remove = False
for line in existing.splitlines(keepends=True):
    content = line.rstrip("\r\n")
    if quote is None:
        match = assignment.match(content)
        remove = bool(match and match.group(1) in expected)
        value = match.group(2) if match else ""
        if value.startswith(("'", '\"')):
            quote = value[0]
            content = value[1:]
        else:
            content = ""
    if not remove:
        lines.append(line)
    if quote is not None:
        escaped = False
        for char in content:
            if escaped:
                escaped = False
            elif char == "\\":
                escaped = True
            elif char == quote:
                quote = None
                break
if quote is not None:
    raise SystemExit("Unterminated quoted value in existing environment")
if lines and not lines[-1].endswith(("\n", "\r")):
    lines[-1] += "\n"
lines.extend(f"{key}={json.dumps(value)}\n" for key, value in expected.items())
fd, temporary = tempfile.mkstemp(prefix=".ghosthands-env-", dir=env_path.parent)
try:
    os.fchmod(fd, 0o600)
    with os.fdopen(fd, "w") as out:
        out.write("".join(lines))
    os.replace(temporary, env_path)
finally:
    if os.path.exists(temporary):
        os.unlink(temporary)
