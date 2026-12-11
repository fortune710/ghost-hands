# Ghost Hands M2 deploy runbook

For the standalone production stack behind the shared HAProxy, use
[production-ingress-turn.md](./production-ingress-turn.md). The Compose and
host-NGINX instructions below describe the legacy standalone deployment and do
not configure the shared HAProxy handoff.

Pointer on **Vercel**, API on **Fortune's VPS** behind the shared nginx ingress. This document covers staging + production. Do **not** deploy from a cloud agent VM — there is no VPS access here.

## Hosts

| Env | Pointer | API |
|---|---|---|
| local | `http://localhost:5173` | `http://localhost:8000` |
| staging | `https://staging.ghosthands.fortunealebiosu.dev` | same API host or staging upstream as configured |
| prod | `https://ghosthands.fortunealebiosu.dev` | `https://ghosthandsapi.fortunealebiosu.dev` |

Vercel project **Root Directory**: `apps/pointer`.

## Environment variables

### Backend (`backend/api`, prefix `GH_`)

| Variable | Required | Notes |
|---|---|---|
| `GH_ENV` | yes | `local` / `staging` / `prod` |
| `GH_HOST` | no | default `0.0.0.0` |
| `GH_PORT` | no | default `8000` |
| `GH_PUBLIC_API_URL` | yes | e.g. `https://ghosthandsapi.fortunealebiosu.dev` |
| `GH_POINTER_BASE_URL` | yes | e.g. `https://ghosthands.fortunealebiosu.dev` |
| `GH_JOIN_BASE_URL` | yes | join link base (usually same as pointer base) |
| `GH_SESSION_UNUSED_TTL_S` | no | default `600` (10 min) |
| `GH_SESSION_MAX_TTL_S` | no | default `7200` (2 h) |
| `GH_MAX_POINTERS` | no | default `1` |
| `GH_AUTO_ADMIT_DEFAULT` | no | default `true` |
| `GH_STUN_URLS` | no | comma-separated; default Cloudflare STUN |
| `GH_TURN_URLS` | prod | comma-separated `turn:` / `turns:` URLs (UDP + TCP + TLS/443) |
| `GH_TURN_SECRET` | with TURN | shared secret for time-limited HMAC credentials (TTL 1 h) |
| `GH_CORS_ORIGINS` | yes | comma-separated origins (prod + staging pointer URLs) |
| `GH_SERVE_POINTER_STATIC` | no | `true` only for `just serve` LAN mode |
| `GH_POINTER_STATIC_DIR` | with static | path to `apps/pointer/dist` |

### Pointer (Vercel / Vite)

| Variable | Required | Notes |
|---|---|---|
| `VITE_API_BASE_URL` | yes | `https://ghosthandsapi.fortunealebiosu.dev` |
| `VITE_WS_BASE_URL` | yes | `wss://ghosthandsapi.fortunealebiosu.dev` |
| `VITE_POINTER_BASE_URL` | optional | defaults to current origin |

### Desktop (build-time)

Same `VITE_API_BASE_URL` / `VITE_WS_BASE_URL` / `VITE_POINTER_BASE_URL` as in `apps/desktop`.

## VPS API deploy (Docker Compose)

1. Clone the monorepo on the VPS (or sync a release tag) to `/opt/ghost-hands`.
2. Configure the repository-root environment file:
   ```bash
   cp /opt/ghost-hands/.env.example /opt/ghost-hands/.env
   # edit /opt/ghost-hands/.env: GH_TURN_*, GH_CORS_ORIGINS, URLs
   ```
3. Build and start:
   ```bash
   cd /opt/ghost-hands
   docker compose -f backend/api/docker-compose.yml up -d --build
   curl -fsS http://127.0.0.1:8000/healthz
   ```
4. Install nginx rule from `backend/api/deploy/nginx-ghosthands.conf` into the shared ingress (ensure `map $http_upgrade $connection_upgrade` exists). TLS certs stay on the shared ingress.
5. Reload nginx: `sudo nginx -t && sudo systemctl reload nginx`.
6. Verify: `curl -fsS https://ghosthandsapi.fortunealebiosu.dev/healthz` and `/metrics`.

### MediaPipe assets and Cloudflare cache

The pointer app loads the model and runtime from the API origin at
`/mediapipe/0.10.35/`. From a checkout with `bun install` completed, stage the
assets for nginx (the output must be readable by nginx):

```bash
python3 tools/prepare-mediapipe-assets.py /tmp/ghost-hands-mediapipe
sudo mkdir -p /opt/ghost-hands/mediapipe
test ! -e /opt/ghost-hands/mediapipe/0.10.35 && sudo cp -R /tmp/ghost-hands-mediapipe/0.10.35 /opt/ghost-hands/mediapipe/
```

Merge the `/mediapipe/` location in the nginx template into the API server and
reload nginx after `nginx -t`. The API DNS record must be Cloudflare **Proxied**.
Create a Cloudflare Cache Rule matching hostname
`ghosthandsapi.fortunealebiosu.dev` and URI path starts with `/mediapipe/`,
set eligibility to cache, and respect the origin cache headers. Do not cache
`/api/`, `/ws/`, or session responses. The public assets allow cross-origin GETs;
they contain no user data. The pointer CSP permits the API hostname in both
`connect-src` and `script-src` (MediaPipe dynamically loads its WASM loader).

After deployment, request each file twice and check `CF-Cache-Status: HIT`:

```bash
curl -sSI https://ghosthandsapi.fortunealebiosu.dev/mediapipe/0.10.35/wasm/vision_wasm_internal.wasm
curl -sSI https://ghosthandsapi.fortunealebiosu.dev/mediapipe/0.10.35/hand_landmarker.task
```

Check browser developer tools for successful WASM and model requests and verify
the camera preview. Cache availability may differ by edge location. Never replace
an immutable version path: when updating the package or model, update the path,
staging script and pointer together, then deploy assets before the pointer build.

### Alternative: systemd (no Docker)

See `backend/api/deploy/ghosthands-api.service`. Use a single uvicorn worker — the MVP store is in-memory.

## Optional coturn

If not using Cloudflare TURN, use `backend/api/deploy/coturn.conf.template`. Set `GH_TURN_SECRET` to the same `static-auth-secret` and list UDP/TCP/`turns:443` in `GH_TURN_URLS`.

## Vercel pointer (staging + prod)

1. Import the GitHub repo; set **Root Directory** to `apps/pointer`.
2. Framework: Vite. Build: `bun run build` (or `npm run build` if Bun unavailable on Vercel — prefer enabling Bun).
3. Staging project/domain: `staging.ghosthands.fortunealebiosu.dev` with env pointing at the API. You can copy headers from `vercel.staging.json` into the project’s `vercel.json` for staging deploys.
4. Production domain: `ghosthands.fortunealebiosu.dev`.
5. Set `VITE_API_BASE_URL` and `VITE_WS_BASE_URL` per environment, then redeploy.

## Local verification (no VPS)

```bash
just setup
just codegen-check
just lint
just test
# API
(cd backend/api && uv run uvicorn app.main:app --port 8000) &
# Pointer
(cd apps/pointer && bun run dev)
# Smoke: open /dev/host and /join/<code> in two browser tabs on loopback
```

## Manual network tests (post-deploy)

See [latency-and-network-tests.md](./latency-and-network-tests.md) for:

- local p50 pose-to-render (`window.__GH_LATENCY__`)
- two different networks
- TURN-only (UDP blocked)

For the legacy deployment, set `GH_TRUSTED_PROXY_IPS` to the nginx peer IP seen by the API container. Verify the address on the target host; do not assume the production ingress address. Trust only the proxy peers that actually forward requests.
