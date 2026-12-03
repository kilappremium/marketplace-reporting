import { invalidateQueries } from './clientQueryCache'

const jobs = new Map()

function wibToday() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' })
}

function previousMonthStart(iso) {
  const [year, month] = String(iso).split('-').map(Number)
  const previous = new Date(Date.UTC(year, month - 2, 1))
  return `${previous.getUTCFullYear()}-${String(previous.getUTCMonth() + 1).padStart(2, '0')}-01`
}

function addIsoDays(iso, days) {
  const date = new Date(`${iso}T12:00:00+07:00`)
  date.setDate(date.getDate() + days)
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(date)
}

async function postJson(url, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body || {}),
    signal: AbortSignal.timeout(180000),
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok || json.error) throw new Error(json.error || 'Gagal sinkron')
  return json
}

export function runAutoSync(key, task, { force = false } = {}) {
  if (!force && jobs.has(key)) return jobs.get(key)
  if (force) jobs.delete(key)
  const pending = Promise.resolve()
    .then(task)
    .then((result) => {
      invalidateQueries()
      return result
    })
    .catch((error) => {
      jobs.delete(key)
      throw error
    })
  jobs.set(key, pending)
  return pending
}

export function syncShopeeOrders() {
  return runAutoSync('shopee-orders', () => postJson('/api/marketplace/sync', { provider: 'shopee' }))
}

export function syncShopeeAffiliate() {
  const dateEnd = wibToday()
  const dateStart = addIsoDays(dateEnd, -13)
  return runAutoSync('shopee-ams', () => postJson('/api/shopee-ams-sync', {
    shopOnly: true,
    includeHistory: false,
    dateStart,
    dateEnd,
  }))
}

export function syncTiktokShop() {
  return runAutoSync('tiktok-shop', () => postJson('/api/tiktok-shop-sync', { skipAffiliate: true }))
}

export function syncTiktokAffiliate() {
  const dateEnd = addIsoDays(wibToday(), -1)
  const dateStart = addIsoDays(dateEnd, -29)
  return runAutoSync('tiktok-affiliate', () => postJson('/api/tiktok-affiliate-sync', {
    mode: 'live',
    dateStart,
    dateEnd,
    withCompass: true,
  }))
}

export function syncShopifySales() {
  const dateEnd = wibToday()
  return runAutoSync('shopify-sales', () => postJson('/api/marketplace/sync', {
    provider: 'shopify',
    dateStart: previousMonthStart(dateEnd),
    dateEnd,
  }))
}

export function syncShopeeAds() {
  const dateEnd = wibToday()
  return runAutoSync('shopee-ads', () => postJson('/api/shopee-ads-sync', {
    tanggal_start: previousMonthStart(dateEnd),
    tanggal_end: dateEnd,
  }))
}

export function syncMetaAds() {
  const dateEnd = wibToday()
  return runAutoSync('meta-ads', () => postJson('/api/meta-ads-sync', {
    tanggal_start: previousMonthStart(dateEnd),
    tanggal_end: dateEnd,
  }))
}

export function syncTiktokShopLive() {
  const dateEnd = wibToday()
  return runAutoSync('tiktok-shop-live', () => postJson('/api/tiktok-shop-live-sync', {
    dateStart: previousMonthStart(dateEnd),
    dateEnd,
  }))
}

export function syncShopeeLive() {
  return runAutoSync('shopee-live', () => postJson('/api/shopee-live-sync', { period: '30d' }))
}

export function syncLivestreamForm({ force = false } = {}) {
  return runAutoSync('livestream-form', () => postJson('/api/livestream/google-form-sync', {}), { force })
}

export function syncAllReports() {
  return Promise.allSettled([
    syncShopeeOrders(),
    syncShopeeAffiliate(),
    syncTiktokShop(),
    syncTiktokAffiliate(),
    syncShopifySales(),
    syncShopeeAds(),
    syncMetaAds(),
    syncTiktokShopLive(),
    syncShopeeLive(),
    syncLivestreamForm(),
  ])
}
