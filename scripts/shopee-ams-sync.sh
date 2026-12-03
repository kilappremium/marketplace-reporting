#!/bin/bash

cd /var/www/marketplace-reporting || exit 1

set -a
source .env.production
set +a

TODAY=$(TZ=Asia/Jakarta date +%F)
START=$(TZ=Asia/Jakarta date -d '14 days ago' +%F)

curl -fsS --max-time 280 \
  -H "Authorization: Bearer $CRON_SECRET" \
  "http://127.0.0.1:3000/api/cron/shopee-ams-sync?shopOnly=1&includeHistory=0&dateStart=${START}&dateEnd=${TODAY}"
