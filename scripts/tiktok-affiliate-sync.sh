#!/bin/bash

cd /var/www/marketplace-reporting || exit 1

set -a
source .env.production
set +a

TODAY=$(TZ=Asia/Jakarta date +%F)
START=$(TZ=Asia/Jakarta date -d '10 days ago' +%F)
YESTERDAY=$(TZ=Asia/Jakarta date -d 'yesterday' +%F)
THIRTY=$(TZ=Asia/Jakarta date -d '29 days ago' +%F)

curl -fsS --max-time 280 \
  -H "Authorization: Bearer $CRON_SECRET" \
  "http://127.0.0.1:3000/api/cron/tiktok-affiliate-sync?dateStart=${START}&dateEnd=${TODAY}"

curl -fsS --max-time 280 \
  -H "Authorization: Bearer $CRON_SECRET" \
  "http://127.0.0.1:3000/api/cron/tiktok-affiliate-sync?live=1&dateStart=${THIRTY}&dateEnd=${YESTERDAY}"

curl -fsS --max-time 280 \
  -H "Authorization: Bearer $CRON_SECRET" \
  "http://127.0.0.1:3000/api/cron/tiktok-affiliate-sync?compass=1&dateEnd=${YESTERDAY}"
