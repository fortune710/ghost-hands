# Ghost Hands production ingress and Cloudflare TURN

This stack is independent of Trace and Keepsafe. The root `compose.production.yaml`
starts one API worker and one project NGINX. The in-memory session store requires
exactly one API process; restarting it ends active sessions. The existing
`backend/api/docker-compose.yml` remains the separate local/legacy stack.

## Configuration

Set deployment values in the untracked repository-root `.env` (start from
`.env.example` if needed). Both Compose files load this file; it is optional
for local development. Unset application settings use the defaults in
`backend/api/app/settings.py`, including localhost URLs and STUN-only operation.
Set the public URLs and TURN credentials explicitly before production use:

```dotenv
GH_ENV=production
GH_PUBLIC_API_URL=https://ghosthandsapi.fortunealebiosu.dev
GH_POINTER_BASE_URL=https://ghosthands.fortunealebiosu.dev
GH_JOIN_BASE_URL=https://ghosthands.fortunealebiosu.dev
GH_CORS_ORIGINS=https://ghosthands.fortunealebiosu.dev
GH_TURN_PROVIDER=cloudflare
GH_CLOUDFLARE_TURN_KEY_ID=<Cloudflare TURN key ID>
GH_CLOUDFLARE_TURN_KEY_SECRET=<Cloudflare TURN key secret>
GH_TURN_CREDENTIAL_TTL_S=3600
```

Create the TURN key in Cloudflare Realtime; place the secret in a private server
environment file, never in Git or the pointer build. Cloudflare issues
short-lived credentials on session creation and pointer approval. Both clients
refresh them through the authorized ICE endpoint; failures retry every 10 seconds.
`GH_TURN_PROVIDER=coturn` uses `GH_TURN_URLS` and `GH_TURN_SECRET` instead;
`none` is STUN-only. Cloudflare failures return `TURN_UNAVAILABLE`, rather than
silently omitting TURN. The project network and NGINX source address are fixed
in Compose; check for subnet conflicts before deployment.

The production Compose file defaults `GH_ENV` to `production` and
`GH_TRUSTED_PROXY_IPS` to the fixed NGINX address `172.30.43.2`; root `.env`
values override these defaults. The API container always listens on port 8000.
Compose 2.24 or later is required for the optional `env_file` syntax.

## Staged ingress setup

1. Inspect the live HAProxy configuration and listening ports, existing Docker
   networks, DNS and firewall. Confirm `38080`, `38443`, and `172.30.43.0/24`
   are unused. Back up the HAProxy configuration. This repository does not
   assert that any of these resources are currently available.
2. Ensure the repository is checked out at `/root/ghost-hands` and run Compose
   commands from that directory so the `./mediapipe` mount resolves to the
   prepared assets. Prepare `/var/lib/ghosthands/acme` and
   `/root/ghost-hands/mediapipe`, then stage the versioned MediaPipe assets
   using `tools/prepare-mediapipe-assets.py`. Start
   the stack with `docker compose -f compose.production.yaml up -d --build`.
3. Add host HTTP and TLS-SNI routing for `ghosthandsapi.fortunealebiosu.dev`
   to `127.0.0.1:38080` and `127.0.0.1:38443`, respectively. Both HAProxy
   backend server lines **must use `send-proxy-v2`**; NGINX requires PROXY
   protocol on both listeners to preserve client addresses. TLS must remain
   passthrough. Adapt to the live HAProxy frontend instead of replacing it.
   Only enable the route after validating HAProxy's complete configuration.
   See `backend/api/deploy/haproxy-ghosthands.cfg.example` for an illustrative
   fragment. If the API is Cloudflare-proxied, PROXY protocol alone reports a
   Cloudflare edge address; configure and test a trusted Cloudflare client-IP
   chain before relying on per-client limits. Do not trust arbitrary forwarded
   headers. DNS-only API routing avoids this extra proxy hop during initial setup.
4. Verify a test challenge through public HTTP, issue the certificate with
   host Certbot webroot `/var/lib/ghosthands/acme`, then recreate NGINX to
   select HTTPS: `docker compose -f compose.production.yaml up -d --force-recreate --no-deps nginx`.
   Install `backend/api/deploy/reload-nginx-after-cert.sh` as an executable
   Certbot deploy hook to recreate and validate NGINX after renewal.
   Its active configuration is copied at startup, so a reload alone does not
   switch bootstrap to HTTPS.
5. Verify HTTPS `/healthz`, REST, WebSocket upgrade, MediaPipe assets, CORS,
   the real client IP through both ingress paths, and spoof resistance. Confirm
   Trace and Keepsafe remain healthy. The NGINX ports require PROXY protocol;
   a direct curl to those ports without a PROXY header will fail by design.
6. Test real Cloudflare credentials with two peers, `iceTransportPolicy: relay`,
   UDP blocked, and a session that runs through credential renewal. Confirm
   selected relay candidates and pose/control delivery; then measure latency.

Staging needs distinct DNS, certificate paths, `server_name`, HAProxy routes,
Compose project name and loopback ports; the checked-in NGINX configuration is
for the production hostname. Prepare a staging-specific configuration before
deploying it. If a cutover fails, restore the backed-up HAProxy configuration,
validate it and reload it, then confirm the existing applications' health.
