#!/bin/sh
# Copies the Let's Encrypt certificate where coturn reads it, and restarts coturn.
# Run once after the first certbot run, and from cron after renewals (see SETUP.md).
set -e
DOMAIN="${1:-turn.vinner.club}"
DIR="$(cd "$(dirname "$0")" && pwd)"
mkdir -p "$DIR/certs"
cp -L "/etc/letsencrypt/live/$DOMAIN/fullchain.pem" "$DIR/certs/fullchain.pem"
cp -L "/etc/letsencrypt/live/$DOMAIN/privkey.pem" "$DIR/certs/privkey.pem"
chmod 644 "$DIR/certs/"*.pem
cd "$DIR" && docker compose restart coturn
echo "Certificates updated for $DOMAIN"
