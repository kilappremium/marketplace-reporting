#!/usr/bin/env bash
# Nightly local backup: appdb (pg_dump custom format) + data/, storage, Claude SQLite, and env files.
# Keeps the last 14 days in /var/backups/marketplace-reporting. Runs as root from cron.
set -euo pipefail

APP_DIR=/var/www/marketplace-reporting
STORAGE_DIR=/var/lib/marketplace-reporting/storage
AI_DIR=/var/lib/reporting-ai
DEST=/var/backups/marketplace-reporting
KEEP_DAYS=14
STAMP=$(date +%F_%H%M)

umask 077
mkdir -p "$DEST"
chmod 700 "$DEST"

db_file="$DEST/appdb_$STAMP.dump"
data_file="$DEST/data_$STAMP.tar.gz"
env_file="$DEST/env_$STAMP.tar.gz"

runuser -u postgres -- pg_dump --format=custom --compress=6 appdb > "$db_file.part"
pg_restore --list "$db_file.part" > /dev/null
mv "$db_file.part" "$db_file"

if runuser -u postgres -- psql -Atqc "SELECT 1 FROM pg_database WHERE datname='kilap_affiliate'" | grep -q 1; then
  aff_file="$DEST/kilap_affiliate_$STAMP.dump"
  runuser -u postgres -- pg_dump --format=custom --compress=6 kilap_affiliate > "$aff_file.part"
  pg_restore --list "$aff_file.part" > /dev/null
  mv "$aff_file.part" "$aff_file"
fi

data_paths=("${APP_DIR#/}/data")
[ -d "$STORAGE_DIR" ] && data_paths+=("${STORAGE_DIR#/}")
[ -d "$AI_DIR" ] && data_paths+=("${AI_DIR#/}")
tar -czf "$data_file.part" -C / "${data_paths[@]}"
tar -tzf "$data_file.part" > /dev/null
mv "$data_file.part" "$data_file"

(
  cd "$APP_DIR"
  env_paths=()
  [ -f .env ] && env_paths+=(.env)
  [ -f .env.production ] && env_paths+=(.env.production)
  [ "${#env_paths[@]}" -gt 0 ]
  tar -czf "$env_file.part" "${env_paths[@]}"
)
tar -tzf "$env_file.part" > /dev/null
mv "$env_file.part" "$env_file"

find "$DEST" -maxdepth 1 -type f \( -name 'appdb_*.dump' -o -name 'kilap_affiliate_*.dump' -o -name 'data_*.tar.gz' -o -name 'env_*.tar.gz' \) -mtime +"$((KEEP_DAYS - 1))" -delete
find "$DEST" -maxdepth 1 -type f -name '*.part' -mmin +120 -delete

echo "$(date -Is) ok db=$(du -h "$db_file" | cut -f1) data=$(du -h "$data_file" | cut -f1) env=$(du -h "$env_file" | cut -f1)"
