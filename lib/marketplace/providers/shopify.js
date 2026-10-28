/**
 * Shopify Admin API provider.
 * Supports Partner app OAuth (Client ID/Secret) or a Custom App Admin token.
 * Writes daily sales into penjualan_harian (channel=Shopify, source=shopify_api).
 * Does not change Shopee OAuth.
 */
import crypto from 'crypto'
import { createClient } from '@supabase/supabase-js'

const CHANNEL = 'Shopify'
const SOURCE = 'shopify_api'
const API_VERSION = process.env.SHOPIFY_API_VERSION || '2024-10'
const PAGE_SIZE = 250
const MAX_PAGES = 40
const DEFAULT_SCOPES = 'read_orders'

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

async function shopifyFetch(url, accessToken) {
  const res = await fetch(url, {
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
}

async function fetchOrders({ shop, accessToken, dateStart, dateEnd }) {
  const min = jakartaDayBoundsUtc(dateStart, false)
  const max = jakartaDayBoundsUtc(dateEnd, true)
  const first = new URL(`https://${shop}/admin/api/${API_VERSION}/orders.json`)
  first.searchParams.set('status', 'any')
  first.searchParams.set('limit', String(PAGE_SIZE))
  first.searchParams.set('created_at_min', min)
  first.searchParams.set('created_at_max', max)
  first.searchParams.set(
    'fields',
    'id,created_at,cancelled_at,financial_status,current_total_price,total_price,line_items'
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

function isCancelled(order) {
  if (order?.cancelled_at) return true
  const status = String(order?.financial_status || '').toLowerCase()
  return status === 'voided' || status === 'refunded'
}

function orderAmount(order) {
  const n = Number(order?.current_total_price ?? order?.total_price)
  return Number.isFinite(n) ? n : 0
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
    jumlah_produk_terjual: 0,
    shop_id: shop,
    shop_name: process.env.SHOPIFY_SHOP_NAME || shop,
    brand: process.env.SHOPIFY_BRAND || null,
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

function aggregateDaily(orders, dateStart, dateEnd, shop) {
  const byDay = new Map()
  for (const order of orders) {
    const tanggal = wibDateFromIso(order.created_at)
    if (!tanggal || tanggal < dateStart || tanggal > dateEnd) continue
    if (!byDay.has(tanggal)) byDay.set(tanggal, emptyDailyRow(tanggal, shop))
    const row = byDay.get(tanggal)
    row.pesanan_masuk += 1
    if (isCancelled(order)) {
      row.pesanan_batal += 1
      continue
    }
    row.omzet += orderAmount(order)
    row.jumlah_produk_terjual += itemCount(order)
  }
  return [...byDay.values()].map(finalizeDailyRow).sort((a, b) => a.tanggal.localeCompare(b.tanggal))
}

async function upsertPenjualanHarian(supabase, rows) {
  let inserted = 0
  let updated = 0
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
      source: SOURCE,
    }

    const { data: existing, error: findErr } = await supabase
      .from('penjualan_harian')
      .select('id')
      .eq('tanggal', row.tanggal)
      .eq('channel', CHANNEL)
      .eq('source', SOURCE)
      .limit(1)

    if (findErr) throw new Error(`Failed to query penjualan_harian: ${findErr.message}`)

    if (existing?.[0]?.id) {
      const { error } = await supabase.from('penjualan_harian').update(metrics).eq('id', existing[0].id)
      if (error) throw new Error(`Failed to update penjualan_harian: ${error.message}`)
      updated += 1
      continue
    }

    if (!row.pesanan_masuk && !row.omzet) continue

    const { error } = await supabase.from('penjualan_harian').insert({
      tanggal: row.tanggal,
      channel: CHANNEL,
      source: SOURCE,
      ...metrics,
    })
    if (error) throw new Error(`Failed to insert penjualan_harian: ${error.message}`)
    inserted += 1
  }
  return { inserted, updated }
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
  const scopes = String(process.env.SHOPIFY_SCOPES || DEFAULT_SCOPES).trim()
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

export async function sync(params = {}) {
  const { shop, accessToken } = await loadShopifyAccess()
  const today = wibTodayIso()
  const dateEnd = params.dateEnd || today
  const dateStart = params.dateStart || previousMonthStartIso(today)
  if (dateStart > dateEnd) {
    throw new Error('dateStart must be on or before dateEnd.')
  }

  const orders = await fetchOrders({ shop, accessToken, dateStart, dateEnd })
  const rows = aggregateDaily(orders, dateStart, dateEnd, shop)
  const supabase = getSupabaseAdmin()
  const saved = await upsertPenjualanHarian(supabase, rows)

  return {
    success: true,
    shop_id: shop,
    dateStart,
    dateEnd,
    total_orders: orders.length,
    synced_days: rows.length,
    inserted_rows: saved.inserted,
    updated_rows: saved.updated,
  }
}
