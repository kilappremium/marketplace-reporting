#!/bin/bash

cd /var/www/marketplace-reporting || exit 1

set -a
source .env.production
set +a

curl -fsS --max-time 280 \
  -H "Authorization: Bearer $CRON_SECRET" \
  "http://127.0.0.1:3000/api/cron/meta-ads-sync"
