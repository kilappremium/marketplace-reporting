#!/usr/bin/env bash
# Prompt for the Claude API key (hidden), store it in .env.production and restart the app.
#   bash scripts/set-anthropic-key.sh
set -euo pipefail
APP_DIR=/var/www/marketplace-reporting
ENV_FILE="$APP_DIR/.env.production"

read -rsp "Tempel ANTHROPIC_API_KEY (tidak tampil di layar): " KEY
echo
KEY="$(printf '%s' "$KEY" | tr -d '[:space:]')"
if [[ ! "$KEY" =~ ^sk-ant-[A-Za-z0-9_-]+$ ]]; then
  echo "Key tidak valid: harus diawali sk-ant- tanpa spasi. Tidak ada yang diubah." >&2
  exit 1
fi

touch "$ENV_FILE"
chmod 600 "$ENV_FILE"
tmp="$(mktemp "$ENV_FILE.XXXXXX")"
grep -v '^ANTHROPIC_API_KEY=' "$ENV_FILE" > "$tmp" || true
printf 'ANTHROPIC_API_KEY=%s\n' "$KEY" >> "$tmp"
chmod 600 "$tmp"
mv "$tmp" "$ENV_FILE"
unset KEY

pm2 restart marketplace-reporting --update-env > /dev/null
echo "Tersimpan di $ENV_FILE (key ...$(grep '^ANTHROPIC_API_KEY=' "$ENV_FILE" | tail -c 5)) dan app sudah di-restart."
