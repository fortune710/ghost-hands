#!/bin/sh
set -eu

# Install as a Certbot deploy hook on the Ghost Hands host. Certbot supplies
# RENEWED_LINEAGE; avoid restarting this stack for unrelated certificates.
case "${RENEWED_LINEAGE:-}" in
  /etc/letsencrypt/live/ghosthandsapi.fortunealebiosu.dev) ;;
  *) exit 0 ;;
esac
cd /root/ghost-hands
docker compose -f compose.production.yaml up -d --force-recreate --no-deps nginx
docker compose -f compose.production.yaml exec -T nginx nginx -t
