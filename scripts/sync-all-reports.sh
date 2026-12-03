#!/bin/bash
# Sync seluruh report berurutan. Cron memanggil ini tiap 10 menit
# dengan flock, jadi siklus yang masih berjalan tidak ditimpa.
# Jendela pendek = refresh data baru. Arsip historis tetap di database.

cd /var/www/marketplace-reporting || exit 1

set -a
source .env.production
set +a

log() {
  echo "[$(TZ=Asia/Jakarta date '+%F %T WIB')] $*"
}

run() {
  local name="$1"
  local timeout="$2"
  shift 2
  local started
  local tmp
  local err
  local code
  local snippet
  local secs
  started=$(date +%s)
  tmp=$(mktemp)
  err=$(mktemp)
  log "START $name"
  code=$(curl -sS --max-time "$timeout" -o "$tmp" -w '%{http_code}' "$@" 2>"$err" || true)
  if [ -z "$code" ]; then code=000; fi
  secs=$(( $(date +%s) - started ))
  snippet=$(tr '\n' ' ' < "$tmp" | cut -c1-180)
  if [ -z "$snippet" ]; then
    snippet=$(tr '\n' ' ' < "$err" | cut -c1-180)
  fi
  rm -f "$tmp" "$err"
  if [[ "$code" =~ ^2 ]]; then
    log "OK $name http=$code ${secs}s $snippet"
  else
    log "FAIL $name http=$code ${secs}s $snippet"
  fi
}

if [ -z "${CRON_SECRET:-}" ]; then
  log "FAIL CRON_SECRET kosong"
  exit 1
fi

AUTH=(-H "Authorization: Bearer ${CRON_SECRET}")
TODAY=$(TZ=Asia/Jakarta date +%F)
AMS_START=$(TZ=Asia/Jakarta date -d '14 days ago' +%F)
SHOPIFY_START=$(TZ=Asia/Jakarta date -d '40 days ago' +%F)
AFF_START=$(TZ=Asia/Jakarta date -d '10 days ago' +%F)
YESTERDAY=$(TZ=Asia/Jakarta date -d 'yesterday' +%F)
THIRTY=$(TZ=Asia/Jakarta date -d '29 days ago' +%F)
LIVE_START=$(TZ=Asia/Jakarta date -d '2 days ago' +%F)
SHOP_START=$(TZ=Asia/Jakarta date -d '3 days ago' +%F)
ADS_START=$(TZ=Asia/Jakarta date -d '7 days ago' +%F)
CRON_MIN=$(TZ=Asia/Jakarta date +%M)
HOURLY=0
if [ "$CRON_MIN" = "00" ]; then HOURLY=1; fi

log "CYCLE begin ${TODAY} hourly=${HOURLY}"

run "Shopee pesanan" 180 "${AUTH[@]}" \
  "http://127.0.0.1:3000/api/cron/shopee-sync"

run "Shopee iklan" 180 "${AUTH[@]}" \
  "http://127.0.0.1:3000/api/cron/shopee-ads-sync?dateStart=${ADS_START}&dateEnd=${TODAY}"

run "Shopee affiliate" 180 "${AUTH[@]}" \
  "http://127.0.0.1:3000/api/cron/shopee-ams-sync?shopOnly=1&includeHistory=0&dateStart=${AMS_START}&dateEnd=${TODAY}"

run "Shopify" 180 "${AUTH[@]}" \
  "http://127.0.0.1:3000/api/cron/shopify-sync?dateStart=${SHOPIFY_START}&dateEnd=${TODAY}"

run "Meta Ads" 180 "${AUTH[@]}" \
  "http://127.0.0.1:3000/api/cron/meta-ads-sync"

if [ "$HOURLY" = "1" ]; then
  run "TikTok Shop" 180 "${AUTH[@]}" \
    "http://127.0.0.1:3000/api/cron/tiktok-shop-sync?skipAffiliate=1&dateStart=${SHOP_START}&dateEnd=${TODAY}"
else
  run "TikTok Shop" 180 "${AUTH[@]}" \
    "http://127.0.0.1:3000/api/cron/tiktok-shop-sync?skipAffiliate=1&skipBuyerIndex=1&dateStart=${SHOP_START}&dateEnd=${TODAY}"
fi

run "TikTok Shop Live" 180 "${AUTH[@]}" \
  "http://127.0.0.1:3000/api/cron/tiktok-shop-live-sync?dateStart=${LIVE_START}&dateEnd=${TODAY}"

run "Shopee Live" 180 "${AUTH[@]}" \
  "http://127.0.0.1:3000/api/cron/shopee-live-sync?dateStart=${LIVE_START}&dateEnd=${TODAY}"

run "Form host" 120 "${AUTH[@]}" \
  "http://127.0.0.1:3000/api/cron/livestream-form-sync"

if [ "$HOURLY" = "1" ]; then
  run "TikTok affiliate pesanan" 420 "${AUTH[@]}" \
    "http://127.0.0.1:3000/api/cron/tiktok-affiliate-sync?dateStart=${AFF_START}&dateEnd=${TODAY}"
  run "TikTok affiliate live" 200 "${AUTH[@]}" \
    "http://127.0.0.1:3000/api/cron/tiktok-affiliate-sync?live=1&skipCompass=1&dateStart=${THIRTY}&dateEnd=${YESTERDAY}"
  run "TikTok affiliate compass" 120 "${AUTH[@]}" \
    "http://127.0.0.1:3000/api/cron/tiktok-affiliate-sync?compass=1&dateEnd=${YESTERDAY}"
else
  run "TikTok affiliate pesanan" 180 "${AUTH[@]}" \
    "http://127.0.0.1:3000/api/cron/tiktok-affiliate-sync?lite=1&dateStart=${AFF_START}&dateEnd=${TODAY}"
  run "TikTok affiliate live" 120 "${AUTH[@]}" \
    "http://127.0.0.1:3000/api/cron/tiktok-affiliate-sync?live=1&skipCompass=1&dateStart=${THIRTY}&dateEnd=${YESTERDAY}"
fi

log "CYCLE end"
