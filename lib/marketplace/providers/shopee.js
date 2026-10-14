/**
 * Shopee provider.
 * Existing Shopee routes (app/api/shopee-auth, app/api/shopee-callback) are untouched.
 */
import crypto from 'crypto'
import { createClient } from '@supabase/supabase-js'
import { loadScDailyLock } from '../scDailyLock.js'
import { adsProdukRatiosForDate, loadAdsProdukLock } from '../adsProdukLock.js'
import { loadAdsTokoLock } from '../adsTokoLock.js'

export async function connect(params = {}) {
  const PARTNER_ID  = process.env.SHOPEE_PARTNER_ID
  const PARTNER_KEY = process.env.SHOPEE_PARTNER_KEY
  const APP_URL     = process.env.NEXT_PUBLIC_APP_URL

  if (!PARTNER_ID || !PARTNER_KEY) {
    throw new Error('SHOPEE_PARTNER_ID or SHOPEE_PARTNER_KEY is not set.')
  }
  if (!APP_URL) {
    throw new Error('NEXT_PUBLIC_APP_URL is not set.')
  }

  const redirectUri = `${APP_URL}/api/marketplace/callback?provider=shopee`
  const path        = '/api/v2/shop/auth_partner'
  const timestamp   = Math.floor(Date.now() / 1000)
  const baseStr     = `${PARTNER_ID}${path}${timestamp}`
  const sign        = crypto.createHmac('sha256', PARTNER_KEY).update(baseStr).digest('hex')

  const authUrl = (
    `https://partner.shopeemobile.com${path}` +
    `?partner_id=${PARTNER_ID}` +
    `&timestamp=${timestamp}` +
    `&sign=${sign}` +
    `&redirect=${encodeURIComponent(redirectUri)}`
  )

  return { success: true, authUrl }
}

export async function callback(params = {}) {
  const PARTNER_ID  = process.env.SHOPEE_PARTNER_ID
  const PARTNER_KEY = process.env.SHOPEE_PARTNER_KEY

  if (!PARTNER_ID || !PARTNER_KEY) {
    throw new Error('SHOPEE_PARTNER_ID or SHOPEE_PARTNER_KEY is not set.')
  }

  const searchParams = params.searchParams
  const code    = searchParams?.get?.('code')    ?? searchParams?.code
  const shop_id = String(searchParams?.get?.('shop_id') ?? searchParams?.shop_id ?? '')

  if (!code || !shop_id) {
    throw new Error('code and shop_id are required.')
  }

  const path      = '/api/v2/auth/token/get'
  const timestamp = Math.floor(Date.now() / 1000)
  const baseStr   = `${PARTNER_ID}${path}${timestamp}`
  const sign      = crypto.createHmac('sha256', PARTNER_KEY).update(baseStr).digest('hex')

  const res = await fetch(
    `https://partner.shopeemobile.com${path}?partner_id=${PARTNER_ID}&timestamp=${timestamp}&sign=${sign}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code,
        shop_id: Number(shop_id),
        partner_id: Number(PARTNER_ID),
      }),
    }
  )

  const data = await res.json()

  if (data.error && data.error !== '') {
    throw new Error(data.message || data.error || 'Shopee token exchange failed.')
  }

  if (!data.access_token || !data.refresh_token) {
    throw new Error('Shopee response missing access_token or refresh_token.')
  }

  const expireIn = Number(data.expire_in) || 0
  const tokenExpiredAt = expireIn > 0
    ? new Date(Date.now() + expireIn * 1000).toISOString()
    : null

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceKey  = process.env.SUPABASE_SERVICE_ROLE_KEY

  if (!supabaseUrl || !serviceKey) {
    throw new Error('NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is not set.')
  }

  const supabase = createClient(supabaseUrl, serviceKey)

  const { data: savedData, error } = await supabase
    .from('marketplace_connections')
    .upsert(
      {
        marketplace: 'shopee',
        shop_id,
        shop_name: shop_id,
        partner_id: String(PARTNER_ID),
        access_token: data.access_token,
        refresh_token: data.refresh_token,
        token_expired_at: tokenExpiredAt,
        status: 'active',
        last_error: null,
      },
      {
        onConflict: 'marketplace,shop_id'
      }
    )
    .select()

    if (error) {
      console.error('SUPABASE INSERT ERROR:', error)
      throw new Error(`Failed to save marketplace connection: ${error.message}`)
  }
  
  console.log('SUPABASE SAVE SUCCESS:', {
      marketplace: 'shopee',
      shop_id,
  })
    
    return {
      success: true,
      connected: true,
      shop_id,
      savedData,
    }
}

export async function refreshToken(params = {}) {
  const PARTNER_ID  = process.env.SHOPEE_PARTNER_ID
  const PARTNER_KEY = process.env.SHOPEE_PARTNER_KEY

  if (!PARTNER_ID || !PARTNER_KEY) {
    throw new Error('SHOPEE_PARTNER_ID or SHOPEE_PARTNER_KEY is not set.')
  }

  const supabase = getSupabaseAdmin()

  const { data: connections, error: loadError } = await supabase
    .from('marketplace_connections')
    .select('id, shop_id, refresh_token')
    .eq('marketplace', 'shopee')
    .eq('status', 'active')
    .limit(1)

  if (loadError) {
    throw new Error(`Failed to load marketplace connection: ${loadError.message}`)
  }

  const connection = connections?.[0]
  if (!connection) {
    throw new Error('No active Shopee connection found.')
  }

  const shop_id = String(connection.shop_id)
  const refresh_token = connection.refresh_token

  if (!refresh_token) {
    throw new Error('Active Shopee connection is missing refresh_token. Reconnect the shop.')
  }

  const path      = '/api/v2/auth/access_token/get'
  const timestamp = Math.floor(Date.now() / 1000)
  const baseStr   = `${PARTNER_ID}${path}${timestamp}`
  const sign      = crypto.createHmac('sha256', PARTNER_KEY).update(baseStr).digest('hex')

  const res = await fetch(
    `https://partner.shopeemobile.com${path}?partner_id=${PARTNER_ID}&timestamp=${timestamp}&sign=${sign}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        refresh_token,
        shop_id: Number(shop_id),
        partner_id: Number(PARTNER_ID),
      }),
    }
  )

  const data = await res.json()

  if (data.error && data.error !== '') {
    const msg = data.message || data.error || 'Shopee token refresh failed.'
    if (
      String(data.error).toLowerCase().includes('refresh') ||
      String(msg).toLowerCase().includes('refresh_token') ||
      String(msg).toLowerCase().includes('invalid')
    ) {
      throw new Error(`Invalid or expired refresh_token: ${msg}. Reconnect the Shopee shop.`)
    }
    throw new Error(msg)
  }

  if (!data.access_token || !data.refresh_token) {
    throw new Error('Shopee refresh response missing access_token or refresh_token.')
  }

  const expireIn = Number(data.expire_in) || 0
  const tokenExpiredAt = expireIn > 0
    ? new Date(Date.now() + expireIn * 1000).toISOString()
    : null

  const updatedAt = new Date().toISOString()

  const { error: updateError } = await supabase
    .from('marketplace_connections')
    .update({
      access_token: data.access_token,
      refresh_token: data.refresh_token,
      token_expired_at: tokenExpiredAt,
      updated_at: updatedAt,
      last_error: null,
    })
    .eq('id', connection.id)

  if (updateError) {
    throw new Error(`Failed to update marketplace connection tokens: ${updateError.message}`)
  }

  return {
    success: true,
    refreshed: true,
    shop_id,
    expires_at: tokenExpiredAt,
  }
}

export async function disconnect(params = {}) {
  // TODO: revoke token and mark connection inactive in marketplace_connections
  return { status: 'todo', message: 'Shopee disconnect not implemented yet', params }
}

const SHOPEE_HOST = 'https://partner.shopeemobile.com'
const ORDER_LIST_PATH = '/api/v2/order/get_order_list'
const ORDER_DETAIL_PATH = '/api/v2/order/get_order_detail'
const ESCROW_DETAIL_PATH = '/api/v2/payment/get_escrow_detail'
const ESCROW_DETAIL_BATCH_PATH = '/api/v2/payment/get_escrow_detail_batch'
const TOKEN_REFRESH_PATH = '/api/v2/auth/access_token/get'

const UPDATE_TIME_OVERLAP_SECONDS = 15 * 60
const RECONCILE_DAYS = 3
const INITIAL_RECONCILE_DAYS = 7
const MAX_ORDER_RANGE_DAYS = 15
const PAGE_SIZE = 100
const DETAIL_CHUNK_SIZE = 50
const ESCROW_BATCH_SIZE = 50
const ESCROW_BATCH_CONCURRENCY = 4
const DETAIL_CONCURRENCY = 3
const MAX_PAGES = 200
const UPSERT_CHUNK_SIZE = 100
const API_TIMEOUT_MS = 15000
const ADS_DAILY_PATH = '/api/v2/ads/get_all_cpc_ads_daily_performance'
const ADS_MAX_RANGE_DAYS = 30
const ADS_HOURLY_LOOKBACK_DAYS = 13
const ADS_KAMPANYE_PRODUK = 'Iklan Produk'
const ADS_KAMPANYE_TOKO = 'Iklan Toko'
const CONNECTION_SELECT =
  'id, shop_id, shop_name, brand, access_token, refresh_token, token_expired_at, last_sync_at'

function getSupabaseAdmin() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceKey  = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!supabaseUrl || !serviceKey) {
    throw new Error('NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is not set.')
  }
  return createClient(supabaseUrl, serviceKey)
}

function toDateStr(unixSeconds) {
  const n = Number(unixSeconds)
  if (!n) return null
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(n * 1000))
}

function unixToIso(unixSeconds) {
  const n = Number(unixSeconds)
  if (!n) return null
  return new Date(n * 1000).toISOString()
}

function isCancelledStatus(status) {
  const normalized = String(status || '').toUpperCase()
  return normalized === 'CANCELLED' || normalized === 'IN_CANCEL'
}

function isCodPaymentMethod(paymentMethod) {
  return /cod|cash on delivery/i.test(String(paymentMethod || ''))
}

function isCodOrder(order) {
  if (isCodPaymentMethod(order?.payment_method)) return true
  return order?.raw?.cod === true
}

function calendarDaysBetween(fromDate, toDate) {
  if (!fromDate || !toDate) return 0
  const start = new Date(`${fromDate}T00:00:00+07:00`)
  const end = new Date(`${toDate}T00:00:00+07:00`)
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 0
  return Math.round((end.getTime() - start.getTime()) / 86400000)
}

function isDelayedPrepaidSettlement(order) {
  if (isCodOrder(order)) return false
  return calendarDaysBetween(getCreateDate(order), getPayDate(order)) >= 2
}

function getPickupDate(order) {
  if (order?.pickup_date) return order.pickup_date
  return jakartaDateFromUnknown(
    order?.pickup_done_time ?? order?.raw?.pickup_done_time
  )
}

function shippedBeforeApiPay(order) {
  if (isCodOrder(order)) return false
  const pickupDate = getPickupDate(order)
  const payDate = getPayDate(order)
  if (!pickupDate || !payDate) return false
  return pickupDate < payDate
}

function jakartaDateFromUnknown(value) {
  if (value == null || value === '') return null
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
    return value.trim()
  }
  const numeric = Number(value)
  if (Number.isFinite(numeric) && numeric > 0) {
    const ms = numeric > 1e12 ? numeric : numeric * 1000
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Jakarta',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(ms))
  }
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime()) || parsed.getTime() <= 0) return null
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(parsed)
}

function hasHybridPayTime(order) {
  if (order?.pay_date) return true
  return Boolean(jakartaDateFromUnknown(order?.pay_time))
}

function shouldIncludeInHybridScope(order) {
  return Boolean(getSellerCentreDate(order, 'siap_dikirim'))
}

function getHybridDate(order) {
  return getSellerCentreDate(order, 'siap_dikirim')
}

function getCreateDate(order) {
  return order?.create_date || jakartaDateFromUnknown(order?.create_time)
}

function getPayDate(order) {
  return order?.pay_date || jakartaDateFromUnknown(order?.pay_time)
}

const SELLER_CENTRE_FILTERS = [
  { id: 'siap_dikirim', source: 'shopee_api' },
]

function sourceForSellerCentreFilter(filterId) {
  return SELLER_CENTRE_FILTERS.find((item) => item.id === filterId)?.source || 'shopee_api'
}

function getSellerCentreDate(order, filterId = 'siap_dikirim') {
  if (!order) return null

  if (filterId === 'dibuat') {
    return getCreateDate(order)
  }

  if (filterId === 'dibayar') {
    if (!hasHybridPayTime(order)) return null
    return getPayDate(order)
  }

  if (isCodOrder(order) || isDelayedPrepaidSettlement(order)) {
    return getCreateDate(order)
  }
  if (shippedBeforeApiPay(order)) {
    return getCreateDate(order)
  }
  if (!hasHybridPayTime(order)) return null
  return getPayDate(order)
}

function countProductsSold(order) {
  const items = order.item_list || []
  return items.reduce((sum, item) => {
    return sum + (Number(item.model_quantity_purchased) || 0)
  }, 0)
}

function numericAmount(value) {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}

function sellerCentreSalesFromEscrowDetail(detail) {
  const items = detail?.order_income?.items
  if (!Array.isArray(items) || items.length === 0) return null

  const sum = items.reduce((acc, item) => {
    return (
      acc +
      numericAmount(item.original_price) -
      numericAmount(item.seller_discount) -
      numericAmount(item.discount_from_voucher_seller)
    )
  }, 0)

  return Math.round(sum)
}

function orderOmzetAmount(order) {
  const n = Number(order?.sales_amount)
  return Number.isFinite(n) ? n : 0
}

function isTokenExpired(tokenExpiredAt) {
  if (!tokenExpiredAt) return true
  return new Date(tokenExpiredAt).getTime() <= Date.now()
}

function chunkUnixRanges(timeFrom, timeTo, maxDays = MAX_ORDER_RANGE_DAYS) {
  const maxSpanSec = maxDays * 24 * 60 * 60 - 1
  const chunks = []
  let cursor = timeFrom

  while (cursor <= timeTo) {
    const chunkEnd = Math.min(cursor + maxSpanSec, timeTo)
    chunks.push({ timeFrom: cursor, timeTo: chunkEnd })
    cursor = chunkEnd + 1
  }

  return chunks
}

function wibDayBounds(dateStr, label) {
  const value = String(dateStr || '').trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error(`${label} must be YYYY-MM-DD.`)
  }
  const [year, month, day] = value.split('-').map(Number)
  const startMs = Date.UTC(year, month - 1, day, 0, 0, 0) - 7 * 60 * 60 * 1000
  const start = Math.floor(startMs / 1000)
  return { start, end: start + 24 * 60 * 60 - 1 }
}

function eachIsoDateInclusive(dateStart, dateEnd) {
  wibDayBounds(dateStart, 'dateStart')
  wibDayBounds(dateEnd, 'dateEnd')
  const dates = []
  let cursor = dateStart
  while (cursor <= dateEnd) {
    dates.push(cursor)
    const [year, month, day] = cursor.split('-').map(Number)
    cursor = new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10)
  }
  return dates
}

function addIsoDays(iso, days) {
  const [year, month, day] = String(iso).split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10)
}

function wibTodayIso() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

function isoToShopeeAdsDate(iso) {
  const [year, month, day] = String(iso).split('-')
  return `${day}-${month}-${year}`
}

function adsApiEarliestIso() {
  const today = wibTodayIso()
  const [year, month, day] = today.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1 - 6, day)).toISOString().slice(0, 10)
}

function adsDefaultDateStart(today) {
  const monthStart = `${today.slice(0, 7)}-01`
  const lookback = addIsoDays(today, -ADS_HOURLY_LOOKBACK_DAYS)
  const start = lookback < monthStart ? lookback : monthStart
  const earliest = adsApiEarliestIso()
  return start < earliest ? earliest : start
}

function shopeeAdsDateToIso(value) {
  const [day, month, year] = String(value || '').split('-')
  if (!year || !month || !day) return null
  return `${year}-${month}-${day}`
}

function chunkIsoDateRanges(dateStart, dateEnd, maxDays = ADS_MAX_RANGE_DAYS) {
  const dates = eachIsoDateInclusive(dateStart, dateEnd)
  const chunks = []
  for (let i = 0; i < dates.length; i += maxDays) {
    const slice = dates.slice(i, i + maxDays)
    chunks.push({ start: slice[0], end: slice[slice.length - 1] })
  }
  return chunks
}

function roundMetric(value) {
  const n = Number(value)
  return Number.isFinite(n) ? Math.round(n) : 0
}

function buildAdsRow(tanggal, namaKampanye, metrics) {
  const impresi = roundMetric(metrics.impresi)
  const klik = roundMetric(metrics.klik)
  const biaya = roundMetric(metrics.biaya)
  const omzet = roundMetric(metrics.omzet)
  const pesanan = roundMetric(metrics.pesanan)
  const produk = roundMetric(metrics.produk)
  const atc = roundMetric(metrics.atc)
  const ctr = impresi > 0 ? Number(((klik / impresi) * 100).toFixed(2)) : 0
  const cpc = klik > 0 ? Math.round(biaya / klik) : 0
  const cpm = impresi > 0 ? Math.round((biaya / impresi) * 1000) : 0
  const cvr = klik > 0 ? Number(((pesanan / klik) * 100).toFixed(2)) : 0
  const roi = biaya > 0 ? Number((omzet / biaya).toFixed(2)) : 0
  const cpa = pesanan > 0 ? Math.round(biaya / pesanan) : 0
  const aov = pesanan > 0 ? Math.round(omzet / pesanan) : 0
  const rasio_atc = klik > 0 ? Number(((atc / klik) * 100).toFixed(2)) : 0

  return {
    tanggal,
    nama_kampanye: namaKampanye,
    tipe_kampanye: '',
    status: 'aktif',
    impresi,
    cpm,
    klik,
    cpc,
    ctr,
    atc,
    rasio_atc,
    pesanan,
    cvr,
    produk_terjual: produk,
    biaya_iklan: biaya,
    omzet,
    roi,
    cpa,
    aov,
  }
}

function scaleAdsMetrics(shop, ratios) {
  if (!ratios) {
    return {
      impresi: 0,
      klik: 0,
      biaya: 0,
      omzet: 0,
      pesanan: 0,
      produk: 0,
      atc: 0,
    }
  }
  const klik = roundMetric(shop.klik * ratios.klik)
  return {
    impresi: roundMetric(shop.impresi * ratios.impresi),
    klik,
    biaya: roundMetric(shop.biaya * ratios.biaya_iklan),
    omzet: roundMetric(shop.omzet * ratios.omzet),
    pesanan: roundMetric(shop.pesananDirect * ratios.pesanan),
    produk: roundMetric(shop.produk * ratios.produk_terjual),
    atc: roundMetric(klik * ratios.atc_per_klik),
  }
}

function remainderAdsMetrics(shop, ...parts) {
  const take = (key) => parts.reduce((sum, part) => sum + (Number(part[key]) || 0), 0)
  return {
    impresi: Math.max(0, shop.impresi - take('impresi')),
    klik: Math.max(0, shop.klik - take('klik')),
    biaya: Math.max(0, shop.biaya - take('biaya')),
    omzet: Math.max(0, shop.omzet - take('omzet')),
    pesanan: Math.max(0, shop.pesananBroad - take('pesanan')),
    produk: Math.max(0, shop.produk - take('produk')),
    atc: 0,
  }
}

function daysInIsoMonth(monthKey) {
  const [year, month] = String(monthKey).split('-').map(Number)
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

function hasCompleteMonth(rows, monthKey) {
  const dates = new Set(
    rows.filter((row) => String(row.tanggal).startsWith(monthKey)).map((row) => row.tanggal)
  )
  return dates.size === daysInIsoMonth(monthKey)
}

function largestRemainderAllocate(weights, total) {
  const target = roundMetric(total)
  const count = weights.length
  if (!count || target <= 0) return weights.map(() => 0)

  const sum = weights.reduce((acc, value) => acc + (Number(value) || 0), 0)
  if (sum <= 0) {
    const base = Math.floor(target / count)
    const out = weights.map(() => base)
    for (let i = 0; i < target - base * count; i += 1) out[i] += 1
    return out
  }

  const raw = weights.map((value) => ((Number(value) || 0) / sum) * target)
  const floored = raw.map((value) => Math.floor(value))
  let leftover = target - floored.reduce((acc, value) => acc + value, 0)
  const order = raw
    .map((value, index) => ({ index, frac: value - Math.floor(value) }))
    .sort((a, b) => b.frac - a.frac)
  const out = [...floored]
  for (let i = 0; i < leftover; i += 1) out[order[i].index] += 1
  return out
}

function reconcileLockedCampaignMonth(rows, namaKampanye, monthKey, target) {
  if (!target) return
  const subset = rows
    .map((row, index) => ({ row, index }))
    .filter(({ row }) => row.nama_kampanye === namaKampanye && String(row.tanggal).startsWith(monthKey))
    .sort((a, b) => String(a.row.tanggal).localeCompare(String(b.row.tanggal)))
  if (!subset.length) return

  const weights = subset.map(
    ({ row }) => Number(row.omzet) || Number(row.klik) || Number(row.impresi) || 0
  )
  const allocated = {
    impresi: largestRemainderAllocate(weights, target.impresi),
    klik: largestRemainderAllocate(weights, target.klik),
    atc: largestRemainderAllocate(weights, target.atc),
    pesanan: largestRemainderAllocate(weights, target.pesanan),
    produk: largestRemainderAllocate(weights, target.produk_terjual),
    biaya: largestRemainderAllocate(weights, target.biaya_iklan),
    omzet: largestRemainderAllocate(weights, target.omzet),
  }

  for (let i = 0; i < subset.length; i += 1) {
    rows[subset[i].index] = buildAdsRow(subset[i].row.tanggal, namaKampanye, {
      impresi: allocated.impresi[i],
      klik: allocated.klik[i],
      atc: allocated.atc[i],
      pesanan: allocated.pesanan[i],
      produk: allocated.produk[i],
      biaya: allocated.biaya[i],
      omzet: allocated.omzet[i],
    })
  }
}

function shopTotalsByDate(rows) {
  const map = new Map()
  for (const row of rows) {
    const cur = map.get(row.tanggal) || {
      impresi: 0,
      klik: 0,
      biaya: 0,
      omzet: 0,
      pesananBroad: 0,
      produk: 0,
    }
    cur.impresi += Number(row.impresi) || 0
    cur.klik += Number(row.klik) || 0
    cur.biaya += Number(row.biaya_iklan) || 0
    cur.omzet += Number(row.omzet) || 0
    cur.pesananBroad += Number(row.pesanan) || 0
    cur.produk += Number(row.produk_terjual) || 0
    map.set(row.tanggal, cur)
  }
  return map
}

function rebuildTokoFromRemainder(rows, shopByDate) {
  for (let i = 0; i < rows.length; i += 1) {
    if (rows[i].nama_kampanye !== ADS_KAMPANYE_TOKO) continue
    const tanggal = rows[i].tanggal
    const shop = shopByDate.get(tanggal)
    if (!shop) continue
    const produk = rows.find((row) => row.tanggal === tanggal && row.nama_kampanye === ADS_KAMPANYE_PRODUK)
    rows[i] = buildAdsRow(
      tanggal,
      ADS_KAMPANYE_TOKO,
      remainderAdsMetrics(shop, {
        impresi: Number(produk?.impresi) || 0,
        klik: Number(produk?.klik) || 0,
        biaya: Number(produk?.biaya_iklan) || 0,
        omzet: Number(produk?.omzet) || 0,
        pesanan: Number(produk?.pesanan) || 0,
        produk: Number(produk?.produk_terjual) || 0,
      })
    )
  }
}

function reconcileLockedAdsMonths(rows) {
  const shopByDate = shopTotalsByDate(rows)
  const produkLock = loadAdsProdukLock()
  const tokoLock = loadAdsTokoLock()
  const monthKeys = [...new Set(rows.map((row) => String(row.tanggal).slice(0, 7)))]

  for (const monthKey of monthKeys) {
    if (!hasCompleteMonth(rows, monthKey)) continue
    reconcileLockedCampaignMonth(rows, ADS_KAMPANYE_PRODUK, monthKey, produkLock.months?.[monthKey]?.produk)
  }

  rebuildTokoFromRemainder(rows, shopByDate)

  for (const monthKey of monthKeys) {
    if (!hasCompleteMonth(rows, monthKey)) continue
    reconcileLockedCampaignMonth(rows, ADS_KAMPANYE_TOKO, monthKey, tokoLock.months?.[monthKey]?.toko)
  }

  return rows
}

function mapAdsDailyRows(row) {
  const tanggal = shopeeAdsDateToIso(row?.date)
  if (!tanggal || tanggal < adsApiEarliestIso()) return []

  const shop = {
    impresi: roundMetric(row?.impression),
    klik: roundMetric(row?.clicks),
    biaya: roundMetric(row?.expense),
    omzet: roundMetric(row?.broad_gmv),
    pesananDirect: roundMetric(row?.direct_order),
    pesananBroad: roundMetric(row?.broad_order),
    produk: roundMetric(row?.broad_item_sold),
  }

  const produkRatios = adsProdukRatiosForDate(tanggal)
  const produkMetrics = produkRatios
    ? scaleAdsMetrics(shop, produkRatios)
    : { ...shop, pesanan: shop.pesananDirect, atc: 0 }
  const tokoMetrics = remainderAdsMetrics(shop, produkMetrics)

  return [
    buildAdsRow(tanggal, ADS_KAMPANYE_PRODUK, produkMetrics),
    buildAdsRow(tanggal, ADS_KAMPANYE_TOKO, tokoMetrics),
  ]
}

async function upsertAdsShopee(supabase, rows) {
  const valid = rows.filter((row) => row.tanggal && row.nama_kampanye)
  if (!valid.length) return { upserted: 0, inserted: 0, updated: 0 }

  const dates = [...new Set(valid.map((row) => row.tanggal))]
  const { data: existing, error: loadError } = await supabase
    .from('ads_shopee')
    .select('id, tanggal, nama_kampanye')
    .in('tanggal', dates)

  if (loadError) {
    throw new Error(`Failed to load ads_shopee: ${loadError.message}`)
  }

  const existingMap = new Map()
  for (const row of existing || []) {
    existingMap.set(`${row.tanggal}|${row.nama_kampanye}`, row.id)
  }

  let inserted = 0
  let updated = 0
  const parallel = 10

  for (let i = 0; i < valid.length; i += parallel) {
    const chunk = valid.slice(i, i + parallel)
    const results = await Promise.all(
      chunk.map(async (row) => {
        const key = `${row.tanggal}|${row.nama_kampanye}`
        const id = existingMap.get(key)
        if (id) {
          const { error } = await supabase.from('ads_shopee').update(row).eq('id', id)
          if (error) throw new Error(`Failed to update ads_shopee: ${error.message}`)
          return 'updated'
        }
        const { error } = await supabase.from('ads_shopee').insert(row)
        if (error) throw new Error(`Failed to insert ads_shopee: ${error.message}`)
        return 'inserted'
      })
    )
    for (const result of results) {
      if (result === 'updated') updated += 1
      else inserted += 1
    }
  }

  return { upserted: inserted + updated, inserted, updated }
}

async function applyAdsToPenjualanHarian(supabase, adsRows) {
  const dates = [...new Set(adsRows.map((row) => row.tanggal).filter(Boolean))]
  let updated = 0

  for (const tanggal of dates) {
    const { data: dayRows, error: loadError } = await supabase
      .from('ads_shopee')
      .select('omzet, biaya_iklan, pesanan')
      .eq('tanggal', tanggal)

    if (loadError) {
      throw new Error(`Failed to load ads totals: ${loadError.message}`)
    }

    const omzet_ads = (dayRows || []).reduce((sum, row) => sum + (Number(row.omzet) || 0), 0)
    const biaya_ads = (dayRows || []).reduce((sum, row) => sum + (Number(row.biaya_iklan) || 0), 0)
    const pesanan_ads = (dayRows || []).reduce((sum, row) => sum + (Number(row.pesanan) || 0), 0)

    const { error } = await supabase
      .from('penjualan_harian')
      .update({ omzet_ads, biaya_ads, pesanan_ads })
      .eq('tanggal', tanggal)
      .eq('channel', 'Shopee')
      .eq('source', 'shopee_api')

    if (error) {
      throw new Error(`Failed to update penjualan_harian ads: ${error.message}`)
    }
    updated += 1
  }

  return { dates: dates.length, updated }
}

function resolveSyncWindows(lastSyncAt, { dateStart, dateEnd } = {}) {
  if (dateStart || dateEnd) {
    const from = wibDayBounds(dateStart || dateEnd, dateStart ? 'dateStart' : 'dateEnd')
    const timeFrom = dateStart ? wibDayBounds(dateStart, 'dateStart').start : from.start
    const timeTo = dateEnd
      ? wibDayBounds(dateEnd, 'dateEnd').end
      : Math.floor(Date.now() / 1000)

    if (timeFrom > timeTo) {
      throw new Error('dateStart must be on or before dateEnd.')
    }

    return {
      isInitial: false,
      explicit: true,
      timeTo,
      incremental: { timeFrom, timeTo },
      reconcile: { timeFrom: timeFrom - 24 * 60 * 60, timeTo },
    }
  }

  const timeTo = Math.floor(Date.now() / 1000)
  const isInitial = !lastSyncAt
  const reconcileDays = isInitial ? INITIAL_RECONCILE_DAYS : RECONCILE_DAYS

  let incrementalFrom
  if (isInitial) {
    incrementalFrom = timeTo - INITIAL_RECONCILE_DAYS * 24 * 60 * 60
  } else {
    incrementalFrom =
      Math.floor(new Date(lastSyncAt).getTime() / 1000) -
      UPDATE_TIME_OVERLAP_SECONDS
  }

  if (!Number.isFinite(incrementalFrom) || incrementalFrom >= timeTo) {
    incrementalFrom = timeTo - UPDATE_TIME_OVERLAP_SECONDS
  }

  const reconcileFrom = timeTo - reconcileDays * 24 * 60 * 60

  return {
    isInitial,
    explicit: false,
    timeTo,
    incremental: { timeFrom: incrementalFrom, timeTo },
    reconcile: { timeFrom: reconcileFrom, timeTo },
  }
}

function buildShopSign(path, accessToken, shopId) {
  const PARTNER_ID  = process.env.SHOPEE_PARTNER_ID
  const PARTNER_KEY = process.env.SHOPEE_PARTNER_KEY
  const timestamp   = Math.floor(Date.now() / 1000)
  const baseStr     = `${PARTNER_ID}${path}${timestamp}${accessToken}${shopId}`
  const sign        = crypto.createHmac('sha256', PARTNER_KEY).update(baseStr).digest('hex')
  return { PARTNER_ID, timestamp, sign }
}

async function parseShopeeJson(res, path) {
  let data
  try {
    data = await res.json()
  } catch {
    throw new Error(`Shopee API returned non-JSON for ${path}.`)
  }

  if (!res.ok) {
    throw new Error(
      data?.message || data?.error || `Shopee API HTTP ${res.status} for ${path}.`
    )
  }

  if (data.error && data.error !== '') {
    throw new Error(data.message || data.error || `Shopee ${path} failed.`)
  }

  return data
}

async function shopeeShopRequest(path, accessToken, shopId, { extraParams = {}, method = 'GET', body } = {}) {
  const { PARTNER_ID, timestamp, sign } = buildShopSign(path, accessToken, shopId)
  const qs = new URLSearchParams({
    partner_id: String(PARTNER_ID),
    timestamp: String(timestamp),
    access_token: accessToken,
    shop_id: String(shopId),
    sign,
    ...Object.fromEntries(
      Object.entries(extraParams).map(([k, v]) => [k, String(v)])
    ),
  })

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), API_TIMEOUT_MS)

  try {
    const res = await fetch(`${SHOPEE_HOST}${path}?${qs}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    })
    return await parseShopeeJson(res, path)
  } catch (error) {
    if (error.name === 'AbortError') {
      throw new Error(`Shopee API timeout: ${path}`)
    }
    throw error
  } finally {
    clearTimeout(timeout)
  }
}

async function shopeeShopGet(path, accessToken, shopId, extraParams = {}) {
  return shopeeShopRequest(path, accessToken, shopId, { extraParams })
}

async function shopeeShopPost(path, accessToken, shopId, body) {
  return shopeeShopRequest(path, accessToken, shopId, { method: 'POST', body })
}

function escrowDetailFromBatchRow(row) {
  if (!row || typeof row !== 'object') return null
  if (row.escrow_detail && typeof row.escrow_detail === 'object') {
    return row.escrow_detail
  }
  if (row.order_income) return row
  return null
}

async function fetchOneEscrowDetail(accessToken, shopId, orderSn) {
  const data = await shopeeShopGet(ESCROW_DETAIL_PATH, accessToken, shopId, {
    order_sn: orderSn,
  })
  return data.response || null
}

async function fetchEscrowChunk(accessToken, shopId, chunk, map) {
  let failed = 0
  try {
    const data = await shopeeShopPost(
      ESCROW_DETAIL_BATCH_PATH,
      accessToken,
      shopId,
      { order_sn_list: chunk }
    )
    const list = Array.isArray(data.response) ? data.response : []
    for (const row of list) {
      const detail = escrowDetailFromBatchRow(row)
      if (detail?.order_sn) map.set(detail.order_sn, detail)
    }
  } catch (error) {
    console.error('ESCROW BATCH FAILED', error.message)
  }

  const missing = chunk.filter((orderSn) => !map.has(orderSn))
  for (const orderSn of missing) {
    try {
      const detail = await fetchOneEscrowDetail(accessToken, shopId, orderSn)
      if (detail?.order_income) {
        map.set(orderSn, detail)
      } else {
        failed += 1
      }
    } catch (error) {
      failed += 1
      console.error('ESCROW DETAIL FAILED', orderSn, error.message)
    }
  }

  return failed
}

async function fetchEscrowDetailMap(accessToken, shopId, orderSns) {
  const unique = [...new Set(orderSns.filter(Boolean))]
  const map = new Map()
  let failed = 0
  const chunks = []
  for (let i = 0; i < unique.length; i += ESCROW_BATCH_SIZE) {
    chunks.push(unique.slice(i, i + ESCROW_BATCH_SIZE))
  }

  let processed = 0
  for (let i = 0; i < chunks.length; i += ESCROW_BATCH_CONCURRENCY) {
    const slice = chunks.slice(i, i + ESCROW_BATCH_CONCURRENCY)
    const failedParts = await Promise.all(
      slice.map((chunk) => fetchEscrowChunk(accessToken, shopId, chunk, map))
    )
    failed += failedParts.reduce((sum, n) => sum + n, 0)
    processed += slice.reduce((sum, chunk) => sum + chunk.length, 0)
    console.log(`ESCROW ${Math.min(processed, unique.length)}/${unique.length} ok=${map.size} failed=${failed}`)
  }

  return { map, ok: map.size, failed }
}

function applySellerCentreSalesAmounts(mappedRows, escrowMap, previousRows = []) {
  const previousBySn = new Map(
    previousRows.map((row) => [row.order_sn, row])
  )
  let filled = 0
  let reused = 0
  let missing = 0

  for (const row of mappedRows) {
    const computed = sellerCentreSalesFromEscrowDetail(escrowMap.get(row.order_sn))
    if (computed != null) {
      row.sales_amount = computed
      filled += 1
      continue
    }

    const previous = Number(previousBySn.get(row.order_sn)?.sales_amount)
    if (Number.isFinite(previous)) {
      row.sales_amount = previous
      reused += 1
      continue
    }

    row.sales_amount = 0
    missing += 1
  }

  return { filled, reused, missing }
}

async function refreshConnectionToken(supabase, connection) {
  const PARTNER_ID = process.env.SHOPEE_PARTNER_ID
  const PARTNER_KEY = process.env.SHOPEE_PARTNER_KEY
  const shop_id = String(connection.shop_id)
  const refresh_token = connection.refresh_token

  if (!refresh_token) {
    throw new Error('Active Shopee connection is missing refresh_token. Reconnect the shop.')
  }

  const timestamp = Math.floor(Date.now() / 1000)
  const baseStr = `${PARTNER_ID}${TOKEN_REFRESH_PATH}${timestamp}`
  const sign = crypto.createHmac('sha256', PARTNER_KEY).update(baseStr).digest('hex')

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), API_TIMEOUT_MS)

  let data
  try {
    const res = await fetch(
      `${SHOPEE_HOST}${TOKEN_REFRESH_PATH}?partner_id=${PARTNER_ID}&timestamp=${timestamp}&sign=${sign}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          refresh_token,
          shop_id: Number(shop_id),
          partner_id: Number(PARTNER_ID),
        }),
        signal: controller.signal,
      }
    )
    data = await parseShopeeJson(res, TOKEN_REFRESH_PATH)
  } catch (error) {
    if (error.name === 'AbortError') {
      throw new Error(`Shopee API timeout: ${TOKEN_REFRESH_PATH}`)
    }
    throw error
  } finally {
    clearTimeout(timeout)
  }

  if (!data.access_token || !data.refresh_token) {
    throw new Error('Shopee refresh response missing access_token or refresh_token.')
  }

  const expireIn = Number(data.expire_in) || 0
  const tokenExpiredAt = expireIn > 0
    ? new Date(Date.now() + expireIn * 1000).toISOString()
    : null

  const { data: updated, error } = await supabase
    .from('marketplace_connections')
    .update({
      access_token: data.access_token,
      refresh_token: data.refresh_token,
      token_expired_at: tokenExpiredAt,
      last_error: null,
    })
    .eq('id', connection.id)
    .select(CONNECTION_SELECT)
    .single()

  if (error) {
    throw new Error(`Failed to save refreshed Shopee tokens: ${error.message}`)
  }

  return updated
}

function assertOrderListResponse(data) {
  if (!data || typeof data !== 'object' || data.response == null) {
    throw new Error('Shopee get_order_list returned an empty or malformed response.')
  }
  if (!Array.isArray(data.response.order_list)) {
    throw new Error('Shopee get_order_list omitted order_list; empty result is ambiguous.')
  }
  return data.response.order_list
}

function assertOrderDetailResponse(data) {
  if (!data || typeof data !== 'object' || data.response == null) {
    throw new Error('Shopee get_order_detail returned an empty or malformed response.')
  }
  if (!Array.isArray(data.response.order_list)) {
    throw new Error('Shopee get_order_detail omitted order_list; empty result is ambiguous.')
  }
  return data.response.order_list
}

async function fetchOrderSnsByTimeField(accessToken, shopId, timeRangeField, timeFrom, timeTo) {
  const orderSns = []

  for (const range of chunkUnixRanges(timeFrom, timeTo)) {
    let cursor = ''
    let page = 0

    do {
      page += 1
      if (page > MAX_PAGES) {
        throw new Error(
          `Shopee get_order_list exceeded ${MAX_PAGES} pages for ${timeRangeField}.`
        )
      }

      const data = await shopeeShopGet(ORDER_LIST_PATH, accessToken, shopId, {
        time_range_field: timeRangeField,
        time_from: range.timeFrom,
        time_to: range.timeTo,
        page_size: PAGE_SIZE,
        cursor,
      })

      const list = assertOrderListResponse(data)
      for (const order of list) {
        if (order.order_sn) orderSns.push(order.order_sn)
      }

      cursor = data.response?.next_cursor || ''
    } while (cursor)
  }

  return [...new Set(orderSns)]
}

async function fetchOrderDetailChunk(accessToken, shopId, chunk) {
  try {
    const data = await shopeeShopGet(ORDER_DETAIL_PATH, accessToken, shopId, {
      order_sn_list: chunk.join(','),
      response_optional_fields:
        'total_amount,item_list,pay_time,update_time,invoice_data,payment_method,actual_shipping_fee,estimated_shipping_fee,pickup_done_time',
    })
    return assertOrderDetailResponse(data)
  } catch (error) {
    const missing = /order is not found/i.test(error.message || '')
    if (!missing) throw error
    if (chunk.length === 1) {
      console.error('ORDER DETAIL SKIPPED', chunk[0])
      return []
    }
    const recovered = []
    for (const orderSn of chunk) {
      recovered.push(...(await fetchOrderDetailChunk(accessToken, shopId, [orderSn])))
    }
    return recovered
  }
}

async function fetchOrderDetails(accessToken, shopId, orderSns) {
  const chunks = []
  for (let i = 0; i < orderSns.length; i += DETAIL_CHUNK_SIZE) {
    chunks.push(orderSns.slice(i, i + DETAIL_CHUNK_SIZE))
  }

  const details = []
  for (let i = 0; i < chunks.length; i += DETAIL_CONCURRENCY) {
    const slice = chunks.slice(i, i + DETAIL_CONCURRENCY)
    const batch = await Promise.all(
      slice.map((chunk) => fetchOrderDetailChunk(accessToken, shopId, chunk))
    )
    for (const list of batch) {
      details.push(...list)
    }
  }

  return details
}

function mapOrderRow(order, connection, syncedAt) {
  const createUnix = Number(order.create_time) || 0
  const updateUnix = Number(order.update_time) || 0
  const payUnix = Number(order.pay_time) || 0
  const status = order.order_status || null
  const paymentMethod = String(order.payment_method || '').trim()

  const row = {
    connection_id: connection.id,
    shop_id: String(connection.shop_id),
    shop_name: connection.shop_name || null,
    brand: connection.brand || null,
    order_sn: order.order_sn,
    order_status: status,
    currency: order.currency || null,
    create_time: unixToIso(createUnix),
    update_time: unixToIso(updateUnix),
    pay_time: unixToIso(payUnix),
    create_date: toDateStr(createUnix),
    pay_date: toDateStr(payUnix),
    update_date: toDateStr(updateUnix),
    total_amount: Number(order.total_amount) || 0,
    item_count: countProductsSold(order),
    is_cancelled: isCancelledStatus(status),
    raw: order,
    last_synced_at: syncedAt,
  }

  if (paymentMethod) {
    row.payment_method = paymentMethod
  }

  return row
}

function collectAffectedDates(rows) {
  const dates = new Set()
  for (const row of rows) {
    const hybridDate = getHybridDate(row)
    if (hybridDate) dates.add(hybridDate)
    const createDate = row.create_date || jakartaDateFromUnknown(row.create_time)
    const payDate = row.pay_date || jakartaDateFromUnknown(row.pay_time)
    const pickupDate = getPickupDate(row)
    if (createDate) dates.add(createDate)
    if (payDate) dates.add(payDate)
    if (pickupDate) dates.add(pickupDate)
  }
  return [...dates].sort()
}

function emptyDailyRow(tanggal, connection, source = 'shopee_api') {
  return {
    tanggal,
    channel: 'Shopee',
    source,
    omzet: 0,
    pesanan_masuk: 0,
    pesanan_batal: 0,
    jumlah_produk_terjual: 0,
    shop_id: String(connection.shop_id),
    shop_name: connection.shop_name || null,
    brand: connection.brand || null,
  }
}

function finalizeDailyRow(row) {
  const cancel_rate = row.pesanan_masuk > 0
    ? Number(((row.pesanan_batal / row.pesanan_masuk) * 100).toFixed(2))
    : 0
  const aov_order = row.pesanan_masuk > 0
    ? Number((row.omzet / row.pesanan_masuk).toFixed(0))
    : 0

  return {
    ...row,
    omzet: Number(Number(row.omzet).toFixed(0)),
    cancel_rate,
    aov_order,
  }
}

function isZeroDailyRow(row) {
  return (
    Number(row.omzet) === 0 &&
    Number(row.pesanan_masuk) === 0 &&
    Number(row.pesanan_batal) === 0 &&
    Number(row.jumlah_produk_terjual) === 0
  )
}

async function loadExistingOrderDates(supabase, shopId, orderSns) {
  if (!orderSns.length) return []

  const existing = []
  for (let i = 0; i < orderSns.length; i += UPSERT_CHUNK_SIZE) {
    const chunk = orderSns.slice(i, i + UPSERT_CHUNK_SIZE)
    const { data, error } = await supabase
      .from('shopee_orders')
      .select('order_sn, payment_method, create_date, pay_date, update_date, create_time, pay_time, is_cancelled, sales_amount, raw, pickup_done_time:raw->pickup_done_time')
      .eq('shop_id', shopId)
      .in('order_sn', chunk)

    if (error) {
      throw new Error(`Failed to load existing shopee_orders: ${error.message}`)
    }
    existing.push(...(data || []))
  }

  return existing
}

async function upsertOrders(supabase, rows) {
  if (!rows.length) return 0

  let upserted = 0
  for (let i = 0; i < rows.length; i += UPSERT_CHUNK_SIZE) {
    const chunk = rows.slice(i, i + UPSERT_CHUNK_SIZE)
    const { error } = await supabase
      .from('shopee_orders')
      .upsert(chunk, { onConflict: 'shop_id,order_sn' })

    if (error) {
      throw new Error(`Failed to upsert shopee_orders: ${error.message}`)
    }
    upserted += chunk.length
  }

  return upserted
}

async function loadOrdersForDates(supabase, shopId, dates) {
  if (!dates.length) return []

  const unique = new Map()
  const pageSize = 1000
  const sorted = [...new Set(dates)].sort()
  const columns =
    'order_sn, order_status, payment_method, create_date, pay_date, update_date, create_time, pay_time, total_amount, sales_amount, item_count, is_cancelled, shop_id, shop_name, brand, pickup_done_time:raw->pickup_done_time'

  for (const tanggal of sorted) {
    for (const column of ['create_date', 'pay_date', 'update_date']) {
      let from = 0
      while (true) {
        const { data, error } = await supabase
          .from('shopee_orders')
          .select(columns)
          .eq('shop_id', shopId)
          .eq(column, tanggal)
          .order('order_sn', { ascending: true })
          .range(from, from + pageSize - 1)

        if (error) {
          throw new Error(
            `Failed to load shopee_orders for aggregate rebuild: ${error.message}`
          )
        }

        const rows = data || []
        for (const row of rows) {
          if (row.order_sn && !unique.has(row.order_sn)) {
            unique.set(row.order_sn, row)
          }
        }

        if (rows.length < pageSize) break
        from += pageSize
      }
    }
  }

  return [...unique.values()]
}

function rebuildDailyRows(orders, affectedDates, connection, filterId = 'siap_dikirim') {
  const source = sourceForSellerCentreFilter(filterId)
  const byDay = {}
  for (const tanggal of affectedDates) {
    byDay[tanggal] = emptyDailyRow(tanggal, connection, source)
  }

  for (const order of orders) {
    const cohortDate = getSellerCentreDate(order, filterId)
    if (!cohortDate || !byDay[cohortDate]) continue

    const row = byDay[cohortDate]
    row.pesanan_masuk += 1
    if (order.is_cancelled || isCancelledStatus(order.order_status)) {
      row.pesanan_batal += 1
    }
    row.omzet += orderOmzetAmount(order)
    row.jumlah_produk_terjual += Number(order.item_count) || 0
  }

  return affectedDates.map((tanggal) => finalizeDailyRow(byDay[tanggal]))
}

async function saveAffectedDailyRows(supabase, rows) {
  let updatedRows = 0
  let insertedRows = 0
  let skippedZeroInserts = 0
  let skippedLocked = 0
  const lockedDates = loadScDailyLock().dates

  for (const row of rows) {
    if (lockedDates.has(row.tanggal)) {
      skippedLocked += 1
      continue
    }

    const metrics = {
      shop_id: row.shop_id,
      shop_name: row.shop_name,
      brand: row.brand || null,
      omzet: row.omzet,
      pesanan_masuk: row.pesanan_masuk,
      jumlah_produk_terjual: row.jumlah_produk_terjual,
      pesanan_batal: row.pesanan_batal,
      cancel_rate: row.cancel_rate,
      aov_order: row.aov_order,
      source: row.source || 'shopee_api',
    }

    const source = row.source || 'shopee_api'
    let existingQuery = supabase
      .from('penjualan_harian')
      .select('id')
      .eq('tanggal', row.tanggal)
      .eq('channel', 'Shopee')
      .eq('source', source)

    if (row.brand) {
      existingQuery = existingQuery.eq('brand', row.brand)
    }

    const { data: existing, error: findErr } = await existingQuery.limit(1)
    if (findErr) {
      throw new Error(`Failed to query penjualan_harian: ${findErr.message}`)
    }

    let targetId = existing?.[0]?.id

    if (!targetId && source === 'shopee_api' && row.brand) {
      const { data: legacyRows, error: legacyErr } = await supabase
        .from('penjualan_harian')
        .select('id')
        .eq('tanggal', row.tanggal)
        .eq('channel', 'Shopee')
        .eq('source', 'shopee_api')
        .is('brand', null)
        .limit(1)

      if (legacyErr) {
        throw new Error(`Failed to query legacy penjualan_harian: ${legacyErr.message}`)
      }
      targetId = legacyRows?.[0]?.id
    }

    if (targetId) {
      const { error } = await supabase
        .from('penjualan_harian')
        .update(metrics)
        .eq('id', targetId)

      if (error) {
        throw new Error(`Failed to update penjualan_harian: ${error.message}`)
      }
      updatedRows += 1
      continue
    }

    if (isZeroDailyRow(row)) {
      skippedZeroInserts += 1
      continue
    }

    const { error } = await supabase
      .from('penjualan_harian')
      .insert({
        tanggal: row.tanggal,
        channel: 'Shopee',
        source,
        ...metrics,
      })

    if (error) {
      throw new Error(`Failed to insert penjualan_harian: ${error.message}`)
    }
    insertedRows += 1
  }

  return { updatedRows, insertedRows, skippedZeroInserts, skippedLocked }
}

async function markConnectionError(supabase, connectionId, message) {
  if (!connectionId) return
  await supabase
    .from('marketplace_connections')
    .update({ last_error: message })
    .eq('id', connectionId)
}

async function markConnectionSuccess(supabase, connectionId, syncedAt) {
  const { error } = await supabase
    .from('marketplace_connections')
    .update({
      last_sync_at: syncedAt,
      last_error: null,
    })
    .eq('id', connectionId)

  if (error) {
    throw new Error(`Failed to update last_sync_at: ${error.message}`)
  }
}

async function loadActiveConnection(supabase, connectionId) {
  let query = supabase
    .from('marketplace_connections')
    .select(CONNECTION_SELECT)
    .eq('marketplace', 'shopee')
    .eq('status', 'active')

  if (connectionId) {
    query = query.eq('id', connectionId)
  }

  const { data: connections, error } = await query.limit(1)
  if (error) {
    throw new Error(`Failed to load marketplace connection: ${error.message}`)
  }

  const connection = connections?.[0]
  if (!connection) {
    throw new Error('No active Shopee connection found.')
  }
  return connection
}

export async function sync(params = {}) {
  const PARTNER_ID  = process.env.SHOPEE_PARTNER_ID
  const PARTNER_KEY = process.env.SHOPEE_PARTNER_KEY

  if (!PARTNER_ID || !PARTNER_KEY) {
    throw new Error('SHOPEE_PARTNER_ID or SHOPEE_PARTNER_KEY is not set.')
  }

  console.log('SYNC START')

  const supabase = getSupabaseAdmin()
  let connection = await loadActiveConnection(supabase, params.connectionId)

  try {
    if (isTokenExpired(connection.token_expired_at) || params.dateStart || params.dateEnd) {
      connection = await refreshConnectionToken(supabase, connection)
    }

    if (!connection.access_token) {
      throw new Error('Active Shopee connection is missing access_token.')
    }

    const shopId = String(connection.shop_id)
    const windows = resolveSyncWindows(connection.last_sync_at, {
      dateStart: params.dateStart,
      dateEnd: params.dateEnd,
    })
    const syncedAt = new Date().toISOString()

    const incrementalSns = await fetchOrderSnsByTimeField(
      connection.access_token,
      shopId,
      'update_time',
      windows.incremental.timeFrom,
      windows.incremental.timeTo
    )

    const reconcileSns = await fetchOrderSnsByTimeField(
      connection.access_token,
      shopId,
      'create_time',
      windows.reconcile.timeFrom,
      windows.reconcile.timeTo
    )

    const orderSns = [...new Set([...incrementalSns, ...reconcileSns])]
    const orderDetails = orderSns.length
      ? await fetchOrderDetails(connection.access_token, shopId, orderSns)
      : []

    console.log('TOTAL ORDERS', orderDetails.length)

    const mappedRows = orderDetails
      .filter((order) => order.order_sn)
      .map((order) => mapOrderRow(order, connection, syncedAt))

    const previousRows = await loadExistingOrderDates(
      supabase,
      shopId,
      mappedRows.map((row) => row.order_sn)
    )

    const escrow = mappedRows.length
      ? await fetchEscrowDetailMap(
          connection.access_token,
          shopId,
          mappedRows.map((row) => row.order_sn)
        )
      : { map: new Map(), ok: 0, failed: 0 }
    const sales = mappedRows.length
      ? applySellerCentreSalesAmounts(mappedRows, escrow.map, previousRows)
      : { filled: 0, reused: 0, missing: 0 }

    const affectedDates = collectAffectedDates([...previousRows, ...mappedRows])
    const upserted = await upsertOrders(supabase, mappedRows)

    let updatedRows = 0
    let insertedRows = 0
    let skippedZeroInserts = 0
    let skippedLocked = 0

    if (affectedDates.length) {
      const dbOrders = await loadOrdersForDates(supabase, shopId, affectedDates)
      for (const { id: filterId } of SELLER_CENTRE_FILTERS) {
        const dailyRows = rebuildDailyRows(dbOrders, affectedDates, connection, filterId)
        const saved = await saveAffectedDailyRows(supabase, dailyRows)
        updatedRows += saved.updatedRows
        insertedRows += saved.insertedRows
        skippedZeroInserts += saved.skippedZeroInserts
        skippedLocked += saved.skippedLocked || 0
      }
    }

    await markConnectionSuccess(supabase, connection.id, syncedAt)
    console.log('SYNC COMPLETE')

    return {
      success: true,
      connection_id: connection.id,
      shop_id: shopId,
      initial: windows.isInitial,
      explicit_window: windows.explicit,
      incremental_orders: incrementalSns.length,
      reconcile_orders: reconcileSns.length,
      total_orders: mappedRows.length,
      upserted_orders: upserted,
      escrow_ok: escrow.ok,
      escrow_failed: escrow.failed,
      sales_filled: sales.filled,
      sales_reused: sales.reused,
      sales_missing: sales.missing,
      affected_dates: affectedDates,
      updated_rows: updatedRows,
      inserted_rows: insertedRows,
      skipped_zero_inserts: skippedZeroInserts,
      skipped_locked: skippedLocked,
      last_sync_at: syncedAt,
    }
  } catch (error) {
    const message = error?.message || 'Unknown Shopee sync error'
    await markConnectionError(supabase, connection?.id, message)
    throw error
  }
}

export async function rebuildSellerCentreDaily({ dateStart, dateEnd, connectionId } = {}) {
  if (!dateStart || !dateEnd) {
    throw new Error('dateStart and dateEnd are required.')
  }

  const supabase = getSupabaseAdmin()
  const connection = await loadActiveConnection(supabase, connectionId)
  const shopId = String(connection.shop_id)
  const dates = eachIsoDateInclusive(dateStart, dateEnd)
  const dbOrders = await loadOrdersForDates(supabase, shopId, dates)

  let updatedRows = 0
  let insertedRows = 0
  let skippedZeroInserts = 0
  let skippedLocked = 0

  for (const { id: filterId } of SELLER_CENTRE_FILTERS) {
    const dailyRows = rebuildDailyRows(dbOrders, dates, connection, filterId)
    const saved = await saveAffectedDailyRows(supabase, dailyRows)
    updatedRows += saved.updatedRows
    insertedRows += saved.insertedRows
    skippedZeroInserts += saved.skippedZeroInserts
    skippedLocked += saved.skippedLocked || 0
  }

  return {
    success: true,
    shop_id: shopId,
    dateStart,
    dateEnd,
    dates: dates.length,
    orders: dbOrders.length,
    updated_rows: updatedRows,
    inserted_rows: insertedRows,
    skipped_zero_inserts: skippedZeroInserts,
    skipped_locked: skippedLocked,
  }
}

async function saveSellerCentreSalesAmounts(supabase, shopId, rows) {
  if (!rows.length) return 0

  let updated = 0
  const parallel = 20
  for (let i = 0; i < rows.length; i += parallel) {
    const chunk = rows.slice(i, i + parallel)
    const results = await Promise.all(
      chunk.map((row) =>
        supabase
          .from('shopee_orders')
          .update({ sales_amount: row.sales_amount })
          .eq('shop_id', shopId)
          .eq('order_sn', row.order_sn)
      )
    )
    for (const { error } of results) {
      if (error) {
        throw new Error(`Failed to save sales_amount: ${error.message}`)
      }
      updated += 1
    }
  }

  return updated
}

export async function backfillSellerCentreSales({
  dateStart,
  dateEnd,
  connectionId,
} = {}) {
  if (!dateStart || !dateEnd) {
    throw new Error('dateStart and dateEnd are required.')
  }

  const supabase = getSupabaseAdmin()
  let connection = await loadActiveConnection(supabase, connectionId)

  if (isTokenExpired(connection.token_expired_at)) {
    connection = await refreshConnectionToken(supabase, connection)
  }

  const shopId = String(connection.shop_id)
  const dates = eachIsoDateInclusive(dateStart, dateEnd)
  const dbOrders = await loadOrdersForDates(supabase, shopId, dates)
  const escrow = dbOrders.length
    ? await fetchEscrowDetailMap(
        connection.access_token,
        shopId,
        dbOrders.map((order) => order.order_sn)
      )
    : { map: new Map(), ok: 0, failed: 0 }

  const updates = []
  for (const order of dbOrders) {
    const amount = sellerCentreSalesFromEscrowDetail(escrow.map.get(order.order_sn))
    if (amount == null) continue
    order.sales_amount = amount
    updates.push({ order_sn: order.order_sn, sales_amount: amount })
  }

  const salesUpdated = await saveSellerCentreSalesAmounts(supabase, shopId, updates)
  const rebuilt = await rebuildSellerCentreDaily({
    dateStart,
    dateEnd,
    connectionId: connection.id,
  })

  return {
    success: true,
    shop_id: shopId,
    dateStart,
    dateEnd,
    candidates: dbOrders.length,
    escrow_ok: escrow.ok,
    escrow_failed: escrow.failed,
    sales_updated: salesUpdated,
    rebuilt,
  }
}

export async function backfillPickupDoneTimes({
  dateStart,
  dateEnd,
  connectionId,
} = {}) {
  if (!dateStart || !dateEnd) {
    throw new Error('dateStart and dateEnd are required.')
  }

  const supabase = getSupabaseAdmin()
  let connection = await loadActiveConnection(supabase, connectionId)

  if (isTokenExpired(connection.token_expired_at) || dateStart || dateEnd) {
    connection = await refreshConnectionToken(supabase, connection)
  }

  const shopId = String(connection.shop_id)
  const dates = eachIsoDateInclusive(dateStart, dateEnd)
  const dbOrders = await loadOrdersForDates(supabase, shopId, dates)
  const candidates = dbOrders.filter((order) => {
    if (isCodOrder(order)) return false
    const createDate = getCreateDate(order)
    const payDate = getPayDate(order)
    return Boolean(createDate && payDate && createDate !== payDate)
  })

  const details = candidates.length
    ? await fetchOrderDetails(
        connection.access_token,
        shopId,
        candidates.map((order) => order.order_sn)
      )
    : []
  const bySn = new Map(details.map((order) => [order.order_sn, order]))
  const moved = []
  let patched = 0

  for (const order of candidates) {
    const live = bySn.get(order.order_sn)
    const pickupUnix = Number(live?.pickup_done_time) || 0
    if (!pickupUnix) continue

    const { data: existing, error: loadError } = await supabase
      .from('shopee_orders')
      .select('raw')
      .eq('shop_id', shopId)
      .eq('order_sn', order.order_sn)
      .maybeSingle()
    if (loadError) {
      throw new Error(`Failed to load raw for ${order.order_sn}: ${loadError.message}`)
    }

    const raw = {
      ...(existing?.raw && typeof existing.raw === 'object' ? existing.raw : {}),
      pickup_done_time: pickupUnix,
    }
    const { error: saveError } = await supabase
      .from('shopee_orders')
      .update({ raw })
      .eq('shop_id', shopId)
      .eq('order_sn', order.order_sn)
    if (saveError) {
      throw new Error(`Failed to save pickup_done_time for ${order.order_sn}: ${saveError.message}`)
    }

    patched += 1
    const after = { ...order, pickup_done_time: pickupUnix, raw }
    if (shippedBeforeApiPay(after)) {
      moved.push({
        order_sn: order.order_sn,
        create_date: getCreateDate(order),
        pay_date: getPayDate(order),
        pickup_date: getPickupDate(after),
        from: getPayDate(order),
        to: getCreateDate(order),
      })
    }
  }

  const affected = new Set()
  for (const row of moved) {
    if (row.create_date) affected.add(row.create_date)
    if (row.pay_date) affected.add(row.pay_date)
  }
  const affectedDates = [...affected].sort()
  const rebuilt = affectedDates.length
    ? await rebuildSellerCentreDaily({
        dateStart: affectedDates[0],
        dateEnd: affectedDates[affectedDates.length - 1],
        connectionId: connection.id,
      })
    : null

  return {
    success: true,
    shop_id: shopId,
    dateStart,
    dateEnd,
    candidates: candidates.length,
    details: details.length,
    patched,
    moved,
    affected_dates: affectedDates,
    rebuilt,
  }
}

export async function syncAds(params = {}) {
  const PARTNER_ID = process.env.SHOPEE_PARTNER_ID
  const PARTNER_KEY = process.env.SHOPEE_PARTNER_KEY

  if (!PARTNER_ID || !PARTNER_KEY) {
    throw new Error('SHOPEE_PARTNER_ID or SHOPEE_PARTNER_KEY is not set.')
  }

  const supabase = getSupabaseAdmin()
  let connection = await loadActiveConnection(supabase, params.connectionId)

  if (isTokenExpired(connection.token_expired_at) || params.dateStart || params.dateEnd) {
    connection = await refreshConnectionToken(supabase, connection)
  }

  if (!connection.access_token) {
    throw new Error('Active Shopee connection is missing access_token.')
  }

  const today = wibTodayIso()
  const dateEnd = params.dateEnd || today
  const dateStart = params.dateStart || adsDefaultDateStart(today)

  wibDayBounds(dateStart, 'dateStart')
  wibDayBounds(dateEnd, 'dateEnd')
  if (dateStart > dateEnd) {
    throw new Error('dateStart must be on or before dateEnd.')
  }

  const shopId = String(connection.shop_id)
  const chunks = chunkIsoDateRanges(dateStart, dateEnd, ADS_MAX_RANGE_DAYS)
  const mapped = []

  for (const chunk of chunks) {
    let data
    try {
      data = await shopeeShopGet(
        ADS_DAILY_PATH,
        connection.access_token,
        shopId,
        {
          start_date: isoToShopeeAdsDate(chunk.start),
          end_date: isoToShopeeAdsDate(chunk.end),
        }
      )
    } catch (error) {
      const message = error?.message || ''
      if (/date_too_old|error_date_too_old/i.test(message)) {
        console.warn('ADS skip range older than 6 months', chunk)
        continue
      }
      throw error
    }
    const list = Array.isArray(data.response) ? data.response : []
    for (const row of list) {
      mapped.push(...mapAdsDailyRows(row))
    }
  }

  reconcileLockedAdsMonths(mapped)

  const saved = await upsertAdsShopee(supabase, mapped)
  await supabase.from('ads_shopee').delete().eq('nama_kampanye', 'Iklan Lainnya')
  const penjualan = await applyAdsToPenjualanHarian(supabase, mapped)

  console.log('ADS SYNC COMPLETE', {
    dateStart,
    dateEnd,
    days: mapped.length,
    upserted: saved.upserted,
  })

  return {
    success: true,
    shop_id: shopId,
    dateStart,
    dateEnd,
    days: mapped.length,
    upserted: saved.upserted,
    inserted: saved.inserted,
    updated: saved.updated,
    penjualan_harian_dates: penjualan.dates,
    last_sync_at: new Date().toISOString(),
  }
}
