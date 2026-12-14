/**
 * Shopify Admin API provider.
 * Supports Partner app OAuth (Client ID/Secret) or a Custom App Admin token.
 * Writes daily sales into penjualan_harian (channel=Shopify, source=shopify_api).
 * Does not change Shopee OAuth.
 */
import crypto from 'crypto'
import { createClient } from '@supabase/supabase-js'
import { insertChunks, loadByDates, pickDailyId, updateByIds } from '../bulkWrite.js'

const CHANNEL = 'Shopify'
const SOURCE = 'shopify_api'
const API_VERSION = process.env.SHOPIFY_API_VERSION || '2024-10'
const PAGE_SIZE = 250
const MAX_PAGES = 40
const DEFAULT_SCOPES = 'read_orders,read_reports'
const ANALYTICS_API_VERSION = '2026-01'
const SHOPIFY_HTTP_TIMEOUT_MS = 25000
const ANALYTICS_CACHE_TTL_MS = 90_000
const analyticsCache = new Map()
let analyticsChain = Promise.resolve()

function normalizeShop(value) {
  let shop = String(value || '').trim().toLowerCase()
  shop = shop.replace(/^https?:\/\//, '').replace(/\/.*$/, '')
  if (shop && !shop.includes('.')) shop = `${shop}.myshopify.com`
  if (!/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(shop)) {
    throw new Error('Domain toko Shopify tidak valid. Contoh: namatoko.myshopify.com')
  }
  return shop
}

function oauthAppCreds() {
  const apiKey = String(process.env.SHOPIFY_API_KEY || process.env.SHOPIFY_CLIENT_ID || '').trim()
  const apiSecret = String(process.env.SHOPIFY_API_SECRET || process.env.SHOPIFY_CLIENT_SECRET || '').trim()
  const appUrl = String(process.env.NEXT_PUBLIC_APP_URL || '').replace(/\/$/, '')
  return { apiKey, apiSecret, appUrl }
}

function redirectUri(appUrl) {
  return `${appUrl}/api/shopify/callback`
}

function verifyShopifyHmac(searchParams, secret) {
  const hmac = String(searchParams.get('hmac') || '')
  const pairs = []
  for (const [key, value] of searchParams.entries()) {
    if (key === 'hmac' || key === 'signature') continue
    pairs.push(`${key}=${value}`)
  }
  pairs.sort()
  const digest = crypto.createHmac('sha256', secret).update(pairs.join('&')).digest('hex')
  if (digest.length !== hmac.length) return false
  try {
    return crypto.timingSafeEqual(Buffer.from(digest, 'utf8'), Buffer.from(hmac, 'utf8'))
  } catch {
    return false
  }
}

async function loadShopifyAccess() {
  const envShop = String(process.env.SHOPIFY_STORE_DOMAIN || '').trim()
  const envToken = String(process.env.SHOPIFY_ADMIN_ACCESS_TOKEN || '').trim()
  if (envShop && envToken) {
    return { shop: normalizeShop(envShop), accessToken: envToken }
  }

  const supabase = getSupabaseAdmin()
  const { data, error } = await supabase
    .from('marketplace_connections')
    .select('shop_id, access_token, marketplace, partner_id')
    .eq('status', 'active')
    .or('marketplace.eq.shopify,partner_id.eq.shopify')
    .limit(5)

  if (error) {
    throw new Error(`Gagal memuat koneksi Shopify: ${error.message}`)
  }

  const row = (data || []).find((item) => item.access_token && (
    item.marketplace === 'shopify' || item.partner_id === 'shopify'
  ))
  if (row?.shop_id && row?.access_token) {
    return { shop: String(row.shop_id), accessToken: row.access_token }
  }

  throw new Error(
    'Toko Shopify belum terhubung. Buka Hubungkan Shopify, atau kirim Client ID + Client Secret app Kilap Premium Reporting.'
  )
}

function getSupabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !serviceKey) {
    throw new Error('NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is not set.')
  }
  return createClient(url, serviceKey)
}

function wibTodayIso() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' })
}

function wibDateFromIso(iso) {
  if (!iso) return null
  return new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' })
}

function previousMonthStartIso(today) {
  const [year, month] = String(today).slice(0, 7).split('-').map(Number)
  const prevMonth = month === 1 ? 12 : month - 1
  const prevYear = month === 1 ? year - 1 : year
  return `${prevYear}-${String(prevMonth).padStart(2, '0')}-01`
}

function addIsoDays(iso, days) {
  const [year, month, day] = iso.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day + days))
  return date.toISOString().slice(0, 10)
}

function isoWindows(start, end, size) {
  const windows = []
  let cursor = start
  while (cursor <= end) {
    const until = addIsoDays(cursor, size - 1)
    const windowEnd = until > end ? end : until
    windows.push([cursor, windowEnd])
    cursor = addIsoDays(windowEnd, 1)
  }
  return windows
}

function jakartaDayBoundsUtc(isoDate, endOfDay) {
  const suffix = endOfDay ? 'T23:59:59.999+07:00' : 'T00:00:00.000+07:00'
  return new Date(`${isoDate}${suffix}`).toISOString()
}

function parseLinkNext(header) {
  if (!header) return null
  const part = String(header).split(',').map((item) => item.trim())
    .find((item) => item.endsWith('rel="next"') || item.includes('rel="next"'))
  if (!part) return null
  const match = part.match(/<([^>]+)>/)
  return match?.[1] || null
}

function shopifyHttpError(err, fallback) {
  const name = String(err?.name || '')
  const message = String(err?.message || '')
  if (name === 'TimeoutError' || name === 'AbortError' || /aborted|timeout/i.test(message)) {
    return new Error('Shopify tidak merespons. Muat ulang halaman beberapa detik lagi.')
  }
  return err instanceof Error ? err : new Error(fallback || message || 'Shopify request failed')
}

function enqueueAnalytics(task) {
  const run = analyticsChain.then(task, task)
  analyticsChain = run.then(() => undefined, () => undefined)
  return run
}

function readAnalyticsCache(key) {
  const hit = analyticsCache.get(key)
  if (!hit) return null
  if (Date.now() - hit.at > ANALYTICS_CACHE_TTL_MS) {
    analyticsCache.delete(key)
    return null
  }
  return hit.data
}

function writeAnalyticsCache(key, data) {
  analyticsCache.set(key, { at: Date.now(), data })
  return data
}

async function shopifyFetch(url, accessToken) {
  try {
    const res = await fetch(url, {
      cache: 'no-store',
      signal: AbortSignal.timeout(SHOPIFY_HTTP_TIMEOUT_MS),
      headers: {
        'X-Shopify-Access-Token': accessToken,
        Accept: 'application/json',
      },
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) {
      const detail = data?.errors || data?.error || data?.message
      const message = typeof detail === 'string' ? detail : (detail ? JSON.stringify(detail) : `Shopify API HTTP ${res.status}`)
      throw new Error(message)
    }
    return { data, link: res.headers.get('link') }
  } catch (err) {
    throw shopifyHttpError(err, 'Shopify API gagal.')
  }
}

async function fetchOrders({ shop, accessToken, dateStart, dateEnd }) {
  const min = jakartaDayBoundsUtc(dateStart, false)
  const max = jakartaDayBoundsUtc(dateEnd, true)
  const first = new URL(`https://${shop}/admin/api/${API_VERSION}/orders.json`)
  first.searchParams.set('status', 'any')
  first.searchParams.set('fulfillment_status', 'shipped')
  first.searchParams.set('limit', String(PAGE_SIZE))
  first.searchParams.set('created_at_min', min)
  first.searchParams.set('created_at_max', max)
  first.searchParams.set(
    'fields',
    'id,created_at,cancelled_at,cancel_reason,financial_status,fulfillment_status,gateway,payment_gateway_names,current_total_price,total_price,line_items,source_name,fulfillments'
  )

  const orders = []
  let url = first.toString()
  for (let page = 0; page < MAX_PAGES && url; page += 1) {
    const { data, link } = await shopifyFetch(url, accessToken)
    const list = Array.isArray(data.orders) ? data.orders : []
    orders.push(...list)
    url = parseLinkNext(link)
  }
  return orders
}

function productNameKey(title) {
  return String(title || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

function lookupUnitPrice(map, title) {
  const key = productNameKey(title)
  if (!key) return null
  if (map.has(key)) return map.get(key)
  const short = key.slice(0, 36)
  let best = null
  for (const [other, rec] of map) {
    if (other === key) return rec
    if (short && (other.startsWith(short) || key.startsWith(other.slice(0, 36)))) {
      if (!best || other.length < best.key.length) best = { key: other, rec }
    }
  }
  return best?.rec || null
}

function lineDiscountAmount(item) {
  const direct = Number(item?.total_discount) || 0
  const allocated = Array.isArray(item?.discount_allocations)
    ? item.discount_allocations.reduce((sum, row) => sum + (Number(row?.amount) || 0), 0)
    : 0
  return Math.max(direct, allocated)
}

async function fetchOrderUnitPrices({ shop, accessToken, dateStart, dateEnd }) {
  try {
    const min = jakartaDayBoundsUtc(dateStart, false)
    const max = jakartaDayBoundsUtc(dateEnd, true)
    const first = new URL(`https://${shop}/admin/api/${API_VERSION}/orders.json`)
    first.searchParams.set('status', 'any')
    first.searchParams.set('limit', String(PAGE_SIZE))
    first.searchParams.set('created_at_min', min)
    first.searchParams.set('created_at_max', max)
    first.searchParams.set('fields', 'id,created_at,fulfillment_status,line_items')

    const map = new Map()
    let url = first.toString()
    for (let page = 0; page < MAX_PAGES && url; page += 1) {
      const { data, link } = await shopifyFetch(url, accessToken)
      for (const order of Array.isArray(data.orders) ? data.orders : []) {
        const created = String(order.created_at || '')
        for (const item of Array.isArray(order.line_items) ? order.line_items : []) {
          const title = String(item.title || item.name || '').trim()
          const key = productNameKey(title)
          if (!key) continue
          const original = Number(item.price) || 0
          const qty = Number(item.quantity) || 0
          if (!(original > 0) || qty <= 0) continue
          const discounted = Math.max(0, (original * qty - lineDiscountAmount(item)) / qty)
          const rec = map.get(key) || {
            title,
            priceOriginal: 0,
            priceDiscounted: 0,
            at: '',
            levels: new Map(),
          }
          rec.levels.set(original, (rec.levels.get(original) || 0) + qty)
          if (created >= rec.at) {
            rec.priceOriginal = original
            rec.priceDiscounted = discounted
            rec.at = created
          }
          map.set(key, rec)
        }
      }
      url = parseLinkNext(link)
    }
    return map
  } catch (err) {
    console.warn('Shopify unit prices skipped:', err.message)
    return new Map()
  }
}

function financialStatus(order) {
  return String(order?.financial_status || '').toLowerCase()
}

function gatewayBlob(order) {
  const names = Array.isArray(order?.payment_gateway_names) ? order.payment_gateway_names : []
  return [...names, order?.gateway || ''].join(' ').toLowerCase()
}

function isCodOrder(order) {
  return /cash on delivery|\bcod\b/.test(gatewayBlob(order))
}

function isPaidStatus(status) {
  return status === 'paid' || status === 'partially_paid'
}

function isFulfilled(order) {
  return String(order?.fulfillment_status || '').toLowerCase() === 'fulfilled'
}

function dropCents(value) {
  const n = Number(value)
  if (!Number.isFinite(n) || n === 0) return 0
  // Sen Shopify (2 digit terakhir) dibuang per pesanan, contoh 94084.71 → 94084.
  return Math.trunc(n)
}

function orderAmount(order, { original = false } = {}) {
  return dropCents(
    original
      ? (order?.total_price ?? order?.current_total_price)
      : (order?.current_total_price ?? order?.total_price)
  )
}

/**
 * Website Sales hanya mengambil pesanan yang sudah fulfilled.
 * Tanggal = tanggal order (WIB), sama seperti filter tanggal di Shopify Admin.
 * Batal = pesanan fulfilled yang refunded / voided / cancelled.
 * Pesanan yang belum fulfilled tidak disimpan.
 */
export function classifyShopifyOrder(order) {
  const status = financialStatus(order)
  const cancelled = Boolean(order?.cancelled_at) || status === 'voided'
  const cod = isCodOrder(order)

  if (status === 'expired') return 'expired'
  if (status === 'refunded') return 'cancelled'
  if (cod && cancelled) return 'cancelled'
  if (cancelled && !isPaidStatus(status)) return 'expired'
  if (cancelled) return 'cancelled'
  if (isFulfilled(order)) return 'sale'
  return 'ignored'
}

function itemCount(order) {
  const items = Array.isArray(order?.line_items) ? order.line_items : []
  return items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0)
}

function emptyDailyRow(tanggal, shop) {
  return {
    tanggal,
    channel: CHANNEL,
    source: SOURCE,
    omzet: 0,
    pesanan_masuk: 0,
    pesanan_batal: 0,
    omzet_batal: 0,
    pesanan_expired: 0,
    omzet_expired: 0,
    pesanan_lain: 0,
    jumlah_produk_terjual: 0,
    shop_id: shop,
    shop_name: process.env.SHOPIFY_SHOP_NAME || shop,
    brand: process.env.SHOPIFY_BRAND || null,
  }
}

function finalizeDailyRow(row) {
  const realOrders = row.pesanan_masuk + row.pesanan_batal
  const seluruhPesanan = row.pesanan_masuk + row.pesanan_batal + row.pesanan_expired + row.pesanan_lain
  const cancel_rate = realOrders > 0
    ? Number(((row.pesanan_batal / realOrders) * 100).toFixed(2))
    : 0
  const aov_order = seluruhPesanan > 0
    ? Number((row.omzet / seluruhPesanan).toFixed(0))
    : 0
  return {
    ...row,
    omzet: dropCents(row.omzet),
    omzet_batal: dropCents(row.omzet_batal),
    omzet_expired: dropCents(row.omzet_expired),
    cancel_rate,
    aov_order,
  }
}

function aggregateDaily(orders, dateStart, dateEnd, shop) {
  const byDay = new Map()
  const counts = { sale: 0, expired: 0, cancelled: 0, ignored: 0 }
  for (const order of orders) {
    const tanggal = wibDateFromIso(order.created_at)
    if (!tanggal || tanggal < dateStart || tanggal > dateEnd) continue
    if (!isFulfilled(order)) {
      counts.ignored += 1
      continue
    }
    if (!byDay.has(tanggal)) byDay.set(tanggal, emptyDailyRow(tanggal, shop))
    const row = byDay.get(tanggal)
    const bucket = classifyShopifyOrder(order)
    counts[bucket] = (counts[bucket] || 0) + 1
    if (bucket === 'expired') {
      row.pesanan_expired += 1
      row.omzet_expired += orderAmount(order, { original: true })
      continue
    }
    if (bucket === 'cancelled') {
      row.pesanan_batal += 1
      row.omzet_batal += orderAmount(order, { original: true })
      continue
    }
    if (bucket !== 'sale') {
      row.pesanan_lain += 1
      continue
    }
    row.pesanan_masuk += 1
    row.omzet += orderAmount(order)
    row.jumlah_produk_terjual += itemCount(order)
  }
  return {
    rows: [...byDay.values()].map(finalizeDailyRow).sort((a, b) => a.tanggal.localeCompare(b.tanggal)),
    counts,
  }
}

async function removeDaysWithoutFulfilled(supabase, dateStart, dateEnd, keptDates) {
  const { data, error } = await supabase
    .from('penjualan_harian')
    .select('id, tanggal')
    .eq('channel', CHANNEL)
    .eq('source', SOURCE)
    .gte('tanggal', dateStart)
    .lte('tanggal', dateEnd)

  if (error) throw new Error(`Failed to query penjualan_harian: ${error.message}`)

  const stale = (data || []).filter((row) => !keptDates.has(row.tanggal)).map((row) => row.id)
  for (let index = 0; index < stale.length; index += 100) {
    const chunk = stale.slice(index, index + 100)
    const { error: deleteError } = await supabase.from('penjualan_harian').delete().in('id', chunk)
    if (deleteError) throw new Error(`Failed to delete penjualan_harian: ${deleteError.message}`)
  }
  return stale.length
}

async function upsertPenjualanHarian(supabase, rows) {
  const existing = await loadByDates(supabase, 'penjualan_harian', 'id,tanggal,source', {
    channel: CHANNEL,
    source: SOURCE,
    dates: rows.map((row) => row.tanggal),
  })
  const updates = []
  const inserts = []
  for (const row of rows) {
    const metrics = {
      shop_id: row.shop_id,
      shop_name: row.shop_name,
      brand: row.brand,
      omzet: row.omzet,
      pesanan_masuk: row.pesanan_masuk,
      jumlah_produk_terjual: row.jumlah_produk_terjual,
      pesanan_batal: row.pesanan_batal,
      cancel_rate: row.cancel_rate,
      aov_order: row.aov_order,
      // penjualan_harian has no pesanan_expired/omzet_expired/omzet_batal columns yet.
      jumlah_gagal_pickup: row.pesanan_expired,
      jumlah_chat_masuk: row.omzet_expired,
      apv_produk: row.omzet_batal,
      basket_size: row.pesanan_lain,
      source: SOURCE,
    }
    const id = pickDailyId(existing, { tanggal: row.tanggal, source: SOURCE })
    if (id) updates.push({ id, fields: metrics })
    else if (row.pesanan_masuk || row.omzet || row.pesanan_expired || row.pesanan_batal || row.pesanan_lain) {
      inserts.push({ tanggal: row.tanggal, channel: CHANNEL, source: SOURCE, ...metrics })
    }
  }
  await updateByIds(supabase, 'penjualan_harian', updates, 'Failed to update penjualan_harian')
  await insertChunks(supabase, 'penjualan_harian', inserts, 'Failed to insert penjualan_harian')
  return { inserted: inserts.length, updated: updates.length }
}

export async function connect(params = {}) {
  const { apiKey, apiSecret, appUrl } = oauthAppCreds()
  if (!apiKey || !apiSecret) {
    throw new Error(
      'SHOPIFY_API_KEY / SHOPIFY_API_SECRET belum diset. Di Partner Dashboard app Kilap Premium Reporting buka Settings → Client ID dan Client Secret, lalu kirim ke sini.'
    )
  }
  if (!appUrl) {
    throw new Error('NEXT_PUBLIC_APP_URL is not set.')
  }

  const shopParam = params.searchParams?.get?.('shop') ?? params.shop ?? process.env.SHOPIFY_STORE_DOMAIN
  const shop = normalizeShop(shopParam)
  const scopes = shopifyScopes()
  const redirect = redirectUri(appUrl)
  const state = crypto.randomBytes(12).toString('hex')
  const authUrl = (
    `https://${shop}/admin/oauth/authorize` +
    `?client_id=${encodeURIComponent(apiKey)}` +
    `&scope=${encodeURIComponent(scopes)}` +
    `&redirect_uri=${encodeURIComponent(redirect)}` +
    `&state=${state}`
  )
  return { success: true, authUrl, shop, redirect }
}

export async function callback(params = {}) {
  const { apiKey, apiSecret, appUrl } = oauthAppCreds()
  if (!apiKey || !apiSecret) {
    throw new Error('SHOPIFY_API_KEY / SHOPIFY_API_SECRET belum diset.')
  }

  const searchParams = params.searchParams
  const shop = normalizeShop(searchParams?.get?.('shop') ?? searchParams?.shop)
  const code = String(searchParams?.get?.('code') ?? searchParams?.code ?? '')
  if (!code) {
    throw new Error('Shopify callback missing code.')
  }
  if (!verifyShopifyHmac(searchParams, apiSecret)) {
    throw new Error('Shopify HMAC tidak valid.')
  }

  const res = await fetch(`https://${shop}/admin/oauth/access_token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_id: apiKey,
      client_secret: apiSecret,
      code,
    }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok || !data.access_token) {
    throw new Error(data?.error_description || data?.error || 'Gagal menukar code Shopify menjadi token.')
  }

  await saveShopifyConnection({
    shop,
    accessToken: data.access_token,
  })

  return {
    success: true,
    connected: true,
    shop_id: shop,
    redirectTo: `${appUrl || ''}/website-sales`,
  }
}

async function saveShopifyConnection({ shop, accessToken }) {
  const supabase = getSupabaseAdmin()
  const payload = {
    shop_id: shop,
    shop_name: shop,
    partner_id: 'shopify',
    access_token: accessToken,
    refresh_token: null,
    token_expired_at: null,
    status: 'active',
    last_error: null,
  }

  const attempts = ['shopify', 'tokopedia']
  let lastError = null
  for (const marketplace of attempts) {
    const { error } = await supabase
      .from('marketplace_connections')
      .upsert(
        { ...payload, marketplace },
        { onConflict: 'marketplace,shop_id' }
      )
    if (!error) return marketplace
    lastError = error
    if (!/marketplace_connections_marketplace_check|check constraint/i.test(error.message || '')) {
      break
    }
  }

  throw new Error(`Gagal menyimpan koneksi Shopify: ${lastError?.message || 'unknown error'}`)
}

export async function refreshToken() {
  return { status: 'ok', message: 'Shopify Admin API token custom app tidak perlu refresh.' }
}

export async function disconnect() {
  return { status: 'todo', message: 'Cabut token di Shopify Admin → Apps → Develop apps.' }
}

function shopifyScopes() {
  const configured = String(process.env.SHOPIFY_SCOPES || DEFAULT_SCOPES)
  const parts = new Set(configured.split(/[,\s]+/).map((item) => item.trim()).filter(Boolean))
  parts.add('read_orders')
  parts.add('read_reports')
  return [...parts].join(',')
}

function assertIsoDate(value, label) {
  const text = String(value || '')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    throw new Error(`${label} harus tanggal YYYY-MM-DD.`)
  }
  return text
}

function shopifyqlCell(value, dataType) {
  const type = String(dataType || '').toUpperCase()
  if (
    type === 'STRING'
    || type === 'IDENTITY'
    || type.includes('TIMESTAMP')
    || type.includes('DAY')
    || type.includes('MONTH')
    || type.includes('HOUR')
  ) {
    return value == null ? '' : String(value)
  }
  if (type === 'PERCENT' || type === 'MONEY' || type === 'INTEGER' || type === 'DECIMAL' || type === 'FLOAT') {
    const n = Number(value)
    if (!Number.isFinite(n)) return 0
    return type === 'PERCENT' && Math.abs(n) <= 1 ? n * 100 : n
  }
  if (typeof value === 'number') return value
  if (typeof value === 'string' && /^-?\d+(\.\d+)?$/.test(value.trim())) return Number(value)
  return value == null ? '' : String(value)
}

function shopifyqlTable(node) {
  if (node?.parseErrors?.length) {
    throw new Error(node.parseErrors.join('; '))
  }
  const columns = node?.tableData?.columns || []
  const types = Object.fromEntries(columns.map((col) => [col.name, col.dataType]))
  const totals = {}
  const rows = (node?.tableData?.rows || []).map((row) => {
    const out = {}
    for (const [key, value] of Object.entries(row || {})) {
      if (key.endsWith('__totals')) {
        const base = key.slice(0, -'__totals'.length)
        if (totals[base] == null) totals[base] = shopifyqlCell(value, types[base] || types[key])
        continue
      }
      out[key] = shopifyqlCell(value, types[key])
    }
    return out
  })
  return { rows, totals }
}

function shopifyqlRows(node) {
  return shopifyqlTable(node).rows
}

function shopifyDayKey(row) {
  const text = String(row?.day || row?.date || row?.hour || '').slice(0, 10)
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : ''
}

function websiteDailySeries(parts) {
  const map = new Map()
  const ensure = (tanggal) => {
    if (!map.has(tanggal)) {
      map.set(tanggal, {
        tanggal,
        sessions: 0,
        visitors: 0,
        organicSessions: 0,
        adsSessions: 0,
        socialSessions: 0,
        addToCart: 0,
        checkout: 0,
        purchases: 0,
        orders: 0,
        revenue: 0,
      })
    }
    return map.get(tanggal)
  }
  const add = (rows, apply) => {
    for (const row of rows || []) {
      const tanggal = shopifyDayKey(row)
      if (!tanggal) continue
      apply(ensure(tanggal), row)
    }
  }
  add(parts.funnel, (bucket, row) => {
    bucket.sessions += Number(row.sessions) || 0
    bucket.visitors += Number(row.online_store_visitors) || 0
  })
  add(parts.checkout, (bucket, row) => {
    bucket.addToCart += Number(row.sessions_with_cart_additions) || 0
    bucket.checkout += Number(row.sessions_that_reached_checkout) || 0
    bucket.purchases += Number(row.sessions_that_completed_checkout) || 0
  })
  add(parts.organic, (bucket, row) => {
    bucket.organicSessions += Number(row.sessions) || 0
  })
  add(parts.ads, (bucket, row) => {
    bucket.adsSessions += Number(row.sessions) || 0
  })
  add(parts.social, (bucket, row) => {
    bucket.socialSessions += Number(row.sessions) || 0
  })
  add(parts.revenue, (bucket, row) => {
    bucket.orders += Number(row.orders) || 0
    bucket.revenue += Number(row.net_sales) || 0
  })
  return [...map.values()]
    .sort((a, b) => a.tanggal.localeCompare(b.tanggal))
    .map((row) => ({
      ...row,
      addToCartRate: row.sessions > 0 ? Number(((row.addToCart / row.sessions) * 100).toFixed(2)) : 0,
      checkoutRate: row.sessions > 0 ? Number(((row.checkout / row.sessions) * 100).toFixed(2)) : 0,
      conversionRate: row.sessions > 0 ? Number(((row.purchases / row.sessions) * 100).toFixed(2)) : 0,
    }))
}

function periodMetric(totals, rows, field) {
  if (totals?.[field] != null && totals[field] !== '') return Number(totals[field]) || 0
  return rows.reduce((sum, row) => sum + (Number(row[field]) || 0), 0)
}

function sessionReferrerLabel(source, name) {
  const rawName = String(name ?? '').trim()
  const rawSource = String(source ?? '').trim()
  const empty = (value) => !value || value.toLowerCase() === 'null'
  if (!empty(rawName)) return rawName
  if (!empty(rawSource)) return rawSource
  return '(langsung)'
}

function referrerBucket(name) {
  const key = String(name || '').trim().toLowerCase()
  if (key === 'google') return 'organic'
  if (key === 'facebook') return 'ads'
  if (key === 'instagram') return 'social'
  return ''
}

function salesReferrerName(value) {
  const raw = String(value ?? '').trim()
  if (!raw || raw.toLowerCase() === 'null' || raw.toLowerCase() === 'unattributed') return '(langsung)'
  return raw
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function uniqueErrorText(errors) {
  return [...new Set((errors || []).map((item) => String(item?.message || '').trim()).filter(Boolean))].join(' ')
}

function isShopifyThrottled(payload) {
  const text = uniqueErrorText(payload?.errors)
  if (/rate limited|throttled/i.test(text)) return true
  return (payload?.errors || []).some((item) => String(item?.extensions?.code || '').toUpperCase() === 'THROTTLED')
}

function throttleWaitMs(payload) {
  for (const item of payload?.errors || []) {
    const resetAt = item?.extensions?.cost?.windowResetAt
    const ms = Date.parse(resetAt) - Date.now()
    if (Number.isFinite(ms) && ms > 0) return Math.min(Math.max(ms + 250, 1000), 20000)
  }
  return 8000
}

function analyticsQuery(keys) {
  const varDefs = keys.map((key) => `$${key}: String!`).join('\n  ')
  const fields = keys.map((key) => `
  ${key}: shopifyqlQuery(query: $${key}) {
    tableData { columns { name dataType displayName } rows }
    parseErrors
  }`).join('')
  return `query WebsiteAnalytics(\n  ${varDefs}\n) {${fields}\n}`
}

async function shopifyqlBatch(shop, accessToken, namedQueries) {
  const keys = Object.keys(namedQueries)
  const query = analyticsQuery(keys)
  let waitMs = 0
  for (let attempt = 0; attempt < 4; attempt += 1) {
    if (waitMs) await sleep(waitMs)
    const payload = await shopifyGraphql({ shop, accessToken, query, variables: namedQueries })
    const text = uniqueErrorText(payload.errors)
    if (!text) return payload.data || {}
    if (/read_reports|protected customer data|access denied/i.test(text)) {
      const error = new Error('Shopify belum mengizinkan laporan sesi. Tambahkan scope read_reports dan Protected customer data level 2 di app Partner, lalu hubungkan ulang toko.')
      error.needsScope = true
      throw error
    }
    if (!isShopifyThrottled(payload)) throw new Error(text)
    waitMs = throttleWaitMs(payload)
  }
  throw new Error('Shopify sedang membatasi permintaan laporan sesi. Tunggu sebentar, lalu muat ulang halaman.')
}

async function shopifyGraphql({ shop, accessToken, query, variables }) {
  try {
    const res = await fetch(`https://${shop}/admin/api/${ANALYTICS_API_VERSION}/graphql.json`, {
      method: 'POST',
      cache: 'no-store',
      signal: AbortSignal.timeout(SHOPIFY_HTTP_TIMEOUT_MS),
      headers: {
        'X-Shopify-Access-Token': accessToken,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ query, variables }),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) {
      const detail = data?.errors || data?.error || data?.message
      throw new Error(typeof detail === 'string' ? detail : (detail ? JSON.stringify(detail) : `Shopify GraphQL HTTP ${res.status}`))
    }
    return data
  } catch (err) {
    throw shopifyHttpError(err, 'Shopify GraphQL gagal.')
  }
}

function truthyFlag(value) {
  return value === true || value === '1' || value === 1
}

function includeProductsFlag(params = {}) {
  if (params.includeProducts === false || params.products === '0' || params.products === 0) return false
  return params.products !== false
}

export async function getWebsiteAnalytics(params = {}) {
  const today = wibTodayIso()
  const dateEnd = assertIsoDate(params.dateEnd || today, 'dateEnd')
  const dateStart = assertIsoDate(params.dateStart || previousMonthStartIso(today), 'dateStart')
  const detail = truthyFlag(params.detail)
  const includeProducts = includeProductsFlag(params)
  const dailySources = truthyFlag(params.dailySources)
  const cacheKey = `${dateStart}|${dateEnd}|${detail ? 1 : 0}|${includeProducts ? 1 : 0}|${dailySources ? 1 : 0}`
  const cached = readAnalyticsCache(cacheKey)
  if (cached) return cached
  return enqueueAnalytics(async () => {
    const again = readAnalyticsCache(cacheKey)
    if (again) return again
    const started = Date.now()
    const result = await fetchWebsiteAnalytics({ dateStart, dateEnd, detail, includeProducts, dailySources })
    console.info(`Shopify website analytics ${dateStart}..${dateEnd} · ${Date.now() - started}ms · products=${includeProducts ? 1 : 0}`)
    return writeAnalyticsCache(cacheKey, result)
  })
}

async function fetchWebsiteAnalytics({ dateStart, dateEnd, detail, includeProducts = true, dailySources = false }) {
  if (dateStart > dateEnd) throw new Error('dateStart harus sebelum atau sama dengan dateEnd.')
  const { shop, accessToken } = await loadShopifyAccess()
  const period = `SINCE ${dateStart} UNTIL ${dateEnd}`
  const sessionWhere = `WHERE human_or_bot_session IN ('human', 'bot')`
  const humanWhere = `WHERE human_or_bot_session = 'human'`
  const variables = {
    funnel: `FROM sessions SHOW online_store_visitors, sessions ${sessionWhere} TIMESERIES day WITH TOTALS ${period} ORDER BY sessions DESC LIMIT 1000`,
    referrers: `FROM sessions SHOW online_store_visitors, sessions ${sessionWhere} GROUP BY referrer_source, referrer_name WITH TOTALS ${period} ORDER BY sessions DESC LIMIT 1000`,
    utm: `FROM sessions SHOW utm_source, utm_medium, utm_campaign, sessions, online_store_visitors ${sessionWhere} GROUP BY utm_source, utm_medium, utm_campaign ${period} ORDER BY sessions DESC LIMIT 200`,
    sales: `FROM sales SHOW orders, gross_sales, discounts, returns, net_sales, average_order_value WHERE order_fulfillment_status = 'Fulfilled' ${period}`,
    checkout: `FROM sessions SHOW sessions, sessions_with_cart_additions, sessions_that_reached_checkout, sessions_that_completed_checkout, conversion_rate ${humanWhere} TIMESERIES day WITH TOTALS ${period} ORDER BY day ASC LIMIT 1000`,
  }
  if (includeProducts) {
    variables.products = `FROM sales SHOW product_title, orders, net_items_sold, gross_sales, discounts, returns, net_sales, average_order_value WHERE order_fulfillment_status = 'Fulfilled' GROUP BY product_title ${period} ORDER BY net_sales DESC LIMIT 100`
  }
  if (detail) {
    variables.revenue = `FROM sales SHOW referring_channel, orders, net_sales WHERE order_fulfillment_status = 'Fulfilled' GROUP BY referring_channel ${period} ORDER BY net_sales DESC LIMIT 50`
    variables.landing = `FROM sessions SHOW referrer_name, landing_page_path, landing_page_url, sessions, online_store_visitors ${sessionWhere} GROUP BY referrer_name, landing_page_path, landing_page_url ${period} ORDER BY sessions DESC LIMIT 150`
  }
  const batches = includeProducts
    ? [['funnel', 'checkout'], ['referrers', 'utm'], ['sales', 'products']]
    : [['funnel', 'checkout'], ['referrers', 'utm']]
  if (detail) batches.push(['revenue', 'landing'])
  const data = {}
  const unitPricePromise = includeProducts
    ? fetchOrderUnitPrices({ shop, accessToken, dateStart, dateEnd })
    : Promise.resolve(new Map())
  for (const keys of batches) {
    const slice = Object.fromEntries(keys.map((key) => [key, variables[key]]))
    Object.assign(data, await shopifyqlBatch(shop, accessToken, slice))
  }
  const unitPrices = await unitPricePromise
  const funnelTable = shopifyqlTable(data.funnel)
  const checkoutTable = shopifyqlTable(data.checkout)
  const salesRow = shopifyqlRows(data.sales)[0] || {}
  const referrers = shopifyqlRows(data.referrers).map((row) => {
    const source = String(row.referrer_source || '').trim()
    const name = sessionReferrerLabel(source, row.referrer_name)
    return {
      name,
      source,
      bucket: referrerBucket(name),
      sessions: Number(row.sessions) || 0,
      visitors: Number(row.online_store_visitors) || 0,
    }
  })
  const traffic = referrers.reduce((acc, row) => {
    if (!row.bucket) return acc
    acc[row.bucket].sessions += row.sessions
    acc[row.bucket].visitors += row.visitors
    return acc
  }, {
    organic: { sessions: 0, visitors: 0 },
    ads: { sessions: 0, visitors: 0 },
    social: { sessions: 0, visitors: 0 },
  })
  let channelDaily = {}
  if (detail) {
    try {
      channelDaily = await shopifyqlBatch(shop, accessToken, {
        organicDaily: `FROM sessions SHOW sessions ${sessionWhere} AND referrer_name = 'google' TIMESERIES day ${period} ORDER BY day ASC LIMIT 400`,
        adsDaily: `FROM sessions SHOW sessions ${sessionWhere} AND referrer_name = 'facebook' TIMESERIES day ${period} ORDER BY day ASC LIMIT 400`,
        socialDaily: `FROM sessions SHOW sessions ${sessionWhere} AND referrer_name = 'instagram' TIMESERIES day ${period} ORDER BY day ASC LIMIT 400`,
        revenueDaily: `FROM sales SHOW orders, net_sales WHERE order_fulfillment_status = 'Fulfilled' TIMESERIES day ${period} ORDER BY day ASC LIMIT 400`,
      })
    } catch (error) {
      console.warn(`Shopify seri harian: ${error.message}`)
    }
  }
  const safeRows = (node) => {
    if (!node || node.parseErrors?.length) return []
    try {
      return shopifyqlRows(node)
    } catch {
      return []
    }
  }
  const daily = websiteDailySeries({
    funnel: funnelTable.rows,
    checkout: checkoutTable.rows,
    organic: safeRows(channelDaily.organicDaily),
    ads: safeRows(channelDaily.adsDaily),
    social: safeRows(channelDaily.socialDaily),
    revenue: safeRows(channelDaily.revenueDaily),
  })
  let referrerDaily = []
  if (dailySources) {
    try {
      referrerDaily = await loadReferrerDaily(shop, accessToken, dateStart, dateEnd, sessionWhere)
    } catch (error) {
      console.warn(`Shopify traffic source harian: ${error.message}`)
    }
  }
  const visitors = periodMetric(funnelTable.totals, funnelTable.rows, 'online_store_visitors')
  const sessions = periodMetric(funnelTable.totals, funnelTable.rows, 'sessions')
  const addToCart = periodMetric(checkoutTable.totals, checkoutTable.rows, 'sessions_with_cart_additions')
  const checkout = periodMetric(checkoutTable.totals, checkoutTable.rows, 'sessions_that_reached_checkout')
  const orders = Number(salesRow.orders) || 0
  const revenue = Number(salesRow.net_sales) || 0
  return {
    success: true,
    shop,
    dateStart,
    dateEnd,
    daily,
    referrerDaily,
    funnel: {
      visitors,
      sessions,
      addToCart,
      checkout,
      purchases: 0,
      checkoutRate: sessions > 0 ? (checkout / sessions) * 100 : 0,
      conversionRate: 0,
      orders,
      grossSales: Number(salesRow.gross_sales) || 0,
      discounts: Number(salesRow.discounts) || 0,
      returns: Number(salesRow.returns) || 0,
      revenue,
      aov: orders > 0 ? revenue / orders : (Number(salesRow.average_order_value) || 0),
      organicSessions: traffic.organic.sessions,
      adsSessions: traffic.ads.sessions,
      socialSessions: traffic.social.sessions,
    },
    referrers,
    utm: shopifyqlRows(data.utm).map((row) => ({
      source: String(row.utm_source || '').trim() || '(kosong)',
      medium: String(row.utm_medium || '').trim() || '(kosong)',
      campaign: String(row.utm_campaign || '').trim() || '(kosong)',
      sessions: Number(row.sessions) || 0,
      visitors: Number(row.online_store_visitors) || 0,
      addToCart: Number(row.sessions_with_cart_additions) || 0,
      checkout: Number(row.sessions_that_reached_checkout) || 0,
      purchases: Number(row.sessions_that_completed_checkout) || 0,
      conversionRate: Number(row.conversion_rate) || 0,
    })),
    products: shopifyqlRows(data.products).flatMap((row) => {
      const title = String(row.product_title || '').trim()
      if (!title) return []
      const items = Number(row.net_items_sold) || 0
      const gross = Number(row.gross_sales) || 0
      const unit = lookupUnitPrice(unitPrices, title)
      const levels = unit ? [...unit.levels.keys()].sort((a, b) => a - b) : []
      return [{
        title,
        orders: Number(row.orders) || 0,
        items,
        gross,
        discounts: Number(row.discounts) || 0,
        returns: Number(row.returns) || 0,
        net: Number(row.net_sales) || 0,
        aov: Number(row.average_order_value) || 0,
        priceOriginal: unit?.priceOriginal > 0 ? unit.priceOriginal : null,
        priceDiscounted: unit?.priceDiscounted > 0 ? unit.priceDiscounted : null,
        priceChanged: levels.length > 1,
        priceLevels: levels,
      }]
    }),
    revenueByReferrer: detail ? mergeSalesReferrers(shopifyqlRows(data.revenue)) : [],
    landingPages: detail ? shopifyqlRows(data.landing).map((row) => ({
      referrer: String(row.referrer_name || '').trim() || '(langsung)',
      path: String(row.landing_page_path || '').trim() || '/',
      url: String(row.landing_page_url || '').trim(),
      sessions: Number(row.sessions) || 0,
      visitors: Number(row.online_store_visitors) || 0,
    })) : [],
  }
}

async function loadReferrerDaily(shop, accessToken, dateStart, dateEnd, sessionWhere) {
  const queryFor = (since, until) => (
    `FROM sessions SHOW online_store_visitors, sessions ${sessionWhere} GROUP BY referrer_source, referrer_name TIMESERIES day SINCE ${since} UNTIL ${until} ORDER BY day ASC LIMIT 1000`
  )
  const read = async (since, until) => {
    const data = await shopifyqlBatch(shop, accessToken, { referrerDaily: queryFor(since, until) })
    const node = data.referrerDaily
    if (node?.parseErrors?.length) throw new Error(node.parseErrors.join('; '))
    return shopifyqlRows(node)
  }
  let raw = await read(dateStart, dateEnd)
  // shortcut: ShopifyQL stops at 1000 rows, so a long range is re-read in 7-day windows
  if (raw.length >= 1000 && dateStart < dateEnd) {
    raw = []
    for (const [since, until] of isoWindows(dateStart, dateEnd, 7)) {
      raw.push(...await read(since, until))
    }
  }
  const merged = new Map()
  for (const row of raw) {
    const tanggal = shopifyDayKey(row)
    if (!tanggal) continue
    const source = String(row.referrer_source || '').trim()
    const name = sessionReferrerLabel(source, row.referrer_name)
    const key = `${tanggal}\n${source}\n${name}`
    const current = merged.get(key) || {
      tanggal,
      source,
      name,
      bucket: referrerBucket(name),
      sessions: 0,
      visitors: 0,
    }
    current.sessions += Number(row.sessions) || 0
    current.visitors += Number(row.online_store_visitors) || 0
    merged.set(key, current)
  }
  return [...merged.values()].sort((a, b) => a.tanggal.localeCompare(b.tanggal) || b.sessions - a.sessions)
}

function mergeSalesReferrers(rows) {
  const map = new Map()
  for (const row of rows) {
    const name = salesReferrerName(row.referring_channel)
    const current = map.get(name) || { name, orders: 0, revenue: 0 }
    current.orders += Number(row.orders) || 0
    current.revenue += Number(row.net_sales) || 0
    map.set(name, current)
  }
  return [...map.values()].sort((a, b) => b.revenue - a.revenue || b.orders - a.orders)
}

export async function sync(params = {}) {
  const { shop, accessToken } = await loadShopifyAccess()
  const today = wibTodayIso()
  const dateEnd = params.dateEnd || today
  const dateStart = params.dateStart || previousMonthStartIso(today)
  if (dateStart > dateEnd) {
    throw new Error('dateStart must be on or before dateEnd.')
  }

  const orders = await fetchOrders({ shop, accessToken, dateStart, dateEnd })
  const { rows, counts } = aggregateDaily(orders, dateStart, dateEnd, shop)
  const supabase = getSupabaseAdmin()
  const saved = await upsertPenjualanHarian(supabase, rows)
  const removed = await removeDaysWithoutFulfilled(supabase, dateStart, dateEnd, new Set(rows.map((row) => row.tanggal)))

  return {
    success: true,
    shop_id: shop,
    dateStart,
    dateEnd,
    total_orders: orders.length,
    sale_orders: counts.sale,
    expired_orders: counts.expired,
    cancelled_orders: counts.cancelled,
    ignored_orders: counts.ignored,
    synced_days: rows.length,
    inserted_rows: saved.inserted,
    updated_rows: saved.updated,
    removed_rows: removed,
  }
}
