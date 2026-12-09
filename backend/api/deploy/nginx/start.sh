#!/bin/sh
set -eu
cert=/etc/letsencrypt/live/ghosthandsapi.fortunealebiosu.dev
if [ -s "$cert/fullchain.pem" ] && [ -s "$cert/privkey.pem" ]; then
  cp /etc/nginx/ghosthands/https.conf /etc/nginx/conf.d/default.conf
else
  cp /etc/nginx/ghosthands/bootstrap.conf /etc/nginx/conf.d/default.conf
fi
exec nginx -g 'daemon off;'
