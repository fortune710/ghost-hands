#!/usr/bin/env bash
set -euo pipefail

deploy_sha="${1:?missing tested revision}"
archive="${2:?missing asset archive}"
config="${3:?missing production configuration}"
[[ "$deploy_sha" =~ ^[0-9a-f]{40}$ ]]
[[ "$archive" =~ ^/tmp/ghosthands-assets-[0-9]+-[0-9]+\.tar$ ]]
[[ "$config" =~ ^/tmp/ghosthands-config-[0-9]+-[0-9]+\.json$ ]]
asset_tmp="$(mktemp -d /tmp/ghosthands-deploy.XXXXXXXX)"
publish_tmp=''
trap 'rm -rf "$asset_tmp"; if [ -n "$publish_tmp" ]; then rm -rf "$publish_tmp"; fi; rm -f "$archive" "$config"' EXIT

cd /root/ghost-hands
test "$(git branch --show-current)" = main
git diff --quiet
git diff --cached --quiet
test -s /etc/letsencrypt/live/ghosthandsapi.fortunealebiosu.dev/fullchain.pem
test -s /etc/letsencrypt/live/ghosthandsapi.fortunealebiosu.dev/privkey.pem
systemctl is-active --quiet haproxy
haproxy -c -f /etc/haproxy/haproxy.cfg
export GIT_TERMINAL_PROMPT=0
git fetch origin main
# Do not deploy a newer untested commit, nor roll back a newer deployment.
test "$(git rev-parse origin/main)" = "$deploy_sha"
git merge-base --is-ancestor HEAD "$deploy_sha"
git merge --ff-only "$deploy_sha"
test "$(git rev-parse HEAD)" = "$deploy_sha"

# Update only managed entries; keep existing VPS configuration and write atomically.
python3 scripts/deploy/update-env.py "$config" .env

tar -xf "$archive" -C "$asset_tmp"
test -s "$asset_tmp/0.10.35/hand_landmarker.task"
test -s "$asset_tmp/0.10.35/wasm/vision_wasm_internal.wasm"
install -d -m 0755 /var/lib/ghosthands/acme /root/ghost-hands/mediapipe
if [ -e /root/ghost-hands/mediapipe/0.10.35 ]; then
  # An immutable version must not be silently replaced with different bytes.
  diff -qr "$asset_tmp/0.10.35" /root/ghost-hands/mediapipe/0.10.35 > /dev/null
else
  publish_tmp="$(mktemp -d /root/ghost-hands/mediapipe/.publish.XXXXXXXX)"
  cp -R "$asset_tmp/0.10.35" "$publish_tmp/0.10.35"
  mv "$publish_tmp/0.10.35" /root/ghost-hands/mediapipe/0.10.35
fi

compose=(docker compose -f compose.production.yaml -f backend/api/deploy/compose.no-turn.yaml)
"${compose[@]}" config --quiet
# Reject localhost defaults or accidental TURN enablement without printing env values.
"${compose[@]}" config --format json | python3 -c '
import json, sys
env = json.load(sys.stdin)["services"]["backend"]["environment"]
expected = {
    "GH_ENV": "production",
    "GH_TURN_PROVIDER": "none",
    "GH_PUBLIC_API_URL": "https://ghosthandsapi.fortunealebiosu.dev",
    "GH_POINTER_BASE_URL": "https://ghosthands.fortunealebiosu.dev",
    "GH_JOIN_BASE_URL": "https://ghosthands.fortunealebiosu.dev",
    "GH_TRUSTED_PROXY_IPS": "172.30.43.2",
}
bad = [key for key, value in expected.items() if env.get(key) != value]
origins = str(env.get("GH_CORS_ORIGINS", "")).split(",")
if "https://ghosthands.fortunealebiosu.dev" not in [origin.strip() for origin in origins]:
    bad.append("GH_CORS_ORIGINS")
if bad:
    sys.exit("Invalid production configuration: " + ", ".join(bad))
'
"${compose[@]}" up -d --build --wait backend
# NGINX copies its active config on startup; recreate it to apply changes.
"${compose[@]}" up -d --force-recreate --no-deps nginx
"${compose[@]}" up -d --wait
"${compose[@]}" exec -T nginx nginx -t
"${compose[@]}" exec -T backend python -c "from urllib.request import urlopen; assert urlopen('http://127.0.0.1:8000/healthz', timeout=5).status == 200"
# Check the Ghost Hands route on the actual shared ingress, including TLS.
health_status="$(curl --fail --silent --show-error --noproxy '*' --connect-timeout 5 --max-time 15 \
  --resolve ghosthandsapi.fortunealebiosu.dev:443:127.0.0.1 \
  --output /dev/null --write-out '%{http_code}' \
  https://ghosthandsapi.fortunealebiosu.dev/healthz)"
test "$health_status" = 200
printf '%s\n' "$deploy_sha" > .git/ghosthands-deployed-revision.next
mv -f .git/ghosthands-deployed-revision.next .git/ghosthands-deployed-revision
