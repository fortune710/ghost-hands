#!/usr/bin/env python3
"""Stage the exact runtime used by the pointer bundle for LAN or VPS hosting."""
import json
import shutil
import sys
from pathlib import Path

root = Path(__file__).resolve().parent.parent
version = "0.10.35"
package = root / "apps/pointer/node_modules/@mediapipe/tasks-vision"
if not package.exists():
    package = root / "node_modules/@mediapipe/tasks-vision"
installed = json.loads((package / "package.json").read_text())["version"]
if installed != version:
    raise SystemExit(f"Expected MediaPipe {version}; installed {installed}. Update the asset path and pin together.")
if len(sys.argv) != 2:
    raise SystemExit("Usage: python3 tools/prepare-mediapipe-assets.py OUTPUT_DIRECTORY")
output = Path(sys.argv[1]) / version
(output / "wasm").mkdir(parents=True, exist_ok=True)
shutil.copy2(root / "apps/pointer/public/models/hand_landmarker.task", output)
for source in (package / "wasm").glob("vision_wasm_*"):
    if source.suffix in {".wasm", ".js"}:
        shutil.copy2(source, output / "wasm" / source.name)
print(f"MediaPipe {version} assets staged at {output}")
