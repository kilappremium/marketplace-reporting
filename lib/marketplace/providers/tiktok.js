/**
 * TikTok Shop marketplace provider.
 * Orders only → penjualan_harian (channel=TikTok, source=tiktok_shop_api).
 */
import { createClient } from '@supabase/supabase-js'
import { insertChunks, loadByDates, pickDailyId, updateByIds } from '../bulkWrite.js'
import fs from 'fs'
import path from 'path'
import * as xlsx from 'xlsx'
import {
  TIKTOK_CHANNEL,
  TIKTOK_SOURCE,
  getTiktokShopCreds,
  hasTiktokShopCreds,
  tiktokAuthorizeUrl,
  tiktokRedirectUri,
  tiktokGetAccessToken,
  tiktokRefreshAccessToken,
  tiktokGetAuthorizedShops,
  tiktokSearchOrders,
  tiktokGetOrderDetails,
  tiktokGetShopPerformance,
  tiktokGetShopProductsPerformance,
  tiktokGetShopVideosPerformance,
  tiktokGetShopLivesPerformance,
  tiktokGetShopLiveOverview,
  tiktokGetShopLiveOverviewDays,
  tiktokGetShopLiveMinutePerformance,
  tiktokGetShopLiveProductsPerformance,
  tiktokGetShopSkusPerformance,
  tiktokGetShopSkuPerformanceDetail,
  tiktokGetProduct,
  tiktokSearchAffiliateOrders,
  tiktokSearchSampleApplications,
  tiktokListConversations,
  tiktokGetMarketplaceCreator,
  tiktokCreateCompassTask,
  tiktokListCompassTasks,
  tiktokDownloadCompassFile,
  tiktokOrderAmount,
  tiktokLineRefunded,
  tiktokItemCount,
  tiktokCountsAsSale,
  isTiktokCancelled,
  wibDateFromUnix,
  sleep,
} from '../tiktokShop.js'
import { mergeBuyerIndex, readBuyerIndex, rememberBuyer, upsertTiktokDayOrders, writeBuyerIndex } from '../buyerIndex.js'
import { parseTiktokShopLiveMarker } from '../../tiktokShopLiveRoster.js'

const BRAND = 'Kilap Premium'
export const TIKTOK_SHOP_LIVE_PLATFORM = 'TikTok Shop'
const TIKTOK_SHOP_LIVE_MARKER = 'tiktok-shop-live:'
const TIKTOK_SHOP_LIVE_TYPES = ['OFFICIAL_ACCOUNTS', 'MARKETING_ACCOUNTS']
const TIKTOK_SHOP_LIVE_CHUNK_DAYS = 14
const CHUNK_DAYS = 7
const DETAIL_BATCH = 50
const AFFILIATE_DETAIL_CONCURRENCY = 3
const affiliateDetailCache = new Map()
const MAX_PAGES = 500
const FALLBACK_CREATE_LOOKBACK_DAYS = 21
const ANALYTICS_LAG_DAYS = 2

function getSupabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !serviceKey) {
    throw new Error('NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is not set.')
  }
  return createClient(url, serviceKey)
}

function emptyDaily(tanggal, shopId, shopName) {
  return {
    tanggal,
    shop_id: shopId,
    shop_name: shopName,
    brand: BRAND,
    omzet: 0,
    pesanan_masuk: 0,
    jumlah_produk_terjual: 0,
    pesanan_batal: 0,
    cancel_rate: 0,
    aov_order: 0,
    pengunjung_toko: 0,
    pesanan_sku: 0,
    pembeli: 0,
    visitor_cvr: 0,
    source: TIKTOK_SOURCE,
  }
}

function finalizeDaily(row) {
  const masuk = Number(row.pesanan_masuk) || 0
  const batal = Number(row.pesanan_batal) || 0
  row.cancel_rate = masuk > 0 ? Number(((batal / masuk) * 100).toFixed(2)) : 0
  row.aov_order = masuk > 0
    ? Number((row.omzet / masuk).toFixed(0))
    : 0
  return row
}

function addIsoDays(iso, days) {
  const base = /^\d{4}-\d{2}-\d{2}$/.test(String(iso || '').slice(0, 10))
    ? String(iso).slice(0, 10)
    : wibTodayIso()
  const date = new Date(`${base}T12:00:00+07:00`)
  date.setTime(date.getTime() + Number(days || 0) * 86_400_000)
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(date)
}

function daysBetween(start, end) {
  const from = new Date(`${start}T12:00:00+07:00`).getTime()
  const to = new Date(`${end}T12:00:00+07:00`).getTime()
  return Math.round((to - from) / 86_400_000)
}

function wibTodayIso() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date())
}

function jakartaUnix(isoDate, endOfDay = false) {
  const suffix = endOfDay ? 'T23:59:59+07:00' : 'T00:00:00+07:00'
  return Math.floor(new Date(`${isoDate}${suffix}`).getTime() / 1000)
}

export async function connect() {
  if (!hasTiktokShopCreds()) {
    throw new Error('App TikTok Shop belum dikonfigurasi. Isi App Key/Secret di server.')
  }
  getTiktokShopCreds()
  return {
    success: true,
    authUrl: tiktokAuthorizeUrl(),
    redirectUri: tiktokRedirectUri(),
  }
}

export async function getTiktokConnectionStatus() {
  const status = {
    has_app_key: hasTiktokShopCreds(),
    connected: false,
    shop_id: null,
    shop_name: null,
    last_sync_at: null,
    redirect_uri: null,
  }
  try {
    status.redirect_uri = tiktokRedirectUri()
  } catch {
    /* env incomplete */
  }
  if (!hasTiktokShopCreds()) return status
  const supabase = getSupabaseAdmin()
  const { data, error } = await supabase
    .from('marketplace_connections')
    .select('shop_id,shop_name,access_token,last_sync_at,token_expired_at,status')
    .eq('marketplace', 'tiktok')
    .eq('status', 'active')
    .limit(1)
  if (error || !data?.[0]) return status
  const row = data[0]
  return {
    ...status,
    connected: Boolean(row.access_token),
    shop_id: row.shop_id,
    shop_name: row.shop_name,
    last_sync_at: row.last_sync_at,
    token_expired_at: row.token_expired_at,
  }
}

async function loadTiktokConnection(supabase) {
  const { data, error } = await supabase
    .from('marketplace_connections')
    .select('id,shop_id,shop_name,client_id,access_token,refresh_token,token_expired_at,status')
    .eq('marketplace', 'tiktok')
    .eq('status', 'active')
    .limit(1)
  if (error) throw new Error(error.message)
  return data?.[0] || null
}

async function ensureTiktokToken(supabase, connection) {
  if (!connection?.refresh_token) return connection
  const expiredAt = connection.token_expired_at ? new Date(connection.token_expired_at).getTime() : 0
  if (expiredAt && expiredAt > Date.now() + 60_000) return connection
  const refreshed = await tiktokRefreshAccessToken(connection.refresh_token)
  const { error } = await supabase
    .from('marketplace_connections')
    .update({
      access_token: refreshed.access_token,
      refresh_token: refreshed.refresh_token,
      token_expired_at: refreshed.token_expired_at,
      last_error: null,
    })
    .eq('id', connection.id)
  if (error) throw new Error(`Gagal menyimpan token TikTok: ${error.message}`)
  return { ...connection, ...refreshed }
}

async function saveTiktokConnection(token, shops) {
  const shop = shops[0] || {}
  const shopId = String(shop.id || shop.shop_id || token.open_id || 'tiktok-shop')
  const shopName = String(shop.name || shop.shop_name || token.seller_name || `TikTok Shop ${shopId}`)
  const shopCipher = String(shop.cipher || shop.shop_cipher || '')
  const supabase = getSupabaseAdmin()
  const { data, error } = await supabase
    .from('marketplace_connections')
    .upsert(
      {
        marketplace: 'tiktok',
        shop_id: shopId,
        shop_name: shopName,
        brand: BRAND,
        partner_id: getTiktokShopCreds().appKey,
        client_id: shopCipher || token.open_id || null,
        access_token: token.access_token,
        refresh_token: token.refresh_token,
        token_expired_at: token.token_expired_at,
        status: 'active',
        last_error: null,
      },
      { onConflict: 'marketplace,shop_id' }
    )
    .select('id,shop_id,shop_name')
  if (error) throw new Error(`Gagal menyimpan koneksi TikTok: ${error.message}`)
  return {
    shop_id: shopId,
    shop_name: shopName,
    shop_cipher: shopCipher,
    region: shop.region || shop.code || token.seller_base_region || '',
    saved: data?.[0] || null,
  }
}

export async function callback(params = {}) {
  const searchParams = params.searchParams
  const code = String(
    searchParams?.get?.('code')
    || searchParams?.get?.('auth_code')
    || searchParams?.code
    || ''
  ).trim()
  if (!code) throw new Error('code dari TikTok Shop tidak ada.')

  const token = await tiktokGetAccessToken(code)
  let shops = []
  try {
    shops = await tiktokGetAuthorizedShops(token.access_token)
  } catch (error) {
    console.warn('TikTok get shops skipped', error.message)
  }
  const saved = await saveTiktokConnection(token, shops)
  const appUrl = String(process.env.NEXT_PUBLIC_APP_URL || '').replace(/\/$/, '')
  return {
    success: true,
    connected: true,
    shop_id: saved.shop_id,
    shop_name: saved.shop_name,
    redirect: `${appUrl}/tiktok-shop-auth?connected=1`,
  }
}

export async function refreshToken() {
  const supabase = getSupabaseAdmin()
  const connection = await loadTiktokConnection(supabase)
  if (!connection) throw new Error('TikTok Shop belum terhubung.')
  const next = await ensureTiktokToken(supabase, connection)
  return { success: true, shop_id: next.shop_id, token_expired_at: next.token_expired_at }
}

export async function disconnect() {
  const supabase = getSupabaseAdmin()
  const { error } = await supabase
    .from('marketplace_connections')
    .update({ status: 'inactive' })
    .eq('marketplace', 'tiktok')
    .eq('status', 'active')
  if (error) throw new Error(error.message)
  return { success: true }
}

async function collectChunkOrders(accessToken, shopCipher, dateStart, dateEnd) {
  const ordersById = new Map()
  const needDetail = []
  let pageToken = ''
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const data = await tiktokSearchOrders({
      accessToken,
      shopCipher,
      createTimeGe: jakartaUnix(dateStart, false),
      createTimeLt: jakartaUnix(dateEnd, true) + 1,
      pageToken,
    })
    const list = data.orders || data.order_list || data.list || []
    for (const row of list) {
      const id = String(row.id || row.order_id || '')
      if (!id) continue
      if (!ordersById.has(id)) ordersById.set(id, row)
      if (!row.paid_time || !row.payment?.original_total_product_price) {
        needDetail.push(id)
      }
    }
    pageToken = data.next_page_token || data.next_page || ''
    if (!pageToken || !list.length) break
    await sleep(40)
  }

  const uniqueNeed = [...new Set(needDetail)]
  for (let i = 0; i < uniqueNeed.length; i += DETAIL_BATCH) {
    const batch = uniqueNeed.slice(i, i + DETAIL_BATCH)
    try {
      const details = await tiktokGetOrderDetails({
        accessToken,
        shopCipher,
        ids: batch,
      })
      for (const order of details) {
        const id = String(order.id || order.order_id || '')
        if (id) ordersById.set(id, order)
      }
    } catch (error) {
      console.warn('TikTok order detail fallback', error.message)
    }
    await sleep(40)
  }
  return [...ordersById.values()]
}

function addOrderToDaily(byDay, order, dateStart, dateEnd, shopId, shopName) {
  if (!tiktokCountsAsSale(order)) return
  const tanggal = wibDateFromUnix(order.paid_time || order.create_time)
  if (!tanggal || tanggal < dateStart || tanggal > dateEnd) return
  if (!byDay[tanggal]) {
    byDay[tanggal] = emptyDaily(tanggal, shopId, shopName)
  }
  const row = byDay[tanggal]
  row.pesanan_masuk += 1
  if (isTiktokCancelled(order.status)) row.pesanan_batal += 1
  row.omzet += tiktokOrderAmount(order)
  row.jumlah_produk_terjual += tiktokItemCount(order)
  const skuLines = Array.isArray(order.line_items) ? order.line_items.length : 0
  row.pesanan_sku += skuLines > 0 ? skuLines : 1
}

function moneyAmount(value) {
  if (value && typeof value === 'object') value = value.amount
  const n = Number(value)
  return Number.isFinite(n) ? Math.round(n) : 0
}

function salesOf(interval) {
  return interval?.sales || interval || {}
}

function trafficOf(interval) {
  return interval?.traffic || {}
}

function dailyFromPerformance(interval, shopId, shopName) {
  const tanggal = String(interval?.start_date || '').slice(0, 10)
  if (!tanggal) return null
  const sales = salesOf(interval)
  const traffic = trafficOf(interval)
  const omzet = moneyAmount(sales.gmv)
  const pesanan = Number(sales.orders_count ?? sales.orders) || 0
  const units = Number(sales.items_sold ?? sales.units_sold) || 0
  const sku = Number(sales.sku_orders_count ?? sales.sku_orders) || 0
  const batal = Number(sales.cancellations_and_returns) || 0
  const pembeli = Number(sales.customers_count ?? sales.buyers ?? interval?.buyers) || 0
  const pengunjung = Number(traffic.avg_visitors) || 0
  const cvrRaw = Number(traffic.avg_conversation_rate)
  if (!omzet && !pesanan && !units) return null
  const row = emptyDaily(tanggal, shopId, shopName)
  row.omzet = omzet
  row.pesanan_masuk = pesanan
  row.jumlah_produk_terjual = units
  row.pesanan_batal = batal
  row.pesanan_sku = sku
  row.pembeli = pembeli
  row.pengunjung_toko = pengunjung
  row.visitor_cvr = Number.isFinite(cvrRaw)
    ? Number(((cvrRaw <= 1 ? cvrRaw * 100 : cvrRaw)).toFixed(2))
    : 0
  row.hasTraffic = true
  row.produk_klik = Number(traffic.product_clicks) || 0
  row.produk_impresi = Number(traffic.product_impressions) || 0
  return finalizeDaily(row)
}

async function collectPerformanceDays(accessToken, shopCipher, dateStart, dateEnd) {
  const days = []
  if (dateStart && dateEnd && dateStart > dateEnd) {
    const swap = dateStart
    dateStart = dateEnd
    dateEnd = swap
  }
  const lookbackStart = addIsoDays(dateEnd, -170)
  let cursor = dateStart < lookbackStart ? lookbackStart : dateStart
  while (cursor <= dateEnd) {
    const windowEnd = addIsoDays(cursor, 29)
    const chunkEnd = windowEnd < dateEnd ? windowEnd : dateEnd
    const endExclusive = addIsoDays(chunkEnd, 1)
    if (cursor >= endExclusive) {
      cursor = addIsoDays(cursor, 1)
      continue
    }
    try {
      const data = await tiktokGetShopPerformance({
        accessToken,
        shopCipher,
        startDate: cursor,
        endDateExclusive: endExclusive,
        granularity: '1D',
      })
      const intervals = data?.performance?.intervals || []
      for (const interval of intervals) days.push(interval)
      cursor = addIsoDays(chunkEnd, 1)
    } catch (error) {
      if (!/lookback window/i.test(error.message || '')) throw error
      cursor = addIsoDays(cursor, 1)
    }
    await sleep(80)
  }
  return days
}

async function saveDailyRows(supabase, rows) {
  const existing = await loadByDates(supabase, 'penjualan_harian', 'id,tanggal,source', {
    channel: TIKTOK_CHANNEL,
    source: TIKTOK_SOURCE,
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
      source: TIKTOK_SOURCE,
      pengunjung_toko: Number(row.pengunjung_toko) || 0,
      // penjualan_harian has no pesanan_sku column; reuse jumlah_chat_masuk for TikTok SKU orders.
      jumlah_chat_masuk: Number(row.pesanan_sku) || 0,
      customer_baru: Number(row.pembeli) || 0,
      visitor_cvr: Number(row.visitor_cvr) || 0,
    }
    if (row.hasTraffic) {
      metrics.produk_diklik_ads = Number(row.produk_klik) || 0
      metrics.produk_dilihat_ads = Number(row.produk_impresi) || 0
    }
    const id = pickDailyId(existing, { tanggal: row.tanggal, source: TIKTOK_SOURCE })
    if (id) updates.push({ id, fields: metrics })
    else if (row.pesanan_masuk > 0 || row.omzet > 0) {
      inserts.push({ tanggal: row.tanggal, channel: TIKTOK_CHANNEL, ...metrics })
    }
  }
  await updateByIds(supabase, 'penjualan_harian', updates, 'Gagal update penjualan_harian')
  await insertChunks(supabase, 'penjualan_harian', inserts, 'Gagal insert penjualan_harian')
  return { inserted: inserts.length, updated: updates.length }
}

function tiktokIndexRecord(order) {
  if (!tiktokCountsAsSale(order)) return null
  const paid = wibDateFromUnix(order.paid_time || order.create_time)
  const user = String(order.user_id || '').trim()
  const id = String(order.id || order.order_id || '').trim()
  if (!paid || !id || !user) return null
  return {
    id,
    user,
    status: String(order.status || ''),
    rts: Number(order.rts_time) || 0,
    col: Number(order.collection_time) || 0,
    paid,
    paidAt: Number(order.paid_time) || 0,
  }
}

async function collectTiktokOrders(accessToken, shopCipher, dateStart, dateEnd, timeField = 'create') {
  const orders = []
  let pageToken = ''
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const params = { accessToken, shopCipher, pageToken }
    if (timeField === 'update') {
      params.updateTimeGe = jakartaUnix(dateStart, false)
      params.updateTimeLt = jakartaUnix(dateEnd, true) + 1
    } else {
      params.createTimeGe = jakartaUnix(dateStart, false)
      params.createTimeLt = jakartaUnix(dateEnd, true) + 1
    }
    const data = await tiktokSearchOrders(params)
    const list = data.orders || data.order_list || data.list || []
    orders.push(...list)
    pageToken = data.next_page_token || data.next_page || ''
    if (!pageToken || !list.length) break
    await sleep(30)
  }
  return orders
}

function applyTiktokOrderIndex(orders, { markReady = false } = {}) {
  const index = mergeBuyerIndex('tiktok', readBuyerIndex('tiktok'))
  const byDate = {}
  for (const order of orders) {
    const record = tiktokIndexRecord(order)
    if (!record) continue
    if (!byDate[record.paid]) byDate[record.paid] = []
    byDate[record.paid].push({
      id: record.id,
      user: record.user,
      status: record.status,
      rts: record.rts,
      col: record.col,
      paidAt: record.paidAt,
    })
    rememberBuyer(index, record.user, { paid: record.paid })
  }
  upsertTiktokDayOrders(byDate)
  if (markReady) index.ready = true
  writeBuyerIndex('tiktok', index)
  return { buyers: Object.keys(index.buyers).length, ready: Boolean(index.ready) }
}

export async function backfillTiktokCustomerIndex({ dateStart = '2026-01-01', dateEnd } = {}) {
  const supabase = getSupabaseAdmin()
  let connection = await loadTiktokConnection(supabase)
  if (!connection?.access_token) throw new Error('TikTok Shop belum di-authorize.')
  connection = await ensureTiktokToken(supabase, connection)
  const end = dateEnd || wibTodayIso()
  let cursor = dateStart
  let listed = 0
  while (cursor <= end) {
    const chunkEnd = addIsoDays(cursor, 6)
    const bounded = chunkEnd < end ? chunkEnd : end
    const orders = await collectTiktokOrders(
      connection.access_token,
      connection.client_id,
      cursor,
      bounded,
      'create',
    )
    listed += orders.length
    const saved = applyTiktokOrderIndex(orders)
    console.log(`TikTok buyer index ${cursor}..${bounded} · ${orders.length} pesanan · ${saved.buyers} pembeli`)
    cursor = addIsoDays(bounded, 1)
  }
  const index = readBuyerIndex('tiktok')
  index.ready = dateStart <= '2026-01-01'
  writeBuyerIndex('tiktok', index)
  return { ready: index.ready, buyers: Object.keys(index.buyers).length, listed, dateStart, dateEnd: end }
}

export async function backfillTiktokShopTraffic({ dateStart = '2026-01-01', dateEnd } = {}) {
  const supabase = getSupabaseAdmin()
  let connection = await loadTiktokConnection(supabase)
  if (!connection?.access_token) throw new Error('TikTok Shop belum di-authorize.')
  connection = await ensureTiktokToken(supabase, connection)
  const end = dateEnd || wibTodayIso()
  let cursor = dateStart
  let updated = 0
  while (cursor <= end) {
    const chunkEnd = addIsoDays(cursor, 29)
    const bounded = chunkEnd < end ? chunkEnd : end
    let intervals = []
    try {
      const data = await tiktokGetShopPerformance({
        accessToken: connection.access_token,
        shopCipher: connection.client_id,
        startDate: cursor,
        endDateExclusive: addIsoDays(bounded, 1),
        granularity: '1D',
      })
      intervals = data?.performance?.intervals || []
    } catch (error) {
      console.warn(`TikTok traffic ${cursor}..${bounded}: ${error.message}`)
    }
    const patches = []
    for (const interval of intervals) {
      const tanggal = String(interval?.start_date || '').slice(0, 10)
      const traffic = interval?.traffic || {}
      if (!tanggal) continue
      patches.push({
        tanggal,
        fields: {
          produk_diklik_ads: Number(traffic.product_clicks) || 0,
          produk_dilihat_ads: Number(traffic.product_impressions) || 0,
        },
      })
    }
    if (patches.length) {
      const existing = await loadByDates(supabase, 'penjualan_harian', 'id,tanggal,source', {
        channel: TIKTOK_CHANNEL,
        source: TIKTOK_SOURCE,
        dates: patches.map((row) => row.tanggal),
      })
      const updates = patches.flatMap((row) => {
        const id = pickDailyId(existing, { tanggal: row.tanggal, source: TIKTOK_SOURCE })
        return id ? [{ id, fields: row.fields }] : []
      })
      await updateByIds(supabase, 'penjualan_harian', updates, 'Gagal update traffic penjualan_harian')
      updated += updates.length
    }
    cursor = addIsoDays(bounded, 1)
    await sleep(80)
  }
  return { updated, dateStart, dateEnd: end }
}

function clearTiktokReportCaches() {
  affiliateDetailCache.clear()
  affiliateOrderListCache.clear()
  creatorOrderCache.clear()
  creatorListSyncCache.clear()
  compassReportCache.clear()
  officialCardCache.clear()
  contentCountCache.clear()
  collabBreakdownCache.clear()
  compassCreatorsCache.clear()
  creatorExtrasCache.clear()
  creatorProfileCache.at = 0
  creatorProfileCache.value = null
  latestShopDateCache.at = 0
  latestShopDateCache.value = ''
  samplePipelineCache = { at: 0, payload: null }
}

export async function sync(params = {}) {
  if (!hasTiktokShopCreds()) {
    throw new Error('App TikTok Shop belum dikonfigurasi.')
  }
  clearTiktokReportCaches()
  const supabase = getSupabaseAdmin()
  let connection = await loadTiktokConnection(supabase)
  if (!connection?.access_token) {
    throw new Error('TikTok Shop belum di-authorize. Buka /tiktok-shop-auth.')
  }
  connection = await ensureTiktokToken(supabase, connection)
  const shopCipher = String(connection.client_id || '').trim()
  if (!shopCipher) {
    const shops = await tiktokGetAuthorizedShops(connection.access_token)
    const cipher = shops[0]?.cipher || shops[0]?.shop_cipher
    if (!cipher) throw new Error('shop_cipher TikTok tidak ditemukan. Authorize ulang.')
    await supabase.from('marketplace_connections').update({ client_id: cipher }).eq('id', connection.id)
    connection.client_id = cipher
  }

  let dateEnd = params.dateEnd || wibTodayIso()
  let dateStart = params.dateStart || addIsoDays(dateEnd, -29)
  if (dateStart > dateEnd) {
    const swap = dateStart
    dateStart = dateEnd
    dateEnd = swap
  }
  let orderCount = 0
  let inserted = 0
  let updated = 0
  const daySet = new Set()

  const started = Date.now()
  const intervals = await collectPerformanceDays(
    connection.access_token,
    connection.client_id,
    dateStart,
    dateEnd,
  )
  const daily = []
  for (const interval of intervals) {
    const row = dailyFromPerformance(interval, connection.shop_id, connection.shop_name)
    if (!row) continue
    daySet.add(row.tanggal)
    daily.push(row)
    orderCount += Number(row.pesanan_masuk) || 0
  }
  if (daily.length) {
    const saved = await saveDailyRows(supabase, daily)
    inserted += saved.inserted
    updated += saved.updated
  }
  console.log(
    `TikTok Shop analytics ${dateStart}..${dateEnd} · ${daily.length} hari · ${orderCount} pesanan · ${Math.round((Date.now() - started) / 1000)}s`
  )

  const missingStart = daily.length
    ? addIsoDays(daily.map((row) => row.tanggal).sort().at(-1), 1)
    : dateStart
  if (missingStart && missingStart <= dateEnd) {
    const trailingLag = Boolean(daily.length) && daysBetween(missingStart, dateEnd) <= ANALYTICS_LAG_DAYS
    if (trailingLag) {
      // Shop Performance 1D lags Seller Center UI ~1 day. Order-list GMV cannot
      // reproduce SC (COD has no paid_time; unpaid/on-hold inflate totals).
      const { error: lagError } = await supabase
        .from('penjualan_harian')
        .delete()
        .eq('channel', TIKTOK_CHANNEL)
        .eq('source', TIKTOK_SOURCE)
        .gte('tanggal', missingStart)
        .lte('tanggal', dateEnd)
      if (lagError) throw new Error(`Gagal merapikan hari analytics lag: ${lagError.message}`)
      console.log(`TikTok skip order fallback ${missingStart}..${dateEnd} (analytics lag)`)
    } else {
      let cursor = missingStart
      while (cursor <= dateEnd) {
        const windowEnd = addIsoDays(cursor, CHUNK_DAYS - 1)
        const chunkEnd = windowEnd < dateEnd ? windowEnd : dateEnd
        const chunkStarted = Date.now()
        const orders = await collectChunkOrders(
          connection.access_token,
          connection.client_id,
          addIsoDays(cursor, -FALLBACK_CREATE_LOOKBACK_DAYS),
          chunkEnd,
        )
        const byDay = {}
        for (const order of orders) {
          addOrderToDaily(byDay, order, cursor, chunkEnd, connection.shop_id, connection.shop_name)
        }
        const fallback = Object.keys(byDay).sort().map((tanggal) => {
          daySet.add(tanggal)
          return finalizeDaily(byDay[tanggal])
        })
        if (fallback.length) {
          const saved = await saveDailyRows(supabase, fallback)
          inserted += saved.inserted
          updated += saved.updated
          orderCount += fallback.reduce((sum, row) => sum + (Number(row.pesanan_masuk) || 0), 0)
        }
        console.log(
          `TikTok Shop order fallback ${cursor}..${chunkEnd} · ${orders.length} pesanan · ${fallback.length} hari · ${Math.round((Date.now() - chunkStarted) / 1000)}s`
        )
        cursor = addIsoDays(chunkEnd, 1)
      }
    }
  }

  await supabase
    .from('marketplace_connections')
    .update({ last_sync_at: new Date().toISOString(), last_error: null })
    .eq('id', connection.id)

  if (params.skipBuyerIndex !== true) {
    try {
      const indexEnd = dateEnd
      const indexStart = addIsoDays(dateEnd, -2)
      const [created, updatedOrders] = await Promise.all([
        collectTiktokOrders(connection.access_token, connection.client_id, indexStart, indexEnd, 'create'),
        collectTiktokOrders(connection.access_token, connection.client_id, indexStart, indexEnd, 'update'),
      ])
      applyTiktokOrderIndex([...created, ...updatedOrders])
    } catch (error) {
      console.warn(`TikTok customer index: ${error.message}`)
    }
  }

  let affiliate = null
  if (params.skipAffiliate !== true) {
    const affEnd = params.affiliateEnd || dateEnd
    const affStart = params.affiliateStart || addIsoDays(affEnd, -13)
    try {
      affiliate = await syncAffiliate({ dateStart: affStart, dateEnd: affEnd })
    } catch (err) {
      console.warn(`TikTok affiliate sync: ${err.message}`)
      affiliate = { error: err.message }
    }
  }

  return {
    success: true,
    dateStart,
    dateEnd,
    orders: orderCount,
    days: daySet.size,
    inserted,
    updated,
    shop_id: connection.shop_id,
    affiliate,
  }
}

const TIKTOK_AFFILIATE_PLATFORM = 'tiktok'
const TIKTOK_CONTENT_PLATFORM = 'tiktok_content'
const AFFILIATE_CENTER_PARTNER = 'Affiliate Center'
const AFFILIATE_MAX_PAGES = 400
const AFFILIATE_CHUNK_DAYS = 30
const affiliateOrderListCache = new Map()
const affiliateOrderInflight = new Map()
const CREATOR_ORDER_TTL_MS = 20 * 60 * 1000
const creatorListSyncCache = new Map()
const CREATOR_LIST_SYNC_TTL_MS = 20 * 60 * 1000
const compassCreatorsInflight = new Map()
const latestShopDateCache = { at: 0, value: '' }

function affiliateMoney(value) {
  const n = Number(value?.amount ?? value)
  return Number.isFinite(n) ? n : 0
}

function affiliateSkuCommission(sku) {
  return affiliateMoney(sku.estimated_paid_commission)
    + affiliateMoney(sku.estimated_paid_partner_commission)
    + affiliateMoney(sku.estimated_paid_shop_ads_commission)
    + affiliateMoney(sku.estimated_cofunded_creator_bonus_amount)
}

function skuSettlement(sku) {
  return String(sku.settlement_status || '').toUpperCase().replace(/_/g, ' ').trim()
}

function isAwaitingPayment(sku) {
  return skuSettlement(sku) === 'AWAITING PAYMENT'
}

function isIneligibleSku(sku) {
  return skuSettlement(sku) === 'INELIGIBLE'
}

function skuRefundDelta(sku) {
  const est = affiliateMoney(sku.estimated_commission_base)
  const actual = affiliateMoney(sku.actual_commission_base)
  const qty = Number(sku.quantity) || 1
  if (est > 0 && actual > 0 && est > actual + 1) {
    const unit = est / qty
    return {
      gmv: est - actual,
      items: unit > 0 ? Math.max(1, Math.round((est - actual) / unit)) : 1,
    }
  }
  return { gmv: 0, items: 0 }
}

function affiliateDateChunks(dateStart, dateEnd, size = AFFILIATE_CHUNK_DAYS) {
  const chunks = []
  let cursor = dateStart
  while (cursor <= dateEnd) {
    const rawEnd = addIsoDays(cursor, size - 1)
    const end = rawEnd < dateEnd ? rawEnd : dateEnd
    chunks.push({ start: cursor, end })
    cursor = addIsoDays(end, 1)
  }
  return chunks
}

async function mapLimit(items, limit, mapper) {
  const results = new Array(items.length)
  let next = 0
  async function worker() {
    while (next < items.length) {
      const index = next
      next += 1
      results[index] = await mapper(items[index], index)
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()))
  return results
}

async function collectAffiliateOrdersWindow(accessToken, shopCipher, dateStart, dateEnd) {
  const orders = []
  let pageToken = ''
  const started = Date.now()
  for (let page = 0; page < AFFILIATE_MAX_PAGES; page += 1) {
    const data = await tiktokSearchAffiliateOrders({
      accessToken,
      shopCipher,
      createTimeGe: jakartaUnix(dateStart, false),
      createTimeLt: jakartaUnix(dateEnd, true) + 1,
      pageToken,
    })
    const list = data.orders || []
    for (const order of list) orders.push(order)
    pageToken = data.next_page_token || ''
    if (!pageToken || !list.length) break
    await sleep(30)
  }
  if (pageToken) {
    console.warn(
      `TikTok Affiliate ${dateStart}..${dateEnd} terpotong di ${AFFILIATE_MAX_PAGES} halaman (${orders.length} pesanan)`
    )
  }
  return orders
}

async function collectAffiliateOrders(accessToken, shopCipher, dateStart, dateEnd) {
  const key = `${dateStart}|${dateEnd}`
  const hit = affiliateOrderListCache.get(key)
  if (hit && Date.now() - hit.at < CREATOR_ORDER_TTL_MS) return hit.value
  if (affiliateOrderInflight.has(key)) return affiliateOrderInflight.get(key)
  const pending = (async () => {
    const chunks = affiliateDateChunks(dateStart, dateEnd, 7)
    const parts = await mapLimit(chunks, 2, (chunk) => collectAffiliateOrdersWindow(
      accessToken,
      shopCipher,
      chunk.start,
      chunk.end,
    ))
    const orders = parts.flat()
    affiliateOrderListCache.set(key, { at: Date.now(), value: orders })
    return orders
  })()
  affiliateOrderInflight.set(key, pending)
  try {
    return await pending
  } finally {
    affiliateOrderInflight.delete(key)
  }
}

function pruneAffiliateDetailCache(now = Date.now()) {
  if (affiliateDetailCache.size <= 8000) return
  const cutoff = now - CREATOR_ORDER_TTL_MS
  for (const [id, hit] of affiliateDetailCache) {
    if (!hit || hit.at < cutoff) affiliateDetailCache.delete(id)
  }
}

async function loadAffiliateOrderDetails(accessToken, shopCipher, orders) {
  const map = new Map()
  const ids = [...new Set(orders.map((order) => String(order.id || '')).filter(Boolean))]
  const now = Date.now()
  pruneAffiliateDetailCache(now)
  const need = []
  for (const id of ids) {
    const hit = affiliateDetailCache.get(id)
    if (hit && now - hit.at < CREATOR_ORDER_TTL_MS && hit.value) {
      map.set(id, hit.value)
    } else {
      need.push(id)
    }
  }
  if (!need.length) {
    console.log(`TikTok affiliate details cache ${ids.length}/${ids.length}`)
    return map
  }

  const chunks = []
  for (let i = 0; i < need.length; i += DETAIL_BATCH) {
    chunks.push(need.slice(i, i + DETAIL_BATCH))
  }
  const started = Date.now()
  let processed = ids.length - need.length
  await mapLimit(chunks, AFFILIATE_DETAIL_CONCURRENCY, async (batch, index) => {
    try {
      const details = await tiktokGetOrderDetails({ accessToken, shopCipher, ids: batch })
      const fetchedAt = Date.now()
      for (const order of details) {
        const id = String(order.id || '')
        if (!id) continue
        map.set(id, order)
        affiliateDetailCache.set(id, { at: fetchedAt, value: order })
      }
    } catch (error) {
      console.warn(`TikTok affiliate details ${index}: ${error.message}`)
    }
    processed += batch.length
    if (index === 0 || index % 20 === 19 || index === chunks.length - 1) {
      console.log(
        `TikTok affiliate details ${Math.min(processed, ids.length)}/${ids.length} · ${Math.round((Date.now() - started) / 1000)}s`
      )
    }
  })
  return map
}

function lineProductGmv(item) {
  const harga = Number(item?.original_price) || 0
  const seller = Number(item?.seller_discount) || 0
  const plat = Number(item?.platform_discount) || 0
  const gmv = harga - seller - plat
  return gmv > 0 ? gmv : 0
}

const creatorOrderCache = new Map()

async function collectAffiliateOrdersCached(accessToken, shopCipher, dateStart, dateEnd) {
  const key = `${dateStart}|${dateEnd}`
  const hit = affiliateOrderListCache.get(key)
  if (hit && Date.now() - hit.at < CREATOR_ORDER_TTL_MS) return hit.value
  const value = await collectAffiliateOrders(accessToken, shopCipher, dateStart, dateEnd)
  affiliateOrderListCache.set(key, { at: Date.now(), value })
  return value
}

async function collectOneCreatorAffiliateMetrics(accessToken, shopCipher, dateStart, dateEnd, username) {
  const cacheKey = `${dateStart}|${dateEnd}|${username}`
  const cached = creatorOrderCache.get(cacheKey)
  if (cached && Date.now() - cached.at < CREATOR_ORDER_TTL_MS) return cached.value

  const orders = await collectAffiliateOrdersCached(accessToken, shopCipher, dateStart, dateEnd)
  const mine = []
  for (const order of orders) {
    const skus = (order.skus || []).filter((sku) => sameCreator(sku.creator_username, username))
    if (!skus.length) continue
    if (!skus.some((sku) => !isAwaitingPayment(sku))) continue
    mine.push(order)
  }
  const details = await loadAffiliateOrderDetails(accessToken, shopCipher, mine)
  const orderIds = new Set()
  const value = { gmv: 0, cost: 0, items: 0, refund: 0, refundItems: 0, pesanan: 0 }
  for (const order of mine) {
    const detail = details.get(String(order.id || ''))
    const allocated = allocateAffiliateGmv(order, detail)
    let counted = false
    for (const { sku, share } of allocated) {
      if (!sameCreator(sku.creator_username, username) || isAwaitingPayment(sku)) continue
      const qty = Number(sku.quantity) || 1
      value.gmv += share
      value.items += qty
      counted = true
      if (!isIneligibleSku(sku)) value.cost += affiliateSkuCommission(sku)
      if (skuIsRefunded(sku, detail)) {
        value.refund += share
        value.refundItems += qty
      } else {
        const partial = skuRefundDelta(sku)
        value.refund += partial.gmv
        value.refundItems += partial.items
      }
    }
    if (counted) orderIds.add(String(order.id || ''))
  }
  value.pesanan = orderIds.size
  value.gmv = Math.round(value.gmv)
  value.cost = Math.round(value.cost)
  value.refund = Math.round(value.refund)
  creatorOrderCache.set(cacheKey, { at: Date.now(), value })
  return value
}

function allocateAffiliateGmv(order, detail) {
  const skus = order.skus || []
  const payment = detail?.payment || {}
  const orderHarga = Number(payment.original_total_product_price) || 0
  const netShipping = (Number(payment.original_shipping_fee) || 0)
    - (Number(payment.shipping_fee_seller_discount) || 0)
    - (Number(payment.shipping_fee_platform_discount) || 0)
    - (Number(payment.shipping_fee_cofunded_discount) || 0)
  const lines = detail?.line_items || []
  return skus.map((sku) => {
    const base = affiliateMoney(sku.estimated_commission_base)
      || affiliateMoney(sku.price)
      || (Number(sku.quantity) || 1)
    const line = lines.find((item) => String(item.sku_id) === String(sku.sku_id || ''))
    if (!line) return { sku, share: base }
    const product = lineProductGmv(line)
    const lineHarga = Number(line.original_price) || 0
    const share = orderHarga > 0 ? lineHarga / orderHarga : 0
    const gmv = product + (netShipping * share)
    return { sku, share: gmv > 0 ? gmv : base }
  })
}

function emptyCreatorStat(username, nickname = '') {
  return {
    username,
    nickname,
    avatar: '',
    followers: 0,
    creatorId: '',
    videos: 0,
    lives: 0,
    views: 0,
    clicks: 0,
    orders: 0,
    impressions: 0,
    samples: 0,
    ctor: 0,
    items: 0,
    aov: 0,
    rating: '',
  }
}

async function collectAffiliateVideoWindow(accessToken, shopCipher, rangeStart, rangeEnd, chunkStart, chunkEnd, maxPages) {
  const byCreator = {}
  let pageToken = ''
  const exclusive = addIsoDays(chunkEnd, 1)
  for (let page = 0; page < maxPages; page += 1) {
    const data = await tiktokGetShopVideosPerformance({
      accessToken,
      shopCipher,
      startDate: chunkStart,
      endDateExclusive: exclusive,
      pageToken,
      pageSize: 100,
    })
    const list = data.videos || []
    for (const video of list) {
      const username = String(video.creator?.user_name || video.username || '').trim()
      if (!username) continue
      if (!byCreator[username]) {
        byCreator[username] = emptyCreatorStat(username, video.creator?.nick_name || '')
        byCreator[username].postedIds = new Set()
      }
      const row = byCreator[username]
      if (!row.nickname) row.nickname = video.creator?.nick_name || ''
      if (!row.creatorId) row.creatorId = video.creator?.creator_id || video.creator?.open_id || ''
      row.views += Number(video.views) || 0
      row.clicks += Number(video.product_clicks) || 0
      row.orders += Number(video.sku_orders) || 0
      row.impressions += Number(video.product_impressions) || 0
      const posted = String(video.video_post_time || '').slice(0, 10)
      if (video.id && posted >= rangeStart && posted <= rangeEnd) {
        row.postedIds.add(String(video.id))
      }
    }
    pageToken = data.next_page_token || ''
    if (!pageToken || !list.length) break
  }
  return byCreator
}

function sameCreator(a, b) {
  return String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase()
}

async function collectOneCreatorVideos(accessToken, shopCipher, dateStart, dateEnd, username, maxPages = 24) {
  const exclusive = addIsoDays(dateEnd, 1)
  const row = emptyCreatorStat(username)
  row.postedIds = new Set()
  let pageToken = ''
  for (let page = 0; page < maxPages; page += 1) {
    const data = await tiktokGetShopVideosPerformance({
      accessToken,
      shopCipher,
      startDate: dateStart,
      endDateExclusive: exclusive,
      pageToken,
      pageSize: 100,
    })
    for (const video of data.videos || []) {
      const name = String(video.creator?.user_name || video.username || '').trim()
      if (!sameCreator(name, username)) continue
      if (!row.nickname) row.nickname = video.creator?.nick_name || ''
      if (!row.creatorId) row.creatorId = video.creator?.creator_id || video.creator?.open_id || ''
      row.views += Number(video.views) || 0
      row.clicks += Number(video.product_clicks) || 0
      row.orders += Number(video.sku_orders) || 0
      row.items += Number(video.items_sold) || 0
      row.impressions += Number(video.product_impressions) || 0
      const posted = String(video.video_post_time || '').slice(0, 10)
      if (video.id && posted >= dateStart && posted <= dateEnd) row.postedIds.add(String(video.id))
    }
    pageToken = data.next_page_token || ''
    if (!pageToken || !(data.videos || []).length) break
  }
  row.postedVideos = row.postedIds.size
  row.videos = row.postedIds.size
  delete row.postedIds
  row.ctor = row.clicks > 0 ? Number(((row.orders / row.clicks) * 100).toFixed(2)) : 0
  return row
}

async function collectOneCreatorLives(accessToken, shopCipher, dateStart, dateEnd, username, maxPages = 12) {
  const exclusive = addIsoDays(dateEnd, 1)
  let lives = 0
  let pageToken = ''
  for (let page = 0; page < maxPages; page += 1) {
    const data = await tiktokGetShopLivesPerformance({
      accessToken,
      shopCipher,
      startDate: dateStart,
      endDateExclusive: exclusive,
      pageToken,
      pageSize: 100,
    })
    for (const live of data.live_stream_sessions || data.lives || []) {
      const name = String(live.username || live.creator?.user_name || '').trim()
      if (sameCreator(name, username)) lives += 1
    }
    pageToken = data.next_page_token || ''
    if (!pageToken || !((data.live_stream_sessions || data.lives || []).length)) break
  }
  return lives
}

function mergeVideoParts(parts) {
  const byCreator = {}
  for (const part of parts) {
    for (const [name, row] of Object.entries(part || {})) {
      if (!byCreator[name]) {
        byCreator[name] = emptyCreatorStat(name, row.nickname)
        byCreator[name].postedIds = new Set()
      }
      const target = byCreator[name]
      if (!target.nickname) target.nickname = row.nickname || ''
      target.views += Number(row.views) || 0
      target.clicks += Number(row.clicks) || 0
      target.orders += Number(row.orders) || 0
      target.impressions += Number(row.impressions) || 0
      for (const id of row.postedIds || []) target.postedIds.add(id)
    }
  }
  for (const row of Object.values(byCreator)) {
    row.videos = row.postedIds?.size || 0
    delete row.postedIds
  }
  return byCreator
}

async function collectAffiliateVideoStats(accessToken, shopCipher, dateStart, dateEnd, options = {}) {
  const maxPages = Number(options.maxPages) || 50
  if ((options.singleWindow || maxPages <= 15) && daysBetween(dateStart, dateEnd) < 30) {
    const part = await collectAffiliateVideoWindow(
      accessToken,
      shopCipher,
      dateStart,
      dateEnd,
      dateStart,
      dateEnd,
      maxPages,
    )
    return mergeVideoParts([part])
  }
  const chunks = affiliateDateChunks(dateStart, dateEnd, 7)
  const parts = await mapLimit(
    chunks,
    4,
    (chunk) => collectAffiliateVideoWindow(
      accessToken,
      shopCipher,
      dateStart,
      dateEnd,
      chunk.start,
      chunk.end,
      maxPages,
    ),
  )
  return mergeVideoParts(parts)
}

async function collectAffiliateLiveWindow(accessToken, shopCipher, chunkStart, chunkEnd, maxPages) {
  const byCreator = {}
  let pageToken = ''
  const exclusive = addIsoDays(chunkEnd, 1)
  for (let page = 0; page < maxPages; page += 1) {
    const data = await tiktokGetShopLivesPerformance({
      accessToken,
      shopCipher,
      startDate: chunkStart,
      endDateExclusive: exclusive,
      pageToken,
      pageSize: 100,
    })
    const list = data.live_stream_sessions || data.lives || []
    for (const live of list) {
      const username = String(live.username || live.creator?.user_name || '').trim()
      if (!username) continue
      if (!byCreator[username]) byCreator[username] = new Set()
      byCreator[username].add(String(live.id || `${username}:${live.start_time || ''}`))
    }
    pageToken = data.next_page_token || ''
    if (!pageToken || !list.length) break
  }
  return byCreator
}

async function collectAffiliateLiveStats(accessToken, shopCipher, dateStart, dateEnd, options = {}) {
  const maxPages = Number(options.maxPages) || 80
  const chunks = affiliateDateChunks(dateStart, dateEnd, 7)
  const parts = await mapLimit(
    chunks,
    4,
    (chunk) => collectAffiliateLiveWindow(accessToken, shopCipher, chunk.start, chunk.end, maxPages),
  )
  const byCreator = {}
  for (const part of parts) {
    for (const [name, ids] of Object.entries(part || {})) {
      if (!byCreator[name]) byCreator[name] = new Set()
      for (const id of ids) byCreator[name].add(id)
    }
  }
  const counts = {}
  for (const [name, ids] of Object.entries(byCreator)) counts[name] = ids.size
  return counts
}

function finalizeCreatorStats(videoStats, liveStats, sampleStats = {}) {
  const names = new Set([
    ...Object.keys(videoStats),
    ...Object.keys(liveStats),
    ...Object.keys(sampleStats),
  ])
  const out = {}
  for (const name of names) {
    const row = { ...(videoStats[name] || emptyCreatorStat(name)) }
    delete row.postedIds
    row.lives = Number(liveStats[name]) || 0
    row.samples = Number(sampleStats[name]) || 0
    row.ctor = row.clicks > 0 ? Number(((row.orders / row.clicks) * 100).toFixed(2)) : 0
    out[name] = row
  }
  return out
}

async function collectSampleStats(accessToken, shopCipher) {
  const shipped = {}
  let pageToken = ''
  for (let page = 0; page < 8; page += 1) {
    const data = await tiktokSearchSampleApplications({
      accessToken,
      shopCipher,
      pageToken,
      pageSize: 50,
    })
    for (const row of data.sample_applications || []) {
      const name = String(row.creator?.username || '').trim()
      if (!name) continue
      if (['SHIPPED', 'CONTENT_PENDING', 'COMPLETED', 'OPS_COMPLETED'].includes(String(row.status || ''))) {
        shipped[name] = (shipped[name] || 0) + 1
      }
    }
    pageToken = data.next_page_token || ''
    if (!pageToken) break
    await sleep(60)
  }
  return shipped
}

const creatorProfileCache = { at: 0, value: null }
const CREATOR_PROFILE_TTL_MS = 30 * 60 * 1000

function upsertCreatorProfile(map, username, extra = {}) {
  const name = String(username || '').trim()
  if (!name || name === 'Partner TAP') return
  if (!map[name]) {
    map[name] = {
      username: name,
      nickname: '',
      avatar: '',
      followers: 0,
      creatorId: '',
    }
  }
  const row = map[name]
  if (extra.nickname && !row.nickname) row.nickname = String(extra.nickname)
  if (extra.avatar && !row.avatar) row.avatar = String(extra.avatar)
  if (Number(extra.followers) > Number(row.followers)) row.followers = Number(extra.followers)
  if (extra.creatorId && !row.creatorId) row.creatorId = String(extra.creatorId)
}

async function collectCreatorProfiles(accessToken, shopCipher) {
  if (creatorProfileCache.value && Date.now() - creatorProfileCache.at < CREATOR_PROFILE_TTL_MS) {
    return creatorProfileCache.value
  }
  const profiles = {}
  const fromInbox = (async () => {
    let pageToken = ''
    for (let page = 0; page < 4; page += 1) {
      const data = await tiktokListConversations({
        accessToken,
        shopCipher,
        pageToken,
        pageSize: 50,
        conversationStatus: 'ALL',
      })
      for (const row of data.conversations || []) {
        upsertCreatorProfile(profiles, row.username, { avatar: row.avatar })
      }
      pageToken = data.next_page_token || ''
      if (!data.has_more || !pageToken) break
    }
  })()
  const fromSamples = (async () => {
    let pageToken = ''
    for (let page = 0; page < 3; page += 1) {
      const data = await tiktokSearchSampleApplications({
        accessToken,
        shopCipher,
        pageToken,
        pageSize: 50,
      })
      for (const row of data.sample_applications || []) {
        upsertCreatorProfile(profiles, row.creator?.username, {
          nickname: row.creator?.nickname,
          avatar: row.creator?.avatar_url,
          followers: row.creator?.follower_count,
          creatorId: row.creator?.creator_open_id,
        })
      }
      pageToken = data.next_page_token || ''
      if (!pageToken) break
    }
  })()
  await Promise.all([fromInbox, fromSamples])
  creatorProfileCache.at = Date.now()
  creatorProfileCache.value = profiles
  return profiles
}

export async function getAffiliateCreatorProfiles(params = {}) {
  const supabase = getSupabaseAdmin()
  let connection = await loadTiktokConnection(supabase)
  if (!connection?.access_token) throw new Error('TikTok Shop belum di-authorize.')
  connection = await ensureTiktokToken(supabase, connection)
  const byCreator = await collectCreatorProfiles(
    connection.access_token,
    String(connection.client_id || '').trim(),
  )
  const dateEnd = params.dateEnd || addIsoDays(wibTodayIso(), -1)
  const dateStart = params.dateStart || `${dateEnd.slice(0, 7)}-01`
  persistCreatorExtras(dateStart, dateEnd, byCreator).catch((error) => {
    console.warn(`TikTok persist creator profiles: ${error.message}`)
  })
  return {
    success: true,
    dateStart,
    dateEnd,
    profilesReady: true,
    byCreator,
  }
}

async function collectCreatorContentStats(accessToken, shopCipher, dateStart, dateEnd, options = {}) {
  const [videoStats, liveStats, sampleStats] = await Promise.all([
    collectAffiliateVideoStats(accessToken, shopCipher, dateStart, dateEnd, options),
    options.skipLives
      ? Promise.resolve({})
      : collectAffiliateLiveStats(accessToken, shopCipher, dateStart, dateEnd, options),
    options.skipSamples ? Promise.resolve({}) : collectSampleStats(accessToken, shopCipher),
  ])
  return finalizeCreatorStats(videoStats, liveStats, sampleStats)
}

function skuIsRefunded(sku, detail) {
  if (String(sku.fully_return || '').toUpperCase() === 'YES') return true
  if (!detail) return false
  const skuId = String(sku.sku_id || '')
  const match = (detail.line_items || []).find((item) => String(item.sku_id) === skuId)
  return Boolean(match && tiktokLineRefunded(match))
}

function parseIdMetric(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  let text = String(value || '').trim()
  if (!text) return 0
  const percent = text.includes('%')
  text = text.replace(/Rp/gi, '').replace(/%/g, '').replace(/\s/g, '')
  if (percent) return Number(text.replace(',', '.')) || 0
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(text)) {
    text = text.replace(/\./g, '').replace(',', '.')
  } else {
    text = text.replace(/,/g, '')
  }
  const n = Number(text)
  return Number.isFinite(n) ? n : 0
}

function compassWindowForRange(dateStart, dateEnd) {
  const days = daysBetween(dateStart, dateEnd) + 1
  if (days === 1) return { window_type: 'PAST_24H', end_day: dateEnd }
  if (days === 7) return { window_type: 'PAST_7_DAYS', end_day: dateEnd }
  if (days === 30) return { window_type: 'PAST_30_DAYS', end_day: dateEnd }
  return null
}

// A range is covered by summing official export windows (30 / 7 / 1 day).
// Daily exports add up to the same GMV, orders, items and refunds as a wide
// export, and they are fetched every day, so any range inside a month can be
// covered without falling back to order-based estimates.
const COMPASS_COVER_MAX_SEGMENTS = 62

function compassCoverPlan(dateStart, dateEnd) {
  if (!dateStart || !dateEnd || dateStart > dateEnd) return []
  const exact = compassWindowForRange(dateStart, dateEnd)
  if (exact) return [{ dateStart, dateEnd, window: exact }]
  const plan = []
  let cursor = dateStart
  while (cursor <= dateEnd) {
    const remaining = daysBetween(cursor, dateEnd) + 1
    // Use a wide window only when its creator export is already on disk.
    let span = 1
    for (let wide = Math.min(31, remaining); wide >= 2; wide -= 1) {
      if (compassFileExists('CREATOR', cursor, addIsoDays(cursor, wide - 1))) {
        span = wide
        break
      }
    }
    const type = span === 30 ? 'PAST_30_DAYS' : span === 7 ? 'PAST_7_DAYS' : 'PAST_24H'
    const end = addIsoDays(cursor, span - 1)
    plan.push({
      dateStart: cursor,
      dateEnd: end,
      window: { window_type: type, end_day: end },
    })
    cursor = addIsoDays(end, 1)
  }
  return plan.length <= COMPASS_COVER_MAX_SEGMENTS ? plan : []
}

function isCompassishRange(dateStart, dateEnd) {
  const days = daysBetween(dateStart, dateEnd) + 1
  return days === 1 || (days >= 6 && days <= 8) || (days >= 28 && days <= 31)
}

function compassAttemptRanges(dateStart, dateEnd, latest = '') {
  const attempts = []
  const seen = new Set()
  function add(start, end) {
    if (!start || !end || start > end) return
    const window = compassWindowForRange(start, end)
    if (!window) return
    const key = `${start}|${end}`
    if (seen.has(key)) return
    seen.add(key)
    attempts.push({ dateStart: start, dateEnd: end, window })
  }
  const days = daysBetween(dateStart, dateEnd) + 1
  const ends = []
  function pushEnd(end) {
    if (!end || end > dateEnd) return
    if (ends.includes(end)) return
    ends.push(end)
  }
  pushEnd(dateEnd)
  pushEnd(latest)
  pushEnd(addIsoDays(dateEnd, -1))
  pushEnd(addIsoDays(dateEnd, -2))
  pushEnd(addIsoDays(dateEnd, -3))
  add(dateStart, dateEnd)
  for (const end of ends) {
    if (days <= 2) add(end, end)
    else if (days >= 6 && days <= 8) add(addIsoDays(end, -6), end)
    else if (days >= 28 && days <= 31) add(addIsoDays(end, -29), end)
  }
  return attempts
}

async function getLatestShopDate(accessToken, shopCipher) {
  if (latestShopDateCache.value && Date.now() - latestShopDateCache.at < 10 * 60 * 1000) {
    return latestShopDateCache.value
  }
  for (const cached of officialCardCache.values()) {
    const latest = cached?.value?.latest
    if (latest) {
      latestShopDateCache.at = Date.now()
      latestShopDateCache.value = latest
      return latest
    }
  }
  try {
    const today = wibTodayIso()
    const shop = await tiktokGetShopPerformance({
      accessToken,
      shopCipher,
      startDate: addIsoDays(today, -7),
      endDateExclusive: today,
      granularity: 'ALL',
    })
    const latest = shop?.latest_available_date || ''
    latestShopDateCache.at = Date.now()
    latestShopDateCache.value = latest
    return latest
  } catch (error) {
    console.warn(`TikTok latest shop date: ${error.message}`)
    return latestShopDateCache.value || ''
  }
}

function compassFilenameRange(name) {
  const match = String(name || '').match(/(\d{8})-(\d{8})/)
  if (!match) return null
  const iso = (raw) => `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}`
  return { start: iso(match[1]), end: iso(match[2]) }
}

const BASE_HEADER_MAP = {
  'gmv dari kreator': 'gmv',
  'gmv from creators': 'gmv',
  'produk yang terjual dari kreator': 'items',
  'items sold from creators': 'items',
  'pengembalian dana': 'refund_gmv',
  'refunds': 'refund_gmv',
  'produk yang dikembalikan dananya': 'refund_items',
  'refunded items': 'refund_items',
  'aov': 'aov',
  'ctor': 'ctor',
  'video': 'videos',
  'videos': 'videos',
  'jumlah video': 'videos',
  'posted videos': 'videos',
  'siaran live': 'lives',
  'lives': 'lives',
  'live streams': 'lives',
  'jumlah konten sampel': 'sample_content',
  'ctr': 'ctr',
  'kreator dalam kolaborasi': 'creators',
  'creators in collaboration': 'creators',
  'perkiraan komisi': 'commission',
  'estimated commission': 'commission',
  'est. commission': 'commission',
  'sampel terkirim': 'samples',
  'samples shipped': 'samples',
  'kreator yang memosting konten': 'posting_creators',
  'creators who posted content': 'posting_creators',
  'kreator dengan penjualan': 'selling_creators',
  'creators with sales': 'selling_creators',
  'rata-rata kreator yang memosting konten harian': 'avg_posting',
  'rata-rata kreator dengan penjualan harian': 'avg_selling',
  'jumlah konten sampel': 'sample_content',
  'gmv konten': 'sample_content_gmv',
  'perkiraan cogs': 'sample_cogs',
  'perkiraan ongkir': 'sample_shipping',
  'roi 45 hari': 'sample_roi',
}

export async function ingestCompassBaseSnapshot({ dateStart, dateEnd, buffer }) {
  const metrics = parseCompassBaseWorkbook(buffer)
  if (!metrics.gmv) throw new Error('File Compass tidak berisi GMV dari kreator.')
  const supabase = getSupabaseAdmin()
  const snapshot = {
    tanggal: dateEnd,
    nama_partner: AFFILIATE_CENTER_PARTNER,
    platform: TIKTOK_AFFILIATE_PLATFORM,
    gmv: Math.round(metrics.gmv || 0),
    cost: Math.round(metrics.commission || 0),
    komisi_shopee: Math.round(metrics.commission || 0),
    komisi_tiktok: Math.round(metrics.commission || 0),
    items_sold: Math.round(metrics.items || 0),
    conv_rate: 0,
    roi: 0,
    jumlah_konten: Math.round(metrics.videos || 0),
    jumlah_live: Math.round(metrics.lives || 0),
    reach: Math.round(metrics.creators || 0),
    sample_tiktok: Math.round(metrics.samples || 0),
    take_rate_gmv: Number(metrics.ctor) || 0,
    engagement_rate: Number(metrics.ctr) || 0,
    fee_partnership: Math.round(metrics.refund_gmv || 0),
    sample_shopee: Math.round(metrics.refund_items || 0),
    keterangan_biaya: JSON.stringify({
      source: 'affiliate_center',
      dateStart,
      dateEnd,
      gmv_formula: 'compass_core_metrics',
      ctor: metrics.ctor || 0,
      avg_posting_daily: Math.round(metrics.avg_posting || 0),
      avg_selling_daily: Math.round(metrics.avg_selling || 0),
      sample_content: metrics.sample_content || 0,
      aov: metrics.aov || 0,
      creator_stats: {},
    }),
  }
  await replaceMatchingSnapshots(supabase, [snapshot], TIKTOK_AFFILIATE_PLATFORM)
  const { error } = await supabase.from('affiliate_paid').insert([{
    ...snapshot,
    conv_rate: capRate(snapshot.conv_rate),
    roi: capRate(snapshot.roi),
    take_rate_gmv: capRate(snapshot.take_rate_gmv),
    engagement_rate: capRate(snapshot.engagement_rate, 100),
  }])
  if (error) throw new Error(error.message)
  return {
    success: true,
    dateStart,
    dateEnd,
    ...metrics,
  }
}

function normalizeCompassHeader(value) {
  return String(value || '').trim().toLowerCase().replace(/\s+/g, ' ')
}

function mapBaseHeader(header) {
  const full = normalizeCompassHeader(String(header || '').split('\n')[0])
  const h = full
  if (BASE_HEADER_MAP[h]) return BASE_HEADER_MAP[h]
  const daily = /rata-rata|average|harian|\bdaily\b/.test(full)
  if (daily && /memosting|posted content|posting content/.test(full)) return 'avg_posting'
  if (daily && /penjualan|selling|with sales/.test(full)) return 'avg_selling'
  if (!daily && /kreator|creator/.test(full) && /memosting konten|posted content|posting content|who posted/.test(full)) {
    return 'posting_creators'
  }
  if (!daily && /kreator|creator/.test(full) && /dengan penjualan|with sales|at least one sale|generated sales/.test(full)) {
    return 'selling_creators'
  }
  if (/video/.test(h) && /dengan penjualan|with sales|generated sales/.test(h)) return 'videos_with_sales'
  if (/live/.test(h) && /dengan penjualan|with sales|generated sales/.test(h)) return 'lives_with_sales'
  if (/^pembeli$|^buyers?$|^customers$/.test(h)) return 'buyers'
  if (/^produk terjual$|^unique products?( sold)?$|^products sold$/.test(h)) return 'products'
  if (daily && /produk|product/.test(full) && /kolaborasi|collaboration/.test(full)) return 'avg_collab_products'
  if (/shoppable videos posted|creator shoppable videos|jumlah video|^videos?$/.test(h)) return 'videos'
  if (/shoppable live streams posted|creator shoppable live|siaran live|^lives?$|^live streams$/.test(h)) return 'lives'
  if (/total amount refunded|^pengembalian dana$|^refunds?$/.test(h)) return 'refund_gmv'
  if (/items refunded|produk yang dikembalikan|refunded items/.test(h)) return 'refund_items'
  if (/estimated amount calculated|estimated commission|perkiraan komisi|^est\.? commission$/.test(h)) return 'commission'
  if (/product samples you shipped|sampel terkirim|samples shipped/.test(h)) return 'samples'
  if (/sample content|konten sampel/.test(h) && /gmv|omzet/.test(h)) return 'sample_content_gmv'
  if (/jumlah konten sampel|sample content posted|sample posts/.test(h)) return 'sample_content'
  if (/estimated cogs|perkiraan cogs|sample cogs/.test(h)) return 'sample_cogs'
  if (/estimated shipping|perkiraan ongkir|sample shipping/.test(h)) return 'sample_shipping'
  if (/individual units sold|items sold from creator|produk yang terjual dari kreator/.test(h)) return 'items'
  if (/^gmv/.test(h) && /kreator|creator|customers who tapped/.test(h)) return 'gmv'
  if (/average amount each customer spends|^aov$/.test(h)) return 'aov'
  if (/kreator dalam kolaborasi|creators in collaboration/.test(h)) return 'creators'
  if (/^ctor$/.test(h)) return 'ctor'
  if (/^ctr$/.test(h)) return 'ctr'
  if (/^roi/.test(h) && /45|sample|sampel/.test(full)) return 'sample_roi'
  return null
}

function parseCompassBaseSheet(sheet) {
  const rows = xlsx.utils.sheet_to_json(sheet, { header: 1, defval: '', raw: true })
  let valueIdx = -1
  let best = 0
  rows.forEach((row, index) => {
    for (const cell of row) {
      const amount = parseIdMetric(cell)
      if (amount > best) {
        best = amount
        valueIdx = index
      }
    }
  })
  if (valueIdx < 0 || best < 1000) return {}
  let headerIdx = -1
  let headerScore = 0
  for (let index = valueIdx - 1; index >= Math.max(0, valueIdx - 4); index -= 1) {
    const score = (rows[index] || []).filter((cell) => mapBaseHeader(cell)).length
    if (score > headerScore) {
      headerScore = score
      headerIdx = index
    }
  }
  if (headerIdx < 0 || headerScore < 2) return {}
  const out = {}
  ;(rows[headerIdx] || []).forEach((header, index) => {
    const key = mapBaseHeader(header)
    if (!key || out[key] != null) return
    out[key] = parseIdMetric((rows[valueIdx] || [])[index])
  })
  return out
}

export function parseCompassBaseWorkbook(buffer) {
  const wb = xlsx.read(buffer, { type: 'buffer' })
  const out = {}
  for (const name of wb.SheetNames) {
    const part = parseCompassBaseSheet(wb.Sheets[name])
    for (const [key, value] of Object.entries(part)) {
      if (out[key] == null || out[key] === 0) out[key] = value
    }
  }
  return out
}

export async function ingestCompassCreatorSnapshot({ dateStart, dateEnd, buffer }) {
  const creators = parseCompassCreatorWorkbook(buffer)
  const stats = {}
  const totals = {
    gmv: 0, items: 0, refund_gmv: 0, refund_items: 0, commission: 0,
    videos: 0, lives: 0, samples: 0, orders: 0,
  }
  for (const row of creators) {
    if (!keepCompassCreator(row)) continue
    stats[row.nama] = statFromCompassRow(row)
    totals.gmv += Number(row.gmv) || 0
    totals.items += Number(row.items) || 0
    totals.refund_gmv += Number(row.refund) || 0
    totals.refund_items += Number(row.refundItems) || 0
    totals.commission += Number(row.commission) || 0
    totals.videos += Number(row.videos) || 0
    totals.lives += Number(row.lives) || 0
    totals.samples += Number(row.samples) || 0
    totals.orders += Number(row.orders) || 0
  }
  const stored = Object.values(stats)
  const postingCreators = stored.filter((row) => Number(row.videos) > 0 || Number(row.lives) > 0).length
  const sellingCreators = stored.filter((row) => Number(row.gmv) > 0 || Number(row.orders) > 0 || Number(row.refund) > 0).length
  const supabase = getSupabaseAdmin()
  const { data: existing, error: findError } = await supabase
    .from('affiliate_paid')
    .select('id,keterangan_biaya,gmv,cost,items_sold,jumlah_konten,jumlah_live,sample_tiktok,fee_partnership,sample_shopee')
    .eq('platform', TIKTOK_AFFILIATE_PLATFORM)
    .eq('nama_partner', AFFILIATE_CENTER_PARTNER)
    .eq('tanggal', dateEnd)
    .limit(20)
  if (findError) throw new Error(findError.message)
  const matched = (existing || []).find((row) => {
    const meta = parseSnapshotMeta(row)
    return meta.dateStart === dateStart && meta.dateEnd === dateEnd
  })
  const prev = parseSnapshotMeta(matched)
  const snapshot = {
    tanggal: dateEnd,
    nama_partner: AFFILIATE_CENTER_PARTNER,
    platform: TIKTOK_AFFILIATE_PLATFORM,
    gmv: Math.round(pickPositive(matched?.gmv, totals.gmv)),
    cost: Math.round(pickPositive(matched?.cost, prev.commission, totals.commission)),
    komisi_shopee: Math.round(pickPositive(matched?.cost, totals.commission)),
    komisi_tiktok: Math.round(pickPositive(matched?.cost, totals.commission)),
    items_sold: Math.round(pickPositive(matched?.items_sold, totals.items)),
    conv_rate: 0,
    roi: 0,
    jumlah_konten: Math.round(pickPositive(matched?.jumlah_konten, totals.videos)),
    jumlah_live: Math.round(pickPositive(matched?.jumlah_live, totals.lives)),
    sample_tiktok: Math.round(pickPositive(matched?.sample_tiktok, totals.samples)),
    take_rate_gmv: Number(prev.ctor) || 0,
    fee_partnership: Math.round(pickPositive(matched?.fee_partnership, totals.refund_gmv)),
    sample_shopee: Math.round(pickPositive(matched?.sample_shopee, totals.refund_items)),
    keterangan_biaya: JSON.stringify({
      ...prev,
      source: 'affiliate_center',
      dateStart,
      dateEnd,
      gmv_formula: prev.gmv_formula || 'creator_list',
      creator_list_source: 'seller_center_creator_list',
      compass_creator_through: dateEnd,
      posting_creators_official: postingCreators || Number(prev.posting_creators_official) || 0,
      selling_creators_official: sellingCreators || Number(prev.selling_creators_official) || 0,
      creator_stats: stats,
      avg_posting_daily: Number(prev.avg_posting_daily) || 0,
      avg_selling_daily: Number(prev.avg_selling_daily) || 0,
    }),
  }
  await replaceMatchingSnapshots(supabase, [snapshot], TIKTOK_AFFILIATE_PLATFORM)
  const { error } = await supabase.from('affiliate_paid').insert([{
    ...snapshot,
    conv_rate: capRate(snapshot.conv_rate),
    roi: capRate(snapshot.roi),
    take_rate_gmv: capRate(snapshot.take_rate_gmv),
  }])
  if (error) throw new Error(error.message)
  return {
    success: true,
    dateStart,
    dateEnd,
    creators: Object.keys(stats).length,
    ...totals,
  }
}

function mapCreatorHeader(header) {
  const full = normalizeCompassHeader(header)
  const first = normalizeCompassHeader(String(header || '').split('\n')[0])
  if (/creator username|affiliate username|nama kreator|^username$|^kreator$|^creator name$/.test(first)) return 'nama'
  if (/^gmv|gmv dari kreator|creator-attributed gmv|affiliate gmv/.test(first) || /gmv generated by customers/.test(full)) return 'gmv'
  if (/pengembalian dana|^refunds?$|amount refunded/.test(first) || /total amount refunded/.test(full)) return 'refund'
  if (/perkiraan komisi|estimated commission|^est\.? commission$/.test(first) || /estimated amount calculated/.test(full)) return 'commission'
  if (/pesanan teratribusi|attributed orders|affiliate orders|^orders$|^pesanan$/.test(first)) return 'orders'
  if (/produk yang terjual|items sold|^items$/.test(first)) return 'items'
  if (/produk yang dikembalikan|items refunded|refunded items/.test(first)) return 'refundItems'
  if (/^videos?$|shoppable videos/.test(first) || /shoppable videos posted/.test(full)) return 'videos'
  if (/^siaran live$|^lives?$|live streams/.test(first) || /shoppable live/.test(full)) return 'lives'
  if (/sampel terkirim|samples shipped/.test(first) || /product samples you shipped/.test(full)) return 'samples'
  if (/^ctor$/.test(first)) return 'ctor'
  if (/tayangan|video views|^views$/.test(first)) return 'views'
  if (/impresi produk|product impressions/.test(first)) return 'impressions'
  if (/^aov$/.test(first)) return 'aov'
  return null
}

function parseCompassCreatorWorkbook(buffer) {
  const wb = xlsx.read(buffer, { type: 'buffer' })
  const sheet = wb.Sheets[wb.SheetNames[0]]
  const rows = xlsx.utils.sheet_to_json(sheet, { header: 1, defval: '', raw: true })
  const headerIdx = rows.findIndex((row) => row.some((cell) => mapCreatorHeader(cell) === 'nama'))
  if (headerIdx < 0) return []
  const keys = (rows[headerIdx] || []).map((cell) => mapCreatorHeader(cell))
  return rows.slice(headerIdx + 1).map((row) => {
    const record = {}
    keys.forEach((key, index) => {
      if (key && record[key] == null) record[key] = row[index]
    })
    const nama = String(record.nama || '').trim()
    if (!nama || nama.length > 80) return null
    if (/generated by customers|gmv yang dihasilkan|creator username/i.test(nama)) return null
    return {
      nama,
      username: nama,
      gmv: parseIdMetric(record.gmv),
      refund: parseIdMetric(record.refund),
      commission: parseIdMetric(record.commission),
      orders: parseIdMetric(record.orders),
      items: parseIdMetric(record.items),
      refundItems: parseIdMetric(record.refundItems),
      videos: parseIdMetric(record.videos),
      lives: parseIdMetric(record.lives),
      samples: parseIdMetric(record.samples),
      ctor: parseIdMetric(record.ctor),
      views: parseIdMetric(record.views),
      impressions: parseIdMetric(record.impressions),
      aov: parseIdMetric(record.aov),
      official: true,
    }
  }).filter(Boolean)
}

const COMPASS_DISK_DIR = path.join(process.cwd(), 'data', 'compass')

function compassDiskFile(moduleType, dateStart, dateEnd) {
  return path.join(COMPASS_DISK_DIR, `${moduleType}_${dateStart}_${dateEnd}.xlsx`)
}

function readDiskCompass(moduleType, dateStart, dateEnd) {
  try {
    const file = compassDiskFile(moduleType, dateStart, dateEnd)
    if (!fs.existsSync(file)) return null
    const buffer = fs.readFileSync(file)
    return buffer.length > 100 ? buffer : null
  } catch {
    return null
  }
}

// Parsing a creator export takes seconds and blocks the server while it runs.
// The parsed rows are kept next to the file so each export is parsed once.
function readDiskCompassCreators(dateStart, dateEnd) {
  const file = compassDiskFile('CREATOR', dateStart, dateEnd)
  const side = `${file}.rows-v1.json`
  try {
    const stat = fs.statSync(file)
    if (stat.size <= 100) return null
    try {
      if (fs.statSync(side).mtimeMs >= stat.mtimeMs) {
        const cached = JSON.parse(fs.readFileSync(side, 'utf8'))
        if (Array.isArray(cached)) return cached
      }
    } catch { /* no parsed copy yet */ }
    const rows = parseCompassCreatorWorkbook(fs.readFileSync(file))
    try { fs.writeFileSync(side, JSON.stringify(rows)) } catch { /* the parsed copy is optional */ }
    return rows
  } catch {
    return null
  }
}

function writeDiskCompass(moduleType, dateStart, dateEnd, buffer) {
  fs.mkdirSync(COMPASS_DISK_DIR, { recursive: true })
  fs.writeFileSync(compassDiskFile(moduleType, dateStart, dateEnd), buffer)
}

function compassResultFromBuffer(moduleType, buffer) {
  return moduleType === 'BASE'
    ? { task: { file_name: 'disk' }, metrics: parseCompassBaseWorkbook(buffer), creators: [] }
    : { task: { file_name: 'disk' }, metrics: null, creators: parseCompassCreatorWorkbook(buffer) }
}

function compassFileBuffer(payload) {
  const b64 = payload?.file?.base64 || payload?.base64 || payload?.file_base64
  if (!b64) return null
  return Buffer.from(String(b64), 'base64')
}

async function waitCompassTask(accessToken, shopCipher, docType, taskId, tries = 24, options = {}) {
  let task = null
  for (let i = 0; i < tries; i += 1) {
    const data = await tiktokListCompassTasks({ accessToken, shopCipher, docType })
    const tasks = data.tasks || data.list || []
    task = taskId
      ? tasks.find((row) => String(row.id) === String(taskId))
      : tasks.find((row) => row.status === 'SUCCEEDED')
        || tasks.find((row) => row.status === 'RUNNING')
        || tasks[0]
    if (!task) {
      // A task that was just created can take a few seconds to show up in the list.
      if (taskId && options.waitListed && i < tries - 1) {
        await sleep(2500)
        continue
      }
      return null
    }
    if (task.status === 'SUCCEEDED') return task
    if (task.status === 'FAILED') throw new Error(`Compass ${docType} gagal diekspor`)
    if (!taskId && task.status !== 'RUNNING') return null
    await sleep(2500)
  }
  return task?.status === 'SUCCEEDED' ? task : null
}

// Used by the scheduled downloader: poll the task list until the export for
// this exact range is ready, so the file lands in the same cycle it was created.
async function waitCompassTaskForRange(accessToken, shopCipher, docType, dateStart, dateEnd, tries = 15) {
  for (let i = 0; i < tries; i += 1) {
    await sleep(2500)
    const listed = await tiktokListCompassTasks({ accessToken, shopCipher, docType })
    const tasks = listed.tasks || listed.list || []
    const done = tasks.find((row) => {
      if (String(row.status || '') !== 'SUCCEEDED') return false
      const range = compassFilenameRange(row.file_name)
      if (!range) return false
      if (dateStart && range.start !== dateStart) return false
      return range.end === dateEnd
    })
    if (done) return done
  }
  return null
}

const compassReportCache = new Map()
const COMPASS_REPORT_TTL_MS = 10 * 60 * 1000
const COMPASS_COOL_MS = 10 * 60 * 1000
let compassCreateCoolUntil = 0

function markCompassBusy(error) {
  const message = String(error?.message || error || '')
  if (/too many|rate limit|36009002/i.test(message)) {
    compassCreateCoolUntil = Date.now() + COMPASS_COOL_MS
    console.warn(`TikTok Compass cooldown ${Math.round(COMPASS_COOL_MS / 1000)}s`)
  }
}

function canCreateCompass() {
  return Date.now() >= compassCreateCoolUntil
}

function compassCacheKey(moduleType, dateStart, dateEnd) {
  return `${moduleType}|${dateStart}|${dateEnd}`
}

function keepCompassCreator(row) {
  return Boolean(row?.nama) && (
    Number(row.gmv) > 0
    || Number(row.refund) > 0
    || Number(row.videos) > 0
    || Number(row.lives) > 0
    || Number(row.samples) > 0
  )
}

function statFromCompassRow(row) {
  return {
    username: row.nama,
    nickname: '',
    gmv: Number(row.gmv) || 0,
    refund: Number(row.refund) || 0,
    commission: Number(row.commission) || 0,
    orders: Number(row.orders) || 0,
    items: Number(row.items) || 0,
    refundItems: Number(row.refundItems) || 0,
    videos: Number(row.videos) || 0,
    lives: Number(row.lives) || 0,
    samples: Number(row.samples) || 0,
    ctor: Number(row.ctor) || 0,
    views: Number(row.views) || 0,
    impressions: Number(row.impressions) || 0,
    aov: Number(row.aov) || 0,
    clicks: 0,
    official: true,
  }
}

function totalsFromCompassCreators(creators) {
  return creators.reduce((acc, row) => {
    acc.gmv += Number(row.gmv) || 0
    acc.items += Number(row.items) || 0
    acc.refund_gmv += Number(row.refund) || 0
    acc.refund_items += Number(row.refundItems) || 0
    acc.commission += Number(row.commission) || 0
    acc.videos += Number(row.videos) || 0
    acc.lives += Number(row.lives) || 0
    acc.samples += Number(row.samples) || 0
    acc.orders += Number(row.orders) || 0
    return acc
  }, {
    gmv: 0, items: 0, refund_gmv: 0, refund_items: 0,
    commission: 0, videos: 0, lives: 0, samples: 0, orders: 0,
  })
}

async function loadCompassReport(accessToken, shopCipher, moduleType, windowType, dateEnd, dateStart, options = {}) {
  const allowCreate = options.allowCreate !== false
  const cacheKey = compassCacheKey(moduleType, dateStart, dateEnd)
  const cached = compassReportCache.get(cacheKey)
  if (cached && Date.now() - cached.at < COMPASS_REPORT_TTL_MS) return cached.value
  const diskCreators = moduleType === 'CREATOR' ? readDiskCompassCreators(dateStart, dateEnd) : null
  if (diskCreators?.length) {
    const result = { task: { file_name: 'disk' }, metrics: null, creators: diskCreators }
    compassReportCache.set(cacheKey, { at: Date.now(), value: result })
    return result
  }
  const disk = readDiskCompass(moduleType, dateStart, dateEnd)
  if (disk) {
    const result = compassResultFromBuffer(moduleType, disk)
    const complete = moduleType === 'BASE' ? Number(result.metrics?.gmv) > 0 : result.creators.length > 0
    if (complete) {
      compassReportCache.set(cacheKey, { at: Date.now(), value: result })
      return result
    }
  }
  if (options.download !== true) return null
  let task = null
  try {
    const listed = await tiktokListCompassTasks({ accessToken, shopCipher, docType: moduleType })
    const tasks = listed.tasks || listed.list || []
    const matchRange = (row) => {
      const range = compassFilenameRange(row.file_name)
      if (!range) return false
      if (dateStart && range.start !== dateStart) return false
      return range.end === dateEnd
    }
    task = tasks.find((row) => row.status === 'SUCCEEDED' && matchRange(row)) || null
    if (!task) {
      const running = tasks.find((row) => /RUNNING|PENDING|PROCESSING/i.test(String(row.status || '')) && matchRange(row))
      if (running?.id) task = await waitCompassTask(accessToken, shopCipher, moduleType, running.id, 20)
    }
  } catch (error) {
    markCompassBusy(error)
    console.warn(`TikTok Compass list ${moduleType}: ${error.message}`)
  }
  if (!task && allowCreate && !canCreateCompass()) {
    const wait = Math.min(25_000, Math.max(0, compassCreateCoolUntil - Date.now()))
    if (wait) await sleep(wait)
    try {
      const listed = await tiktokListCompassTasks({ accessToken, shopCipher, docType: moduleType })
      const tasks = listed.tasks || listed.list || []
      const matchRange = (row) => {
        const range = compassFilenameRange(row.file_name)
        if (!range) return false
        if (dateStart && range.start !== dateStart) return false
        return range.end === dateEnd
      }
      task = tasks.find((row) => row.status === 'SUCCEEDED' && matchRange(row)) || null
    } catch (error) {
      markCompassBusy(error)
      console.warn(`TikTok Compass relist ${moduleType}: ${error.message}`)
    }
  }
  if (!task && allowCreate && canCreateCompass()) {
    try {
      const created = await tiktokCreateCompassTask({
        accessToken,
        shopCipher,
        moduleType,
        windowType,
        endDay: dateEnd,
        planType: moduleType === 'CREATOR' ? 'ALL' : undefined,
      })
      const taskId = created?.task?.id || created?.id || created?.task_id || null
      if (taskId) {
        task = await waitCompassTask(accessToken, shopCipher, moduleType, taskId, 15, { waitListed: options.waitNew === true })
      }
      if (!task && options.waitNew === true) {
        task = await waitCompassTaskForRange(accessToken, shopCipher, moduleType, dateStart, dateEnd, taskId ? 4 : 15)
      }
    } catch (error) {
      markCompassBusy(error)
      console.warn(`TikTok Compass create ${moduleType}: ${error.message}`)
      if (/available export day/i.test(error.message)) throw error
    }
  }
  if (!task?.id) return null
  const range = compassFilenameRange(task.file_name)
  const savedStart = range?.start || dateStart
  const savedEnd = range?.end || dateEnd
  let file
  try {
    file = await tiktokDownloadCompassFile({ accessToken, shopCipher, taskId: task.id })
  } catch (error) {
    markCompassBusy(error)
    throw error
  }
  const buffer = compassFileBuffer(file)
  if (!buffer) return { task, metrics: null, creators: [] }
  writeDiskCompass(moduleType, savedStart, savedEnd, buffer)
  const result = moduleType === 'BASE'
    ? { task, metrics: parseCompassBaseWorkbook(buffer), creators: [] }
    : { task, metrics: null, creators: readDiskCompassCreators(savedStart, savedEnd) || parseCompassCreatorWorkbook(buffer) }
  const complete = moduleType === 'BASE' ? Number(result.metrics?.gmv) > 0 : result.creators.length > 0
  if (complete) compassReportCache.set(cacheKey, { at: Date.now(), value: result })
  return result
}

function emptyCompassBaseMetrics() {
  return {
    gmv: 0, items: 0, refund_gmv: 0, refund_items: 0, commission: 0,
    videos: 0, lives: 0, samples: 0, orders: 0, creators: 0,
    posting_creators: 0, selling_creators: 0,
    ctor: 0, ctr: 0, aov: 0, avg_posting: 0, avg_selling: 0, sample_content: 0,
    sample_content_gmv: 0, sample_cogs: 0, sample_shipping: 0, sample_roi: 0,
  }
}

function addCompassBaseMetrics(left, right) {
  if (!right) return left
  const next = {
    gmv: (left.gmv || 0) + (Number(right.gmv) || 0),
    items: (left.items || 0) + (Number(right.items) || 0),
    refund_gmv: (left.refund_gmv || 0) + (Number(right.refund_gmv) || 0),
    refund_items: (left.refund_items || 0) + (Number(right.refund_items) || 0),
    commission: (left.commission || 0) + (Number(right.commission) || 0),
    videos: (left.videos || 0) + (Number(right.videos) || 0),
    lives: (left.lives || 0) + (Number(right.lives) || 0),
    samples: (left.samples || 0) + (Number(right.samples) || 0),
    orders: (left.orders || 0) + (Number(right.orders) || 0),
    creators: Math.max(left.creators || 0, Number(right.creators) || 0),
    posting_creators: (left.posting_creators || 0) + (Number(right.posting_creators) || 0),
    selling_creators: (left.selling_creators || 0) + (Number(right.selling_creators) || 0),
    ctor: 0,
    ctr: 0,
    aov: 0,
    avg_posting: 0,
    avg_selling: 0,
    sample_content: (left.sample_content || 0) + (Number(right.sample_content) || 0),
    sample_content_gmv: (left.sample_content_gmv || 0) + (Number(right.sample_content_gmv) || 0),
    sample_cogs: (left.sample_cogs || 0) + (Number(right.sample_cogs) || 0),
    sample_shipping: (left.sample_shipping || 0) + (Number(right.sample_shipping) || 0),
    sample_roi: 0,
  }
  next.ctor = Number(right.ctor) || Number(left.ctor) || 0
  next.ctr = Number(right.ctr) || Number(left.ctr) || 0
  next.aov = next.orders > 0 ? Math.round(next.gmv / next.orders) : (Number(right.aov) || Number(left.aov) || 0)
  next.sample_roi = next.sample_cogs > 0
    ? Number((next.sample_content_gmv / next.sample_cogs).toFixed(2))
    : (Number(right.sample_roi) || Number(left.sample_roi) || 0)
  const leftDays = 1
  next.avg_posting = Math.round(((Number(left.avg_posting) || 0) + (Number(right.avg_posting) || 0)) / 2) || Number(right.avg_posting) || Number(left.avg_posting) || 0
  next.avg_selling = Math.round(((Number(left.avg_selling) || 0) + (Number(right.avg_selling) || 0)) / 2) || Number(right.avg_selling) || Number(left.avg_selling) || 0
  void leftDays
  return next
}

function sampleMetricsFromWorkbook(buffer, fromSampleAnalysis) {
  const metrics = parseCompassBaseWorkbook(buffer)
  if (
    !Number(metrics.sample_content_gmv)
    && !Number(metrics.sample_content)
    && !Number(metrics.samples)
    && !Number(metrics.sample_roi)
  ) return null
  return {
    sample_content: Number(metrics.sample_content) || 0,
    sample_content_gmv: Math.round(Number(metrics.sample_content_gmv) || 0),
    sample_cogs: Math.round(Number(metrics.sample_cogs) || 0),
    sample_shipping: Math.round(Number(metrics.sample_shipping) || 0),
    sample_roi: Number(metrics.sample_roi) || 0,
    samples: Math.round(Number(metrics.samples) || 0),
    fromSampleAnalysis: Boolean(fromSampleAnalysis),
  }
}

function sampleNoteFromDisk(dateStart, dateEnd) {
  const sampleBuffer = readDiskCompass('SAMPLE', dateStart, dateEnd)
  if (sampleBuffer) {
    const exact = sampleMetricsFromWorkbook(sampleBuffer, true)
    if (exact) return exact
  }
  const segs = compassCoverPlan(dateStart, dateEnd)
  if (!segs.length) return null
  let metrics = emptyCompassBaseMetrics()
  let files = 0
  for (const seg of segs) {
    const buffer = readDiskCompass('BASE', seg.dateStart, seg.dateEnd)
    if (!buffer) continue
    const part = parseCompassBaseWorkbook(buffer)
    metrics.samples += Number(part.samples) || 0
    metrics.sample_content += Number(part.sample_content) || 0
    files += 1
  }
  if (!files) return null
  return {
    sample_content: Number(metrics.sample_content) || 0,
    sample_content_gmv: 0,
    sample_cogs: 0,
    sample_shipping: 0,
    sample_roi: 0,
    samples: Math.round(Number(metrics.samples) || 0),
    fromSampleAnalysis: false,
  }
}

function mergeCompassCreatorRows(groups) {
  const map = {}
  for (const rows of groups) {
    for (const row of rows || []) {
      // Sum every row first. A creator can have a day with only refunded items
      // or commission and no GMV; dropping that day would understate the range.
      if (!row?.nama) continue
      const name = row.nama
      if (!map[name]) {
        map[name] = { ...row, official: true }
        continue
      }
      const cur = map[name]
      cur.gmv += Number(row.gmv) || 0
      cur.refund += Number(row.refund) || 0
      cur.commission += Number(row.commission) || 0
      cur.orders += Number(row.orders) || 0
      cur.items += Number(row.items) || 0
      cur.refundItems += Number(row.refundItems) || 0
      cur.videos += Number(row.videos) || 0
      cur.lives += Number(row.lives) || 0
      cur.samples += Number(row.samples) || 0
      cur.views += Number(row.views) || 0
      cur.impressions += Number(row.impressions) || 0
    }
  }
  return Object.values(map).filter(keepCompassCreator).map((row) => ({
    ...row,
    aov: Number(row.orders) > 0 ? Math.round(Number(row.gmv) / Number(row.orders)) : Number(row.aov) || 0,
    official: true,
  }))
}

async function loadCoveredCompass(accessToken, shopCipher, dateStart, dateEnd, options = {}) {
  const allowCreate = options.allowCreate !== false
  const exactCreators = options.skipCreators
    ? []
    : (readDiskCompassCreators(dateStart, dateEnd) || []).filter(keepCompassCreator)
  const plan = compassCoverPlan(dateStart, dateEnd)
  if (!plan.length) {
    return {
      metrics: null,
      creators: exactCreators,
      files: exactCreators.length ? [`${dateStart}|${dateEnd}`] : [],
      complete: false,
      baseReady: false,
      creatorsReady: exactCreators.length > 0,
      plan,
    }
  }
  const segments = []
  const download = options.download === true
  const skipSegmentCreators = options.skipCreators || exactCreators.length > 0
  for (const seg of plan) {
    if (download && allowCreate && segments.length) await sleep(800)
    const [base, creator] = await Promise.all([
      options.skipBase
        ? null
        : loadCompassReport(
          accessToken,
          shopCipher,
          'BASE',
          seg.window.window_type,
          seg.dateEnd,
          seg.dateStart,
          { allowCreate, download },
        ).catch((error) => {
          markCompassBusy(error)
          console.warn(`TikTok Compass BASE ${seg.dateStart}..${seg.dateEnd}: ${error.message}`)
          return null
        }),
      skipSegmentCreators
        ? null
        : loadCompassReport(
          accessToken,
          shopCipher,
          'CREATOR',
          seg.window.window_type,
          seg.dateEnd,
          seg.dateStart,
          { allowCreate, download },
        ).catch((error) => {
          markCompassBusy(error)
          console.warn(`TikTok Compass CREATOR ${seg.dateStart}..${seg.dateEnd}: ${error.message}`)
          return null
        }),
    ])
    console.log(
      `TikTok Compass seg ${seg.dateStart}..${seg.dateEnd} · BASE gmv ${Math.round(base?.metrics?.gmv || 0)} videos ${Math.round(base?.metrics?.videos || 0)} refund ${Math.round(base?.metrics?.refund_gmv || 0)} komisi ${Math.round(base?.metrics?.commission || 0)} · CREATOR ${(creator?.creators || []).filter(keepCompassCreator).length}`
    )
    segments.push({
      ...seg,
      metrics: base?.metrics || null,
      creators: (creator?.creators || []).filter(keepCompassCreator),
      creatorRows: creator?.creators || [],
    })
  }
  const baseReady = segments.every((seg) => options.skipBase || Number(seg.metrics?.gmv) > 0)
  const creatorsReady = exactCreators.length > 0 || segments.every((seg) => options.skipCreators || seg.creators.length > 0)
  const complete = baseReady && creatorsReady
  const metrics = segments.reduce(
    (acc, seg) => addCompassBaseMetrics(acc, seg.metrics),
    emptyCompassBaseMetrics(),
  )
  const creators = exactCreators.length
    ? exactCreators
    : mergeCompassCreatorRows(segments.map((seg) => seg.creatorRows))
  if (creatorsReady && creators.length) {
    const postingUnique = creators.filter((row) => Number(row.videos) > 0 || Number(row.lives) > 0).length
    const sellingUnique = creators.filter((row) => (
      Number(row.orders) > 0 || Number(row.gmv) > 0 || Number(row.refund) > 0
    )).length
    if ((segments.length > 1 || !(Number(metrics.posting_creators) > 0)) && postingUnique > 0) {
      metrics.posting_creators = postingUnique
    }
    if ((segments.length > 1 || !(Number(metrics.selling_creators) > 0)) && sellingUnique > 0) {
      metrics.selling_creators = sellingUnique
    }
    if (!(Number(metrics.samples) > 0)) {
      metrics.samples = creators.reduce((sum, row) => sum + (Number(row.samples) || 0), 0)
    }
  }
  const files = plan.map((seg) => `${seg.dateStart}|${seg.dateEnd}`)
  console.log(
    `TikTok Compass cover ${dateStart}..${dateEnd} · ${files.join(' + ')} · GMV ${Math.round(metrics.gmv || 0)} · videos ${Math.round(metrics.videos || 0)} · ${creators.length} kreator${complete ? '' : ' · incomplete'}${baseReady ? '' : ' · base-incomplete'}`
  )
  const safeMetrics = (baseReady && Number(metrics.gmv) > 0) || creatorsReady || Number(metrics.videos) > 0 || Number(metrics.refund_gmv) > 0 || Number(metrics.posting_creators) > 0
    ? {
      ...metrics,
      gmv: baseReady ? metrics.gmv : 0,
      items: baseReady ? metrics.items : 0,
      commission: baseReady ? metrics.commission : 0,
    }
    : null
  return {
    metrics: safeMetrics,
    creators,
    files,
    complete,
    baseReady,
    creatorsReady,
    plan,
  }
}

function capRate(value, max = 9999.99) {
  const n = Number(value)
  if (!Number.isFinite(n) || n <= 0) return 0
  return Number(Math.min(max, n).toFixed(2))
}

function parseSnapshotMeta(row) {
  try {
    return JSON.parse(row?.keterangan_biaya || '{}')
  } catch {
    return {}
  }
}

function contentSplitHasGmv(content) {
  if (!content || typeof content !== 'object') return false
  return ['VIDEO', 'LIVE', 'SHOP', 'LINKSHARE'].some((key) => Number(content[key]) > 0)
}

function snapshotHasGmvSplit(note) {
  const content = note?.content || {}
  const collab = note?.collab || {}
  return contentSplitHasGmv(content)
    || Number(collab.open) > 0
    || Number(collab.target) > 0
    || Number(collab.partner) > 0
}

async function replaceMatchingSnapshots(supabase, snapshots, platform) {
  for (const snap of snapshots) {
    const metaNew = parseSnapshotMeta(snap)
    const { data, error } = await supabase
      .from('affiliate_paid')
      .select('id,keterangan_biaya')
      .eq('platform', platform)
      .eq('nama_partner', AFFILIATE_CENTER_PARTNER)
      .eq('tanggal', snap.tanggal)
      .limit(20)
    if (error) throw new Error(`Gagal membaca snapshot affiliate: ${error.message}`)
    const ids = (data || [])
      .filter((row) => {
        const meta = parseSnapshotMeta(row)
        return meta.dateStart === metaNew.dateStart && meta.dateEnd === metaNew.dateEnd
      })
      .map((row) => row.id)
    if (!ids.length) continue
    const { error: delError } = await supabase
      .from('affiliate_paid')
      .delete()
      .in('id', ids)
    if (delError) throw new Error(`Gagal mengganti snapshot affiliate: ${delError.message}`)
  }
}

async function persistAffiliateCenterSnapshot({
  dateStart,
  dateEnd,
  metrics = {},
  creators = [],
  officialCards = null,
  extraNote = {},
}) {
  const supabase = getSupabaseAdmin()
  const { data: existing, error: findError } = await supabase
    .from('affiliate_paid')
    .select('id,keterangan_biaya,gmv,cost,items_sold,jumlah_konten,jumlah_live,sample_tiktok,fee_partnership,sample_shopee,take_rate_gmv,reach')
    .eq('platform', TIKTOK_AFFILIATE_PLATFORM)
    .eq('nama_partner', AFFILIATE_CENTER_PARTNER)
    .eq('tanggal', dateEnd)
    .limit(20)
  if (findError) throw new Error(findError.message)
  const matched = (existing || []).find((row) => {
    const meta = parseSnapshotMeta(row)
    return meta.dateStart === dateStart && meta.dateEnd === dateEnd
  })
  const prev = parseSnapshotMeta(matched)
  const prevStats = prev.creator_stats || {}
  const stats = {}
  const liveCreators = (creators || []).filter(keepCompassCreator)
  if (liveCreators.length) {
    for (const row of liveCreators) stats[row.nama] = statFromCompassRow(row)
  } else {
    Object.assign(stats, prevStats)
  }
  const contentStats = officialCards?.creatorContent || {}
  for (const [nama, row] of Object.entries(contentStats)) {
    if (!stats[nama] && !prevStats[nama]) continue
    stats[nama] = {
      ...(stats[nama] || prevStats[nama] || {}),
      videos: Number(row.videos) || Number(stats[nama]?.videos) || 0,
      lives: Number(row.lives) || Number(stats[nama]?.lives) || 0,
    }
  }
  const coreExact = Boolean(extraNote.core_metrics_exact)
  const coreCard = (metricValue, ...fallbacks) => {
    const metric = Number(metricValue)
    if (coreExact && Number.isFinite(metric) && metric > 0) return Math.round(metric)
    return Math.round(pickPositive(metricValue, ...fallbacks))
  }
  const snapshot = {
    tanggal: dateEnd,
    nama_partner: AFFILIATE_CENTER_PARTNER,
    platform: TIKTOK_AFFILIATE_PLATFORM,
    gmv: coreCard(metrics.gmv, matched?.gmv, officialCards?.gmv),
    cost: coreCard(metrics.commission, matched?.cost),
    komisi_shopee: coreCard(metrics.commission, matched?.cost),
    komisi_tiktok: coreCard(metrics.commission, matched?.cost),
    items_sold: coreCard(metrics.items, matched?.items_sold, officialCards?.items),
    conv_rate: 0,
    roi: 0,
    jumlah_konten: coreCard(metrics.videos, matched?.jumlah_konten, officialCards?.videos),
    jumlah_live: coreCard(metrics.lives, matched?.jumlah_live, officialCards?.lives),
    reach: Math.round(pickPositive(officialCards?.posters, metrics.creators, matched?.reach, Object.keys(stats).length)),
    sample_tiktok: Math.round(Number(metrics.samples) || Number(matched?.sample_tiktok) || 0),
    take_rate_gmv: Number(metrics.ctor) || Number(matched?.take_rate_gmv) || Number(prev.ctor) || 0,
    engagement_rate: Number(metrics.ctr) || Number(prev.ctr) || 0,
    fee_partnership: coreCard(metrics.refund_gmv, matched?.fee_partnership),
    sample_shopee: Math.round(Number(metrics.refund_items) || Number(matched?.sample_shopee) || 0),
    keterangan_biaya: JSON.stringify({
      ...prev,
      source: 'affiliate_center',
      dateStart,
      dateEnd,
      gmv_formula: officialCards?.gmv
        ? 'creator_video_attributed+creator_live_attributed+affiliate_product_card'
        : (prev.gmv_formula || 'compass_creator_list'),
      ctor: Number(metrics.ctor) || Number(prev.ctor) || 0,
      creator_stats: stats,
      sample_content: Number(metrics.sample_content) || Number(prev.sample_content) || 0,
      sample_content_gmv: Math.round(pickPositive(metrics.sample_content_gmv, prev.sample_content_gmv)),
      sample_cogs: Math.round(pickPositive(metrics.sample_cogs, prev.sample_cogs)),
      sample_shipping: Math.round(pickPositive(metrics.sample_shipping, prev.sample_shipping)),
      sample_roi: Number(metrics.sample_roi) || Number(prev.sample_roi) || 0,
      aov: Number(metrics.aov) || Number(prev.aov) || 0,
      avg_posting_daily: Math.round(pickPositive(metrics.avg_posting, officialCards?.avgPosting, prev.avg_posting_daily)),
      avg_selling_daily: Math.round(pickPositive(metrics.avg_selling, prev.avg_selling_daily)),
      posting_creators_official: Math.round(pickPositive(metrics.posting_creators, prev.posting_creators_official)),
      selling_creators_official: Math.round(pickPositive(metrics.selling_creators, prev.selling_creators_official)),
      videos_source: Number(metrics.videos) > 0 ? 'compass' : (prev.videos_source || ''),
      latest_available_date: officialCards?.latest || prev.latest_available_date || '',
      live_synced_at: new Date().toISOString(),
      content_complete: Boolean(officialCards?.contentComplete || prev.content_complete),
      content: contentSplitHasGmv(officialCards?.content) ? officialCards.content : prev.content,
      trend: Array.isArray(officialCards?.trend) && officialCards.trend.length
        ? officialCards.trend
        : prev.trend,
      ...extraNote,
    }),
  }
  await replaceMatchingSnapshots(supabase, [snapshot], TIKTOK_AFFILIATE_PLATFORM)
  const { error } = await supabase.from('affiliate_paid').insert([{
    ...snapshot,
    conv_rate: capRate(snapshot.conv_rate),
    roi: capRate(snapshot.roi),
    take_rate_gmv: capRate(snapshot.take_rate_gmv),
    engagement_rate: capRate(snapshot.engagement_rate, 100),
  }])
  if (error) throw new Error(error.message)
  return {
    snapshot,
    creatorCount: Object.keys(stats).length,
    metrics,
    creators: liveCreators,
  }
}

const OFFICIAL_CARD_TTL_MS = 20 * 60 * 1000
const officialCardCache = new Map()
const CONTENT_COUNT_TTL_MS = 6 * 60 * 60 * 1000
const contentCountCache = new Map()

function officialCacheKey(dateStart, dateEnd) {
  return `${dateStart}|${dateEnd}`
}

function cachedOfficialCards(dateStart, dateEnd) {
  const cached = officialCardCache.get(officialCacheKey(dateStart, dateEnd))
  if (!cached || Date.now() - cached.at >= OFFICIAL_CARD_TTL_MS) return null
  if (!(cached.value?.gmv && cached.value?.videos && cached.value?.items)) return null
  return cached.value
}

export async function refreshAffiliateCenterLive(params = {}) {
  if (!hasTiktokShopCreds()) throw new Error('App TikTok Shop belum dikonfigurasi.')
  const dateEnd = params.dateEnd || addIsoDays(wibTodayIso(), -1)
  const dateStart = params.dateStart || addIsoDays(dateEnd, -29)
  const skipCompassFile = Boolean(params.skipCompassFile)
  if (params.force) officialCardCache.delete(officialCacheKey(dateStart, dateEnd))
  const warmCards = !params.force && skipCompassFile && !params.withContent
    ? cachedOfficialCards(dateStart, dateEnd)
    : null
  if (warmCards) {
    return {
      success: true,
      dateStart,
      dateEnd,
      officialCards: warmCards,
      metrics: {},
      creators: [],
      gmv: warmCards.gmv,
      items: warmCards.items,
      refund: 0,
      commission: 0,
      videos: warmCards.videos,
      lives: warmCards.lives,
      samples: 0,
      creatorCount: 0,
      source: 'affiliate_center',
    }
  }
  const supabase = getSupabaseAdmin()
  let connection = await loadTiktokConnection(supabase)
  if (!connection?.access_token) throw new Error('TikTok Shop belum di-authorize.')
  connection = await ensureTiktokToken(supabase, connection)
  const shopCipher = String(connection.client_id || '').trim()
  const allowCreate = params.allowCreate !== false
  const officialCards = await fetchOfficialPerformanceCards(
    connection.access_token,
    shopCipher,
    dateStart,
    dateEnd,
    {
      withContent: Boolean(params.withContent),
      skipTrend: true,
      lite: true,
      countVideos: false,
      skipProducts: params.withProducts ? false : !params.force,
    },
  ).catch((error) => {
    console.warn(`TikTok official cards overlay: ${error.message}`)
    return null
  })
  const covered = skipCompassFile
    ? null
    : await loadCoveredCompass(
      connection.access_token,
      shopCipher,
      dateStart,
      dateEnd,
      { allowCreate, download: params.download === true },
    ).catch((error) => {
      console.warn(`TikTok Compass cover: ${error.message}`)
      return null
    })
  const coveredReady = Boolean(covered?.complete)
  let metrics = covered?.baseReady ? covered?.metrics || null : null
  const creators = coveredReady ? (covered?.creators || []).filter(keepCompassCreator) : []
  if (!metrics && creators.length) metrics = totalsFromCompassCreators(creators)
  const shouldPersist = creators.length > 0
    || Number(metrics?.gmv) > 0
    || Number(metrics?.refund_gmv) > 0
    || Number(metrics?.videos) > 0
    || Number(metrics?.posting_creators) > 0
    || Number(metrics?.samples) > 0
  if (shouldPersist) {
    const persistTask = persistAffiliateCenterSnapshot({
      dateStart,
      dateEnd,
      metrics: metrics || {},
      creators,
      officialCards,
      extraNote: {
        live_source: [
          metrics?.gmv ? 'compass_base' : null,
          creators.length ? 'compass_creator' : null,
          officialCards?.gmv ? 'shop_performance' : null,
        ].filter(Boolean).join('+') || 'shop_performance',
        compass_files: covered?.files || [],
        compass_complete: Boolean(covered?.complete),
      },
    })
    if (skipCompassFile && !params.withContent) {
      persistTask.catch((error) => {
        console.warn(`TikTok persist snapshot: ${error.message}`)
      })
    } else {
      await persistTask
    }
  }
  return {
    success: true,
    dateStart,
    dateEnd,
    officialCards,
    metrics: metrics || {},
    creators,
    gmv: Number(metrics?.gmv) || officialCards?.gmv || 0,
    items: Number(metrics?.items) || officialCards?.items || 0,
    refund: Number(metrics?.refund_gmv) || 0,
    commission: Number(metrics?.commission) || 0,
    videos: Number(metrics?.videos) || officialCards?.videos || 0,
    lives: Number(metrics?.lives) || officialCards?.lives || 0,
    samples: Number(metrics?.samples) || 0,
    creatorCount: creators.length,
    source: 'affiliate_center',
  }
}

async function replaceAffiliatePaidRange(supabase, payloads, platform = TIKTOK_AFFILIATE_PLATFORM) {
  if (!payloads.length) return { inserted: 0, updated: 0 }
  const dates = [...new Set(payloads.map((row) => row.tanggal))]
  const snapshots = payloads.filter((row) => row.nama_partner === AFFILIATE_CENTER_PARTNER)
  for (const tanggal of dates) {
    while (true) {
      let query = supabase
        .from('affiliate_paid')
        .select('id')
        .eq('platform', platform)
        .eq('tanggal', tanggal)
        .limit(500)
      if (platform === TIKTOK_AFFILIATE_PLATFORM) {
        query = query.neq('nama_partner', AFFILIATE_CENTER_PARTNER)
      }
      const { data, error } = await query
      if (error) throw new Error(`Gagal membaca affiliate_paid: ${error.message}`)
      if (!data?.length) break
      const { error: delError } = await supabase
        .from('affiliate_paid')
        .delete()
        .in('id', data.map((row) => row.id))
      if (delError) throw new Error(`Gagal membersihkan affiliate_paid: ${delError.message}`)
      if (data.length < 500) break
    }
  }
  if (snapshots.length) {
    await replaceMatchingSnapshots(supabase, snapshots, platform)
  }
  const safe = payloads.map((row) => ({
    ...row,
    conv_rate: capRate(row.conv_rate),
    roi: capRate(row.roi),
    take_rate_gmv: capRate(row.take_rate_gmv),
    engagement_rate: capRate(row.engagement_rate, 100),
  }))
  for (let i = 0; i < safe.length; i += 80) {
    const chunk = safe.slice(i, i + 80)
    const { error } = await supabase.from('affiliate_paid').insert(chunk)
    if (error) throw new Error(`Gagal insert affiliate_paid: ${error.message}`)
  }
  return { inserted: payloads.length, updated: 0 }
}

export async function syncAffiliate(params = {}) {
  if (!hasTiktokShopCreds()) {
    throw new Error('App TikTok Shop belum dikonfigurasi.')
  }
  clearTiktokReportCaches()
  const supabase = getSupabaseAdmin()
  let connection = await loadTiktokConnection(supabase)
  if (!connection?.access_token) {
    throw new Error('TikTok Shop belum di-authorize. Buka /tiktok-shop-auth.')
  }
  connection = await ensureTiktokToken(supabase, connection)
  const shopCipher = String(connection.client_id || '').trim()
  if (!shopCipher) throw new Error('shop_cipher TikTok tidak ditemukan. Authorize ulang.')

  const dateEnd = params.dateEnd || wibTodayIso()
  const dateStart = params.dateStart || addIsoDays(dateEnd, -13)
  const lite = params.lite === true
  const started = Date.now()
  const byDay = {}
  const byCreatorDay = {}
  const byContentDay = {}
  const byType = {}
  const videos = new Set()
  const lives = new Set()
  const collab = { open: 0, target: 0, partner: 0 }
  let orderCount = 0
  let skuCount = 0
  let refundGmv = 0
  let refundItems = 0
  for (const chunk of affiliateDateChunks(dateStart, dateEnd)) {
    const orders = await collectAffiliateOrdersWindow(
      connection.access_token,
      shopCipher,
      chunk.start,
      chunk.end,
    )
    orderCount += orders.length
    const details = await loadAffiliateOrderDetails(
      connection.access_token,
      shopCipher,
      orders,
    )
    for (const order of orders) {
      const tanggal = wibDateFromUnix(order.create_time)
      if (!tanggal || tanggal < dateStart || tanggal > dateEnd) continue
      if (!byDay[tanggal]) {
        byDay[tanggal] = {
          gmv: 0, commission: 0, orders: new Set(), items: 0,
          open: 0, target: 0, partner: 0,
        }
      }
      const day = byDay[tanggal]
      const detail = details.get(String(order.id || ''))
      const allocated = allocateAffiliateGmv(order, detail)
      const orderIds = new Set()
      for (const { sku, share } of allocated) {
        skuCount += 1
        const ineligible = String(sku.settlement_status || '').toUpperCase() === 'INELIGIBLE'
        const gmv = share
        const commission = ineligible ? 0 : affiliateSkuCommission(sku)
        const qty = Number(sku.quantity) || 1
        const creator = String(sku.creator_username || '').trim() || 'Partner TAP'
        const contentType = String(sku.content_type || '').toUpperCase()
        const contentId = String(sku.content_id || '').trim()
        const refunded = skuIsRefunded(sku, detail)
        if (contentType === 'VIDEO' && contentId) videos.add(contentId)
        if (contentType === 'LIVE' && contentId) lives.add(contentId)
        if (sku.open_collaboration_id) {
          collab.open += gmv
          day.open += gmv
        } else if (sku.target_collaboration_id) {
          collab.target += gmv
          day.target += gmv
        } else {
          collab.partner += gmv
          day.partner += gmv
        }
        if (contentType) byType[contentType] = (byType[contentType] || 0) + gmv
        if (contentId) {
          const contentKey = `${tanggal}::${contentId}`
          if (!byContentDay[contentKey]) {
            byContentDay[contentKey] = {
              tanggal,
              contentId,
              contentType: contentType || 'VIDEO',
              creator,
              product: String(sku.sku_name || sku.product_id || '').trim(),
              productId: String(sku.product_id || ''),
              gmv: 0,
              commission: 0,
              items: 0,
              orders: new Set(),
            }
          }
          byContentDay[contentKey].gmv += gmv
          byContentDay[contentKey].commission += commission
          byContentDay[contentKey].items += qty
          byContentDay[contentKey].orders.add(String(order.id || ''))
        }
        if (refunded) {
          refundGmv += gmv
          refundItems += qty
        }
        day.gmv += gmv
        day.commission += commission
        day.items += qty
        orderIds.add(String(order.id || ''))
        const key = `${tanggal}::${creator}`
        if (!byCreatorDay[key]) {
          byCreatorDay[key] = {
            tanggal,
            creator,
            gmv: 0,
            commission: 0,
            orders: new Set(),
            items: 0,
            refundGmv: 0,
            refundItems: 0,
            videos: new Set(),
            lives: new Set(),
          }
        }
        byCreatorDay[key].gmv += gmv
        byCreatorDay[key].commission += commission
        byCreatorDay[key].items += qty
        byCreatorDay[key].orders.add(String(order.id || ''))
        if (refunded) {
          byCreatorDay[key].refundGmv += gmv
          byCreatorDay[key].refundItems += qty
        }
        if (contentType === 'VIDEO' && contentId) byCreatorDay[key].videos.add(contentId)
        if (contentType === 'LIVE' && contentId) byCreatorDay[key].lives.add(contentId)
      }
      for (const id of orderIds) day.orders.add(id)
    }
  }

  const affiliateDates = Object.keys(byDay).sort()
  const existingDays = await loadByDates(
    supabase,
    'penjualan_harian',
    'id,tanggal,source,omzet_affiliate,biaya_affiliate,pesanan_affiliate,roi_affiliate',
    { channel: TIKTOK_CHANNEL, source: TIKTOK_SOURCE, dates: affiliateDates },
  )
  const affiliateUpdates = []
  const affiliateInserts = []
  for (const tanggal of affiliateDates) {
    const metrics = byDay[tanggal]
    const pesanan = metrics.orders.size
    const roi = metrics.commission > 0 ? Number((metrics.gmv / metrics.commission).toFixed(2)) : 0
    const prevDay = existingDays.find((row) => row.tanggal === tanggal)
    const keptAffiliate = {
      omzet_affiliate: Math.round(pickPositive(metrics.gmv, prevDay?.omzet_affiliate)),
      biaya_affiliate: Math.round(pickPositive(metrics.commission, prevDay?.biaya_affiliate)),
      pesanan_affiliate: Math.round(pickPositive(pesanan, prevDay?.pesanan_affiliate)),
      roi_affiliate: roi > 0 ? roi : (Number(prevDay?.roi_affiliate) || 0),
    }
    if (prevDay?.id) {
      affiliateUpdates.push({ id: prevDay.id, fields: keptAffiliate })
    } else {
      affiliateInserts.push({
        tanggal,
        channel: TIKTOK_CHANNEL,
        shop_id: connection.shop_id,
        shop_name: connection.shop_name,
        brand: BRAND,
        source: TIKTOK_SOURCE,
        omzet: 0,
        pesanan_masuk: 0,
        ...keptAffiliate,
      })
    }
  }
  await updateByIds(supabase, 'penjualan_harian', affiliateUpdates, 'Gagal update omzet affiliate')
  await insertChunks(supabase, 'penjualan_harian', affiliateInserts, 'Gagal insert omzet affiliate')
  const daysUpdated = affiliateUpdates.length + affiliateInserts.length

  const creatorPayloads = Object.values(byCreatorDay).map((row) => {
    const pesanan = row.orders.size
    const roi = row.commission > 0 ? Number((row.gmv / row.commission).toFixed(2)) : 0
    return {
      tanggal: row.tanggal,
      nama_partner: row.creator,
      platform: TIKTOK_AFFILIATE_PLATFORM,
      gmv: Math.round(row.gmv),
      cost: Math.round(row.commission),
      komisi_shopee: Math.round(row.commission),
      items_sold: row.items,
      conv_rate: pesanan,
      roi,
      jumlah_konten: row.videos.size,
      jumlah_live: row.lives.size,
      fee_partnership: Math.round(row.refundGmv),
      sample_shopee: row.refundItems,
    }
  })
  const shopGmv = Object.values(byDay).reduce((sum, row) => sum + row.gmv, 0)
  const shopCommission = Object.values(byDay).reduce((sum, row) => sum + row.commission, 0)
  const shopItems = Object.values(byDay).reduce((sum, row) => sum + row.items, 0)
  const shopOrders = Object.values(byDay).reduce((sum, row) => sum + row.orders.size, 0)
  const shopCreators = new Set(Object.values(byCreatorDay).map((row) => row.creator)).size
  const shopAov = shopOrders > 0 ? Math.round(shopGmv / shopOrders) : 0
  const shopRoi = shopCommission > 0 ? Number((shopGmv / shopCommission).toFixed(2)) : 0
  const dayKeys = Object.keys(byDay).sort()
  const avgSellingDaily = dayKeys.length
    ? dayKeys.reduce((sum, tanggal) => {
        const n = new Set(
          Object.values(byCreatorDay)
            .filter((row) => row.tanggal === tanggal && row.gmv > 0)
            .map((row) => row.creator),
        ).size
        return sum + n
      }, 0) / dayKeys.length
    : 0
  const avgPostingDaily = dayKeys.length
    ? dayKeys.reduce((sum, tanggal) => {
        const n = new Set(
          Object.values(byContentDay)
            .filter((row) => row.tanggal === tanggal)
            .map((row) => row.creator),
        ).size
        return sum + n
      }, 0) / dayKeys.length
    : 0

  const creatorStats = {}
  for (const row of Object.values(byCreatorDay)) {
    if (!creatorStats[row.creator]) {
      creatorStats[row.creator] = emptyCreatorStat(row.creator)
      creatorStats[row.creator]._videos = new Set()
      creatorStats[row.creator]._lives = new Set()
    }
    row.videos.forEach((id) => creatorStats[row.creator]._videos.add(id))
    row.lives.forEach((id) => creatorStats[row.creator]._lives.add(id))
  }
  for (const row of Object.values(creatorStats)) {
    row.videos = row._videos.size
    row.lives = row._lives.size
    delete row._videos
    delete row._lives
  }

  let compassMetrics = null
  let compassCreators = []
  const compassWindow = lite ? null : compassWindowForRange(dateStart, dateEnd)
  if (compassWindow) {
    try {
      const baseReport = await loadCompassReport(
        connection.access_token,
        shopCipher,
        'BASE',
        compassWindow.window_type,
        dateEnd,
        dateStart,
      )
      const range = compassFilenameRange(baseReport?.task?.file_name)
      if (baseReport?.metrics?.gmv && (!range || (range.start === dateStart && range.end === dateEnd))) {
        compassMetrics = baseReport.metrics
      }
    } catch (error) {
      console.warn(`TikTok Compass BASE: ${error.message}`)
    }
    try {
      const creatorReport = await loadCompassReport(
        connection.access_token,
        shopCipher,
        'CREATOR',
        compassWindow.window_type,
        dateEnd,
        dateStart,
      )
      const range = compassFilenameRange(creatorReport?.task?.file_name)
      if (!range || (range.start === dateStart && range.end === dateEnd)) {
        compassCreators = creatorReport?.creators || []
      }
    } catch (error) {
      console.warn(`TikTok Compass CREATOR: ${error.message}`)
    }
  }
  for (const row of compassCreators) {
    if (!keepCompassCreator(row)) continue
    creatorStats[row.nama] = {
      ...emptyCreatorStat(row.nama),
      ...creatorStats[row.nama],
      ...statFromCompassRow(row),
    }
  }
  if (!compassMetrics && compassCreators.length) {
    compassMetrics = totalsFromCompassCreators(compassCreators.filter(keepCompassCreator))
  }
  for (const payload of creatorPayloads) {
    if (payload.tanggal !== dateEnd) continue
    const stats = creatorStats[payload.nama_partner]
    if (!stats) continue
    payload.keterangan_biaya = JSON.stringify({
      nickname: stats.nickname || '',
      videos: Number(stats.videos) || 0,
      lives: Number(stats.lives) || 0,
      samples: Number(stats.samples) || 0,
      ctor: Number(stats.ctor) || 0,
      views: Number(stats.views) || 0,
      gmv: Number(stats.gmv) || 0,
      refund: Number(stats.refund) || 0,
      commission: Number(stats.commission) || 0,
      orders: Number(stats.orders) || 0,
      items: Number(stats.items) || 0,
      refundItems: Number(stats.refundItems) || 0,
    })
  }
  let officialCards = null
  if (!lite) {
    try {
      officialCards = await fetchOfficialPerformanceCards(
        connection.access_token,
        shopCipher,
        dateStart,
        dateEnd,
        { withContent: true },
      )
    } catch (error) {
      console.warn(`TikTok official performance cards: ${error.message}`)
    }
  }
  const postedVideos = officialCards?.videos
    || compassMetrics?.videos
    || Object.values(creatorStats).reduce((sum, row) => sum + (Number(row.videos) || 0), 0)
    || videos.size
  const postedLives = officialCards?.lives
    || compassMetrics?.lives
    || Object.values(creatorStats).reduce((sum, row) => sum + (Number(row.lives) || 0), 0)
    || lives.size
  const shopCtor = Number(compassMetrics?.ctor) || 0
  const sellingNames = new Set(Object.values(byCreatorDay).map((row) => row.creator))
  const { data: existingSnaps } = await supabase
    .from('affiliate_paid')
    .select('keterangan_biaya, gmv, cost, items_sold, jumlah_konten, jumlah_live, reach, sample_tiktok, fee_partnership, sample_shopee, take_rate_gmv')
    .eq('platform', TIKTOK_AFFILIATE_PLATFORM)
    .eq('nama_partner', AFFILIATE_CENTER_PARTNER)
    .eq('tanggal', dateEnd)
    .limit(20)
  const prevSnap = (existingSnaps || []).find((row) => {
    const meta = parseSnapshotMeta(row)
    return meta.dateStart === dateStart && meta.dateEnd === dateEnd
  })
  const prevMeta = parseSnapshotMeta(prevSnap)
  const prevStats = prevMeta.creator_stats || {}
  const liveCompassCreators = compassCreators.filter(keepCompassCreator)
  const slimCreatorStats = {}
  if (liveCompassCreators.length) {
    for (const row of liveCompassCreators) slimCreatorStats[row.nama] = creatorStats[row.nama] || statFromCompassRow(row)
  } else if (Object.keys(prevStats).length) {
    Object.assign(slimCreatorStats, prevStats)
  } else {
    for (const name of sellingNames) {
      if (creatorStats[name]) slimCreatorStats[name] = creatorStats[name]
    }
  }
  const snapshotGmv = pickPositive(officialCards?.gmv, compassMetrics?.gmv, prevSnap?.gmv, shopGmv)
  const snapshotPosting = Math.round(Number(compassMetrics?.avg_posting) || officialCards?.avgPosting || avgPostingDaily)
  const snapshotSelling = Math.round(Number(compassMetrics?.avg_selling) || prevMeta.avg_selling_daily || avgSellingDaily)

  creatorPayloads.push({
    tanggal: dateEnd,
    nama_partner: AFFILIATE_CENTER_PARTNER,
    platform: TIKTOK_AFFILIATE_PLATFORM,
    gmv: Math.round(snapshotGmv),
    cost: Math.round(pickPositive(compassMetrics?.commission, prevSnap?.cost, shopCommission)),
    komisi_shopee: Math.round(pickPositive(compassMetrics?.commission, prevSnap?.cost, shopCommission)),
    komisi_tiktok: Math.round(pickPositive(compassMetrics?.commission, prevSnap?.cost, shopCommission)),
    items_sold: Math.round(pickPositive(compassMetrics?.items, officialCards?.items, prevSnap?.items_sold, shopItems)),
    conv_rate: 0,
    roi: shopRoi,
    jumlah_konten: Math.round(pickPositive(officialCards?.videos, compassMetrics?.videos, prevSnap?.jumlah_konten, postedVideos)),
    jumlah_live: Math.round(pickPositive(officialCards?.lives, compassMetrics?.lives, prevSnap?.jumlah_live, postedLives)),
    reach: Math.round(pickPositive(compassMetrics?.creators, officialCards?.posters, prevSnap?.reach, shopCreators)),
    sample_tiktok: Math.round(pickPositive(compassMetrics?.samples, prevSnap?.sample_tiktok)),
    take_rate_gmv: Number(pickPositive(compassMetrics?.ctor, prevSnap?.take_rate_gmv, shopCtor)),
    engagement_rate: Number(compassMetrics?.ctr || 0),
    fee_partnership: Math.round(pickPositive(compassMetrics?.refund_gmv, prevSnap?.fee_partnership, refundGmv)),
    sample_shopee: Math.round(pickPositive(compassMetrics?.refund_items, prevSnap?.sample_shopee, refundItems)),
    keterangan_biaya: JSON.stringify({
      source: officialCards?.gmv || compassMetrics ? 'affiliate_center' : 'affiliate_orders',
      dateStart,
      dateEnd,
      gmv_formula: 'creator_video_attributed+creator_live_attributed+affiliate_product_card',
      ctor: compassMetrics?.ctor || shopCtor,
      creator_stats: slimCreatorStats,
      sample_content: compassMetrics?.sample_content || 0,
      aov: compassMetrics?.aov || shopAov,
      orders: shopOrders,
      avg_posting_daily: snapshotPosting,
      avg_selling_daily: snapshotSelling,
      content: {
        VIDEO: Math.round(byType.VIDEO || 0),
        LIVE: Math.round(byType.LIVE || 0),
        LINKSHARE: Math.round(byType.LINKSHARE || 0),
        SHOP: Math.round(byType.SHOP || 0),
      },
      trend: dayKeys.map((tanggal) => ({
        tanggal,
        gmv: Math.round(byDay[tanggal].gmv),
        open: Math.round(byDay[tanggal].open || 0),
        target: Math.round(byDay[tanggal].target || 0),
        partner: Math.round(byDay[tanggal].partner || 0),
      })),
      collab: {
        open: Math.round(collab.open),
        target: Math.round(collab.target),
        partner: Math.round(collab.partner),
      },
    }),
  })

  const contentPayloads = Object.values(byContentDay).map((row) => {
    const pesanan = row.orders.size
    const roi = row.commission > 0 ? Number((row.gmv / row.commission).toFixed(2)) : 0
    return {
      tanggal: row.tanggal,
      nama_partner: row.contentId,
      platform: TIKTOK_CONTENT_PLATFORM,
      gmv: Math.round(row.gmv),
      cost: Math.round(row.commission),
      komisi_tiktok: Math.round(row.commission),
      items_sold: row.items,
      conv_rate: pesanan,
      roi,
      jumlah_konten: row.contentType === 'LIVE' ? 0 : 1,
      jumlah_live: row.contentType === 'LIVE' ? 1 : 0,
      keterangan_biaya: JSON.stringify({
        type: row.contentType,
        creator: row.creator,
        product: row.product,
        product_id: row.productId,
      }),
    }
  })

  let paid = { inserted: 0, updated: 0 }
  if (lite) {
    console.log(`TikTok Affiliate lite skip kreator/konten persist · ${creatorPayloads.length} kreator-hari`)
  } else {
    paid = await replaceAffiliatePaidRange(supabase, creatorPayloads)
    await replaceAffiliatePaidRange(supabase, contentPayloads, TIKTOK_CONTENT_PLATFORM)
  }
  const creatorsUpserted = paid.inserted + paid.updated

  console.log(
    `TikTok Affiliate ${dateStart}..${dateEnd} · ${orderCount} pesanan · ${skuCount} SKU · GMV ${Math.round(shopGmv)} · ${daysUpdated} hari · ${creatorsUpserted} kreator-hari (${paid.inserted} baru/${paid.updated} update) · ${Math.round((Date.now() - started) / 1000)}s`
  )

  return {
    success: true,
    dateStart,
    dateEnd,
    orders: shopOrders,
    sku: skuCount,
    items: shopItems,
    gmv: Math.round(shopGmv),
    commission: Math.round(shopCommission),
    videos: postedVideos || videos.size,
    lives: postedLives || lives.size,
    refund_gmv: Math.round(refundGmv),
    refund_items: refundItems,
    avg_posting_daily: Math.round(avgPostingDaily),
    avg_selling_daily: Math.round(avgSellingDaily),
    days: daysUpdated,
    creators: shopCreators,
    source: compassMetrics ? 'affiliate_center' : 'affiliate_orders',
    shop_id: connection.shop_id,
    contents: contentPayloads.length,
  }
}

export async function enrichAffiliateCreatorStats(params = {}) {
  if (!hasTiktokShopCreds()) throw new Error('App TikTok Shop belum dikonfigurasi.')
  const supabase = getSupabaseAdmin()
  let connection = await loadTiktokConnection(supabase)
  if (!connection?.access_token) throw new Error('TikTok Shop belum di-authorize.')
  connection = await ensureTiktokToken(supabase, connection)
  const shopCipher = String(connection.client_id || '').trim()
  const dateEnd = params.dateEnd || addIsoDays(wibTodayIso(), -1)
  const dateStart = params.dateStart || addIsoDays(dateEnd, -29)
  const creatorStats = await collectCreatorContentStats(
    connection.access_token,
    shopCipher,
    dateStart,
    dateEnd,
  )
  const postedVideos = Object.values(creatorStats).reduce((sum, row) => sum + (Number(row.videos) || 0), 0)
  const postedLives = Object.values(creatorStats).reduce((sum, row) => sum + (Number(row.lives) || 0), 0)
  const videoClicks = Object.values(creatorStats).reduce((sum, row) => sum + (Number(row.clicks) || 0), 0)
  const videoOrders = Object.values(creatorStats).reduce((sum, row) => sum + (Number(row.orders) || 0), 0)
  const shopCtor = videoClicks > 0 ? Number(((videoOrders / videoClicks) * 100).toFixed(2)) : 0
  const samples = Object.values(creatorStats).reduce((sum, row) => sum + (Number(row.samples) || 0), 0)

  const { data: rows, error } = await supabase
    .from('affiliate_paid')
    .select('id,keterangan_biaya,jumlah_konten,jumlah_live,take_rate_gmv,sample_tiktok')
    .eq('platform', TIKTOK_AFFILIATE_PLATFORM)
    .eq('nama_partner', AFFILIATE_CENTER_PARTNER)
    .eq('tanggal', dateEnd)
  if (error) throw new Error(error.message)
  const snapshot = (rows || []).find((row) => {
    try {
      const meta = JSON.parse(row.keterangan_biaya || '{}')
      return meta.dateStart === dateStart && meta.dateEnd === dateEnd
    } catch {
      return false
    }
  }) || rows?.[0]
  if (snapshot?.id) {
    let meta = {}
    try { meta = JSON.parse(snapshot.keterangan_biaya || '{}') } catch { meta = {} }
    if (Object.keys(creatorStats).length) meta.creator_stats = creatorStats
    meta.ctor = pickPositive(shopCtor, meta.ctor)
    meta.dateStart = dateStart
    meta.dateEnd = dateEnd
    const { error: upError } = await supabase
      .from('affiliate_paid')
      .update({
        jumlah_konten: Math.round(pickPositive(postedVideos, snapshot.jumlah_konten)),
        jumlah_live: Math.round(pickPositive(postedLives, snapshot.jumlah_live)),
        take_rate_gmv: pickPositive(shopCtor, snapshot.take_rate_gmv),
        sample_tiktok: Math.round(pickPositive(samples, snapshot.sample_tiktok)),
        keterangan_biaya: JSON.stringify(meta),
      })
      .eq('id', snapshot.id)
    if (upError) throw new Error(upError.message)
  }
  return {
    success: true,
    dateStart,
    dateEnd,
    creators: Object.keys(creatorStats).length,
    videos: postedVideos,
    lives: postedLives,
    ctor: shopCtor,
    samples,
    snapshot: Boolean(snapshot?.id),
  }
}

export async function syncCompassSnapshot(params = {}) {
  if (!hasTiktokShopCreds()) throw new Error('App TikTok Shop belum dikonfigurasi.')
  const supabase = getSupabaseAdmin()
  let connection = await loadTiktokConnection(supabase)
  if (!connection?.access_token) throw new Error('TikTok Shop belum di-authorize.')
  connection = await ensureTiktokToken(supabase, connection)
  const shopCipher = String(connection.client_id || '').trim()
  const dateEnd = params.dateEnd || addIsoDays(wibTodayIso(), -1)
  const dateStart = params.dateStart || addIsoDays(dateEnd, -29)
  const compassWindow = compassWindowForRange(dateStart, dateEnd)
  if (!compassWindow) {
    throw new Error('Compass hanya tersedia untuk 1, 7, atau 30 hari.')
  }
  let compassMetrics = null
  let compassCreators = []
  try {
    const baseReport = await loadCompassReport(
      connection.access_token,
      shopCipher,
      'BASE',
      compassWindow.window_type,
      dateEnd,
      dateStart,
    )
    if (baseReport?.metrics?.gmv) compassMetrics = baseReport.metrics
  } catch (error) {
    console.warn(`TikTok Compass BASE: ${error.message}`)
  }
  try {
    const creatorReport = await loadCompassReport(
      connection.access_token,
      shopCipher,
      'CREATOR',
      compassWindow.window_type,
      dateEnd,
      dateStart,
    )
    compassCreators = creatorReport?.creators || []
  } catch (error) {
    console.warn(`TikTok Compass CREATOR: ${error.message}`)
  }
  if (!compassMetrics && compassCreators.length) {
    compassMetrics = {
      gmv: compassCreators.reduce((sum, row) => sum + (Number(row.gmv) || 0), 0),
      items: compassCreators.reduce((sum, row) => sum + (Number(row.items) || 0), 0),
      refund_gmv: compassCreators.reduce((sum, row) => sum + (Number(row.refund) || 0), 0),
      refund_items: compassCreators.reduce((sum, row) => sum + (Number(row.refundItems) || 0), 0),
      commission: compassCreators.reduce((sum, row) => sum + (Number(row.commission) || 0), 0),
      videos: compassCreators.reduce((sum, row) => sum + (Number(row.videos) || 0), 0),
      lives: compassCreators.reduce((sum, row) => sum + (Number(row.lives) || 0), 0),
      samples: compassCreators.reduce((sum, row) => sum + (Number(row.samples) || 0), 0),
    }
  }
  if (!compassMetrics) {
    throw new Error('Ekspor Affiliate Center belum tersedia untuk rentang ini.')
  }
  const creatorStats = {}
  for (const row of compassCreators.filter(keepCompassCreator)) {
    creatorStats[row.nama] = statFromCompassRow(row)
  }
  const snapshot = {
    tanggal: dateEnd,
    nama_partner: AFFILIATE_CENTER_PARTNER,
    platform: TIKTOK_AFFILIATE_PLATFORM,
    gmv: Math.round(compassMetrics.gmv || 0),
    cost: Math.round(compassMetrics.commission || 0),
    komisi_shopee: Math.round(compassMetrics.commission || 0),
    komisi_tiktok: Math.round(compassMetrics.commission || 0),
    items_sold: Math.round(compassMetrics.items || 0),
    conv_rate: 0,
    roi: 0,
    jumlah_konten: Math.round(compassMetrics.videos || 0),
    jumlah_live: Math.round(compassMetrics.lives || 0),
    reach: Math.round(compassMetrics.creators || Object.keys(creatorStats).length),
    sample_tiktok: Math.round(compassMetrics.samples || 0),
    take_rate_gmv: Number(compassMetrics.ctor) || 0,
    engagement_rate: Number(compassMetrics.ctr) || 0,
    fee_partnership: Math.round(compassMetrics.refund_gmv || 0),
    sample_shopee: Math.round(compassMetrics.refund_items || 0),
    keterangan_biaya: JSON.stringify({
      source: 'affiliate_center',
      dateStart,
      dateEnd,
      gmv_formula: 'harga+ongkir-promo_penjual-subsidi_platform',
      ctor: compassMetrics.ctor || 0,
      creator_stats: creatorStats,
      sample_content: compassMetrics.sample_content || 0,
      aov: compassMetrics.aov || 0,
      avg_posting_daily: Math.round(compassMetrics.avg_posting || 0),
      avg_selling_daily: Math.round(compassMetrics.avg_selling || 0),
      live_synced_at: new Date().toISOString(),
    }),
  }
  await replaceMatchingSnapshots(supabase, [snapshot], TIKTOK_AFFILIATE_PLATFORM)
  const safe = [{
    ...snapshot,
    conv_rate: capRate(snapshot.conv_rate),
    roi: capRate(snapshot.roi),
    take_rate_gmv: capRate(snapshot.take_rate_gmv),
    engagement_rate: capRate(snapshot.engagement_rate, 100),
  }]
  const { error } = await supabase.from('affiliate_paid').insert(safe)
  if (error) throw new Error(error.message)
  return {
    success: true,
    source: 'affiliate_center',
    dateStart,
    dateEnd,
    gmv: snapshot.gmv,
    items: snapshot.items_sold,
    videos: snapshot.jumlah_konten,
    lives: snapshot.jumlah_live,
    samples: snapshot.sample_tiktok,
    refund: snapshot.fee_partnership,
    commission: snapshot.cost,
    creators: Object.keys(creatorStats).length,
  }
}

function sampleMoney(value) {
  const n = Number(value?.amount ?? value)
  return Number.isFinite(n) ? n : 0
}

function shopMoney(value) {
  const n = Number(value?.amount ?? value)
  return Number.isFinite(n) ? n : 0
}

function shopBreakdownCreatorGmv(breakdowns) {
  const list = breakdowns?.content_breakdown || breakdowns?.contentBreakdown || []
  let gmv = 0
  const split = { VIDEO: 0, LIVE: 0, SHOP: 0 }
  for (const row of list) {
    if (String(row.channel || '').toUpperCase() !== 'CREATOR') continue
    const amount = shopMoney(row.gmv) + shopMoney(row.attributed_gmv)
    const type = String(row.content_type || '').toUpperCase()
    if (type === 'LIVE') split.LIVE += amount
    else if (type === 'VIDEO') split.VIDEO += amount
    else split.SHOP += amount
    gmv += amount
  }
  split.SHOP += shopMoney(breakdowns?.affiliate_product_card_attributed_gmv)
  gmv += shopMoney(breakdowns?.affiliate_product_card_attributed_gmv)
  return { gmv, split }
}

function affiliateGmvFromShopInterval(interval) {
  const sales = interval?.sales || {}
  const breakdowns = interval?.breakdowns || {}
  const named = shopMoney(sales.creator_video_attributed_gmv)
    + shopMoney(sales.creator_live_attributed_gmv)
    + shopMoney(breakdowns.affiliate_product_card_attributed_gmv)
  if (named > 0) return Math.round(named)
  const fromBreakdown = shopBreakdownCreatorGmv(breakdowns)
  if (fromBreakdown.gmv > 0) return Math.round(fromBreakdown.gmv)
  return Math.round(
    shopMoney(sales.creator_video_gmv)
    + shopMoney(sales.creator_live_gmv)
    + shopMoney(sales.video_attributed_gmv)
    + shopMoney(sales.live_attributed_gmv)
    + shopMoney(breakdowns.affiliate_product_card_attributed_gmv)
  )
}

function contentSplitFromShopInterval(interval) {
  const sales = interval?.sales || {}
  const breakdowns = interval?.breakdowns || {}
  const named = {
    VIDEO: Math.round(shopMoney(sales.creator_video_attributed_gmv)),
    LIVE: Math.round(shopMoney(sales.creator_live_attributed_gmv)),
    SHOP: Math.round(shopMoney(breakdowns.affiliate_product_card_attributed_gmv)),
  }
  if (named.VIDEO || named.LIVE || named.SHOP) return named
  const fromBreakdown = shopBreakdownCreatorGmv(breakdowns)
  if (fromBreakdown.gmv > 0) {
    return {
      VIDEO: Math.round(fromBreakdown.split.VIDEO),
      LIVE: Math.round(fromBreakdown.split.LIVE),
      SHOP: Math.round(fromBreakdown.split.SHOP),
    }
  }
  return named
}

const collabBreakdownCache = new Map()
const COLLAB_BREAKDOWN_TTL_MS = 30 * 60 * 1000

function emptyCollab() {
  return { open: 0, target: 0, partner: 0 }
}

function addCollabSku(bucket, byCreator, sku) {
  const gmv = affiliateMoney(sku.estimated_commission_base) || affiliateMoney(sku.price)
  if (!(gmv > 0)) return
  const type = sku.open_collaboration_id
    ? 'open'
    : (sku.target_collaboration_id ? 'target' : 'partner')
  bucket[type] += gmv
  const name = String(sku.creator_username || '').trim() || 'Partner TAP'
  if (!byCreator[name]) byCreator[name] = emptyCollab()
  byCreator[name][type] += gmv
}

async function collectCollabWindow(accessToken, shopCipher, dateStart, dateEnd) {
  const collab = emptyCollab()
  const byCreator = {}
  let pageToken = ''
  for (let page = 0; page < 80; page += 1) {
    const data = await tiktokSearchAffiliateOrders({
      accessToken,
      shopCipher,
      createTimeGe: jakartaUnix(dateStart, false),
      createTimeLt: jakartaUnix(dateEnd, true) + 1,
      pageToken,
      pageSize: 100,
    })
    for (const order of data.orders || []) {
      for (const sku of order.skus || []) addCollabSku(collab, byCreator, sku)
    }
    pageToken = data.next_page_token || ''
    if (!pageToken || !(data.orders || []).length) break
  }
  return { collab, byCreator }
}

function mergeCollabParts(parts) {
  const collab = emptyCollab()
  const byCreator = {}
  for (const part of parts) {
    collab.open += Number(part.collab?.open) || 0
    collab.target += Number(part.collab?.target) || 0
    collab.partner += Number(part.collab?.partner) || 0
    for (const [name, row] of Object.entries(part.byCreator || {})) {
      if (!byCreator[name]) byCreator[name] = emptyCollab()
      byCreator[name].open += Number(row.open) || 0
      byCreator[name].target += Number(row.target) || 0
      byCreator[name].partner += Number(row.partner) || 0
    }
  }
  return {
    collab: {
      open: Math.round(collab.open),
      target: Math.round(collab.target),
      partner: Math.round(collab.partner),
    },
    byCreator,
  }
}

async function persistCollabNote(dateStart, dateEnd, collab) {
  const supabase = getSupabaseAdmin()
  const { data, error } = await supabase
    .from('affiliate_paid')
    .select('id,keterangan_biaya')
    .eq('platform', TIKTOK_AFFILIATE_PLATFORM)
    .eq('nama_partner', AFFILIATE_CENTER_PARTNER)
    .eq('tanggal', dateEnd)
    .limit(20)
  if (error) throw new Error(error.message)
  const matched = (data || []).find((row) => {
    const meta = parseSnapshotMeta(row)
    return meta.dateStart === dateStart && meta.dateEnd === dateEnd
  })
  if (!matched?.id) return
  const meta = parseSnapshotMeta(matched)
  meta.collab = collab
  const { error: updateError } = await supabase
    .from('affiliate_paid')
    .update({ keterangan_biaya: JSON.stringify(meta) })
    .eq('id', matched.id)
  if (updateError) throw new Error(updateError.message)
}

async function collectCollabBreakdown(accessToken, shopCipher, dateStart, dateEnd) {
  const key = `${dateStart}|${dateEnd}`
  const cached = collabBreakdownCache.get(key)
  if (cached && Date.now() - cached.at < COLLAB_BREAKDOWN_TTL_MS) return cached.value
  const orders = await collectAffiliateOrders(accessToken, shopCipher, dateStart, dateEnd)
  const collab = emptyCollab()
  const byCreator = {}
  for (const order of orders) {
    for (const sku of order.skus || []) addCollabSku(collab, byCreator, sku)
  }
  const value = {
    collab: {
      open: Math.round(collab.open),
      target: Math.round(collab.target),
      partner: Math.round(collab.partner),
    },
    byCreator,
  }
  collabBreakdownCache.set(key, { at: Date.now(), value })
  persistCollabNote(dateStart, dateEnd, value.collab).catch((error) => {
    console.warn(`TikTok persist collab: ${error.message}`)
  })
  return value
}

export async function getAffiliateCollabBreakdown(params = {}) {
  const supabase = getSupabaseAdmin()
  const dateEnd = params.dateEnd || addIsoDays(wibTodayIso(), -1)
  const dateStart = params.dateStart || `${dateEnd.slice(0, 7)}-01`
  let connection = await loadTiktokConnection(supabase)
  if (!connection?.access_token) throw new Error('TikTok Shop belum di-authorize.')
  connection = await ensureTiktokToken(supabase, connection)
  const breakdown = await collectCollabBreakdown(
    connection.access_token,
    String(connection.client_id || '').trim(),
    dateStart,
    dateEnd,
  )
  return {
    success: true,
    dateStart,
    dateEnd,
    collabReady: true,
    collab: breakdown.collab,
    byCreator: breakdown.byCreator,
  }
}

const compassCreatorsCache = new Map()
const COMPASS_CREATORS_TTL_MS = 20 * 60 * 1000

function emptyCompassCreators(dateStart, dateEnd) {
  return {
    success: true,
    dateStart,
    dateEnd,
    compassWindow: isCompassishRange(dateStart, dateEnd),
    compassReady: false,
    byCreator: {},
    creators: [],
  }
}

function compassFileLag(requestedEnd, fileKey) {
  const end = String(fileKey || '').split('|')[1]
  if (!end) return 0
  return Math.abs(daysBetween(end, requestedEnd))
}

function cacheCompassCreators(keys, byCreator, rows, meta = {}) {
  const payload = {
    at: Date.now(),
    byCreator,
    creators: rows,
    metrics: meta.metrics || null,
    stale: Boolean(meta.stale),
    compassFile: meta.compassFile || '',
  }
  const syncValue = {
    source: 'compass',
    official: true,
    compassWindow: true,
    compassReady: true,
    syncReady: true,
    compassPending: Boolean(meta.stale),
    stale: Boolean(meta.stale),
    compassFile: meta.compassFile || '',
    metrics: meta.metrics || null,
    byCreator,
  }
  for (const key of keys) {
    compassCreatorsCache.set(key, payload)
    creatorListSyncCache.set(key, { at: Date.now(), value: syncValue })
  }
}

function finishCompassCreators(dateStart, dateEnd, rows, extraKeys = [], metrics = null) {
  const byCreator = {}
  for (const row of rows) byCreator[row.nama] = statFromCompassRow(row)
  const compassFile = extraKeys[0] || `${dateStart}|${dateEnd}`
  const stale = compassFileLag(dateEnd, compassFile) > 1
  cacheCompassCreators(
    [`${dateStart}|${dateEnd}`, ...extraKeys],
    byCreator,
    rows,
    { stale, compassFile, metrics },
  )
  console.log(
    `TikTok Compass creators ${dateStart}..${dateEnd} · file ${compassFile} · ${Object.keys(byCreator).length} kreator${stale ? ' · stale' : ''}`
  )
  if (Object.keys(byCreator).length) {
    const persistSlice = Object.fromEntries(
      Object.entries(byCreator)
        .sort((a, b) => (Number(b[1].gmv) || 0) - (Number(a[1].gmv) || 0)),
    )
    persistCreatorExtras(dateStart, dateEnd, persistSlice).catch((error) => {
      console.warn(`TikTok persist compass creators: ${error.message}`)
    })
  }
  return {
    success: true,
    dateStart,
    dateEnd,
    source: 'compass',
    official: true,
    compassWindow: true,
    compassReady: Object.keys(byCreator).length > 0,
    compassFile,
    stale,
    compassPending: stale,
    byCreator,
    creators: rows,
  }
}

async function findClosestSucceededCompass(accessToken, shopCipher, dateStart, dateEnd) {
  const listed = await tiktokListCompassTasks({ accessToken, shopCipher, docType: 'CREATOR' })
  const tasks = listed.tasks || listed.list || []
  const wantDays = daysBetween(dateStart, dateEnd) + 1
  let best = null
  let bestScore = Infinity
  for (const row of tasks) {
    if (String(row.status || '') !== 'SUCCEEDED') continue
    const range = compassFilenameRange(row.file_name)
    if (!range) continue
    const days = daysBetween(range.start, range.end) + 1
    const endDiff = Math.abs(daysBetween(range.end, dateEnd))
    const dayDiff = Math.abs(days - wantDays)
    if (endDiff > 3 || dayDiff > 1) continue
    const score = endDiff * 2 + dayDiff
    if (score < bestScore) {
      best = { task: row, range }
      bestScore = score
    }
  }
  return best
}

async function loadCompassCreatorsForAttempts(accessToken, shopCipher, attempts) {
  for (const attempt of attempts) {
    const report = await loadCompassReport(
      accessToken,
      shopCipher,
      'CREATOR',
      attempt.window.window_type,
      attempt.dateEnd,
      attempt.dateStart,
      { allowCreate: false },
    )
    const rows = (report?.creators || []).filter(keepCompassCreator)
    if (rows.length) {
      return { rows, attempt }
    }
  }
  return { rows: [], attempt: attempts[attempts.length - 1] || null }
}

async function getAffiliateCompassCreatorsUncached(params = {}) {
  const dateEnd = params.dateEnd || addIsoDays(wibTodayIso(), -1)
  const dateStart = params.dateStart || `${dateEnd.slice(0, 7)}-01`
  const allowCreate = params.allowCreate !== false
  const supabase = getSupabaseAdmin()
  let connection = await loadTiktokConnection(supabase)
  if (!connection?.access_token) throw new Error('TikTok Shop belum di-authorize.')
  connection = await ensureTiktokToken(supabase, connection)
  const shopCipher = String(connection.client_id || '').trim()
  const covered = await loadCoveredCompass(
    connection.access_token,
    shopCipher,
    dateStart,
    dateEnd,
    { allowCreate, download: params.download !== false, skipBase: false },
  )
  if (covered.baseReady || covered.creators.length) {
    persistAffiliateCenterSnapshot({
      dateStart,
      dateEnd,
      metrics: covered.metrics || {},
      creators: covered.creators,
    }).catch((error) => {
      console.warn(`TikTok persist compass cover: ${error.message}`)
    })
  }
  if (covered.creators.length) {
    const finished = finishCompassCreators(
      dateStart,
      dateEnd,
      covered.creators,
      covered.complete ? [`${dateStart}|${dateEnd}`] : covered.files,
      covered.metrics || null,
    )
    return { ...finished, metrics: covered.metrics || null }
  }
  if (covered.metrics?.gmv) {
    return {
      ...emptyCompassCreators(dateStart, dateEnd),
      metrics: covered.metrics,
      compassReady: false,
    }
  }
  return emptyCompassCreators(dateStart, dateEnd)
}

export async function getAffiliateCompassCreators(params = {}) {
  const dateEnd = params.dateEnd || addIsoDays(wibTodayIso(), -1)
  const dateStart = params.dateStart || `${dateEnd.slice(0, 7)}-01`
  const key = `${dateStart}|${dateEnd}`
  const cached = compassCreatorsCache.get(key)
  const allowCreate = params.allowCreate !== false
  if (cached && Date.now() - cached.at < COMPASS_CREATORS_TTL_MS && Object.keys(cached.byCreator || {}).length) {
    if (!(allowCreate && cached.stale)) {
      return {
        success: true,
        dateStart,
        dateEnd,
        source: 'compass',
        official: true,
        compassWindow: true,
        compassReady: true,
        compassFile: cached.compassFile || '',
        stale: Boolean(cached.stale),
        compassPending: Boolean(cached.stale),
        byCreator: cached.byCreator,
        creators: cached.creators,
        metrics: cached.metrics || null,
      }
    }
  }
  const inflightKey = `${key}|${allowCreate ? '1' : '0'}`
  if (compassCreatorsInflight.has(inflightKey)) return compassCreatorsInflight.get(inflightKey)
  const pending = getAffiliateCompassCreatorsUncached(params)
  compassCreatorsInflight.set(inflightKey, pending)
  try {
    return await pending
  } finally {
    compassCreatorsInflight.delete(inflightKey)
  }
}

function skuEstGmv(sku) {
  const qty = Number(sku.quantity) || 1
  return affiliateMoney(sku.estimated_commission_base) || affiliateMoney(sku.price) * qty
}

async function collectAllCreatorsFromOrders(accessToken, shopCipher, dateStart, dateEnd, officialGmv = 0) {
  if (!(officialGmv > 0)) {
    try {
      const shop = await tiktokGetShopPerformance({
        accessToken,
        shopCipher,
        startDate: dateStart,
        endDateExclusive: addIsoDays(dateEnd, 1),
        granularity: 'ALL',
      })
      officialGmv = affiliateGmvFromShopInterval(shop?.performance?.intervals?.[0])
    } catch (error) {
      console.warn(`TikTok creator sync official GMV: ${error.message}`)
    }
  }
  const orders = await collectAffiliateOrders(accessToken, shopCipher, dateStart, dateEnd)
  const map = {}
  const collab = emptyCollab()
  const collabByCreator = {}
  for (const order of orders) {
    const orderId = String(order.id || '')
    for (const sku of order.skus || []) {
      if (isAwaitingPayment(sku)) continue
      const name = String(sku.creator_username || '').trim() || 'Partner TAP'
      if (!map[name]) {
        map[name] = {
          nama: name,
          gmv: 0,
          cost: 0,
          items: 0,
          refund: 0,
          refundItems: 0,
          orders: new Set(),
        }
      }
      const qty = Number(sku.quantity) || 1
      const est = skuEstGmv(sku)
      map[name].gmv += est
      map[name].items += qty
      if (orderId) map[name].orders.add(orderId)
      if (!isIneligibleSku(sku)) map[name].cost += affiliateSkuCommission(sku)
      if (String(sku.fully_return || '').toUpperCase() === 'YES') {
        map[name].refund += est
        map[name].refundItems += qty
      } else {
        const partial = skuRefundDelta(sku)
        map[name].refund += partial.gmv
        map[name].refundItems += partial.items
      }
      addCollabSku(collab, collabByCreator, sku)
    }
  }
  const list = Object.values(map).map((row) => {
    const pesanan = row.orders.size
    return {
      nama: row.nama,
      username: row.nama,
      gmv: Math.round(row.gmv),
      cost: Math.round(row.cost),
      commission: Math.round(row.cost),
      items: row.items,
      refund: Math.round(row.refund),
      refundItems: row.refundItems,
      pesanan,
      orders: pesanan,
      aov: pesanan > 0 ? Math.round(row.gmv / pesanan) : 0,
      official: false,
    }
  }).filter((row) => row.gmv > 0).sort((a, b) => b.gmv - a.gmv)
  const sumGmv = list.reduce((sum, row) => sum + row.gmv, 0)
  if (officialGmv > 0 && sumGmv > 0) {
    const factor = officialGmv / sumGmv
    for (const row of list) {
      row.gmv = Math.round(row.gmv * factor)
      row.aov = row.pesanan > 0 ? Math.round(row.gmv / row.pesanan) : 0
    }
  }
  const byCreator = {}
  for (const row of list) byCreator[row.nama] = row
  return {
    byCreator,
    collab: {
      open: Math.round(collab.open),
      target: Math.round(collab.target),
      partner: Math.round(collab.partner),
    },
    collabByCreator,
  }
}

function lookupSyncedCreator(dateStart, dateEnd, username) {
  const key = `${dateStart}|${dateEnd}`
  const fromCompass = compassCreatorsCache.get(key)?.byCreator || {}
  const fromSync = creatorListSyncCache.get(key)?.value?.byCreator || {}
  return fromCompass[username]
    || fromCompass[String(username).toLowerCase()]
    || fromSync[username]
    || fromSync[String(username).toLowerCase()]
    || null
}

export async function getAffiliateCreatorListSync(params = {}) {
  const dateEnd = params.dateEnd || addIsoDays(wibTodayIso(), -1)
  const dateStart = params.dateStart || `${dateEnd.slice(0, 7)}-01`
  const key = `${dateStart}|${dateEnd}`
  const cached = creatorListSyncCache.get(key)
  const compassHit = compassCreatorsCache.get(key)
  if (compassHit?.byCreator && Object.keys(compassHit.byCreator).length && Date.now() - compassHit.at < COMPASS_CREATORS_TTL_MS) {
    const value = {
      source: 'compass',
      official: true,
      compassWindow: true,
      compassReady: true,
      syncReady: true,
      compassPending: false,
      byCreator: compassHit.byCreator,
    }
    creatorListSyncCache.set(key, { at: Date.now(), value })
    return { success: true, dateStart, dateEnd, ...value }
  }
  if (cached && Date.now() - cached.at < CREATOR_LIST_SYNC_TTL_MS) {
    return { success: true, dateStart, dateEnd, ...cached.value }
  }
  const existing = await getAffiliateCompassCreators({
    dateStart,
    dateEnd,
    allowCreate: false,
  }).catch((error) => {
    console.warn(`TikTok creator sync compass: ${error.message}`)
    return emptyCompassCreators(dateStart, dateEnd)
  })
  if (existing.compassReady && Object.keys(existing.byCreator || {}).length) {
    if (existing.stale) {
      getAffiliateCompassCreators({ dateStart, dateEnd, allowCreate: true }).catch((error) => {
        console.warn(`TikTok creator sync compass create: ${error.message}`)
      })
    }
    const value = {
      source: 'compass',
      official: true,
      compassWindow: true,
      compassReady: true,
      syncReady: true,
      compassPending: Boolean(existing.stale),
      stale: Boolean(existing.stale),
      compassFile: existing.compassFile || '',
      byCreator: existing.byCreator,
    }
    creatorListSyncCache.set(key, { at: Date.now(), value })
    return { success: true, dateStart, dateEnd, ...value }
  }
  getAffiliateCompassCreators({ dateStart, dateEnd, allowCreate: true }).catch((error) => {
    console.warn(`TikTok creator sync compass create: ${error.message}`)
  })
  const value = {
    source: 'compass',
    official: true,
    compassWindow: Boolean(compassCoverPlan(dateStart, dateEnd).length),
    compassReady: false,
    syncReady: false,
    compassPending: true,
    byCreator: existing.byCreator || {},
  }
  return { success: true, dateStart, dateEnd, ...value }
}

const creatorExtrasCache = new Map()
const CREATOR_EXTRAS_TTL_MS = 30 * 60 * 1000

async function persistCreatorExtras(dateStart, dateEnd, extras) {
  const supabase = getSupabaseAdmin()
  const { data, error } = await supabase
    .from('affiliate_paid')
    .select('id,keterangan_biaya')
    .eq('platform', TIKTOK_AFFILIATE_PLATFORM)
    .eq('nama_partner', AFFILIATE_CENTER_PARTNER)
    .eq('tanggal', dateEnd)
    .limit(20)
  if (error) throw new Error(error.message)
  const matched = (data || []).find((row) => {
    const meta = parseSnapshotMeta(row)
    return meta.dateStart === dateStart && meta.dateEnd === dateEnd
  })
  if (!matched?.id) return
  const meta = parseSnapshotMeta(matched)
  const stats = { ...(meta.creator_stats || {}) }
  for (const [name, row] of Object.entries(extras || {})) {
    const prev = stats[name] || {}
    stats[name] = {
      ...prev,
      nickname: row.nickname || prev.nickname || '',
      avatar: row.avatar || prev.avatar || '',
      followers: Math.max(Number(row.followers) || 0, Number(prev.followers) || 0),
      creatorId: row.creatorId || prev.creatorId || '',
      videos: prev.official ? Number(prev.videos) || 0 : Number(row.postedVideos || row.videos) || 0,
      lives: prev.official ? Number(prev.lives) || 0 : Number(row.lives) || 0,
      samples: prev.official ? Number(prev.samples) || 0 : Number(row.samples) || 0,
      ctor: pickPositive(row.ctor, prev.ctor),
      views: pickPositive(row.views, prev.views),
      clicks: pickPositive(row.clicks, prev.clicks),
    }
    if (row.official && Number(row.gmv) > 0) {
      stats[name].gmv = Number(row.gmv)
      stats[name].refund = Number(row.refund) || 0
      stats[name].commission = Number(row.commission) || 0
      stats[name].orders = Number(row.orders) || 0
      stats[name].items = Number(row.items) || 0
      stats[name].refundItems = Number(row.refundItems) || 0
      stats[name].aov = Number(row.aov) || 0
      stats[name].official = true
      stats[name].videos = Number(row.videos) || 0
      stats[name].lives = Number(row.lives) || 0
      stats[name].samples = Number(row.samples) || 0
    } else if (stats[name].official) {
      stats[name].videos = Number(stats[name].videos) || 0
      stats[name].lives = Number(stats[name].lives) || 0
    }
    if (row.rating) stats[name].rating = row.rating
  }
  meta.creator_stats = stats
  meta.creators_ready = true
  if (Object.values(extras || {}).some((row) => Number(row.gmv) > 0)) {
    meta.compass_ready = true
  }
  const { error: updateError } = await supabase
    .from('affiliate_paid')
    .update({ keterangan_biaya: JSON.stringify(meta) })
    .eq('id', matched.id)
  if (updateError) throw new Error(updateError.message)
}

export async function getAffiliateCreatorExtras(params = {}) {
  const dateEnd = params.dateEnd || addIsoDays(wibTodayIso(), -1)
  const dateStart = params.dateStart || `${dateEnd.slice(0, 7)}-01`
  const key = `${dateStart}|${dateEnd}`
  const cached = creatorExtrasCache.get(key)
  if (cached && Date.now() - cached.at < CREATOR_EXTRAS_TTL_MS) {
    return {
      success: true,
      dateStart,
      dateEnd,
      creatorsReady: true,
      byCreator: cached.value,
    }
  }
  const supabase = getSupabaseAdmin()
  let connection = await loadTiktokConnection(supabase)
  if (!connection?.access_token) throw new Error('TikTok Shop belum di-authorize.')
  connection = await ensureTiktokToken(supabase, connection)
  const byCreator = await collectCreatorContentStats(
    connection.access_token,
    String(connection.client_id || '').trim(),
    dateStart,
    dateEnd,
    { skipSamples: true, skipLives: true, singleWindow: true, maxPages: 12 },
  )
  creatorExtrasCache.set(key, { at: Date.now(), value: byCreator })
  persistCreatorExtras(dateStart, dateEnd, byCreator).catch((error) => {
    console.warn(`TikTok persist creator extras: ${error.message}`)
  })
  return {
    success: true,
    dateStart,
    dateEnd,
    creatorsReady: true,
    byCreator,
  }
}

export async function getAffiliateCreatorDetail(params = {}) {
  const username = String(params.username || '').trim()
  if (!username) throw new Error('Username kreator wajib diisi.')
  const dateEnd = params.dateEnd || addIsoDays(wibTodayIso(), -1)
  const dateStart = params.dateStart || `${dateEnd.slice(0, 7)}-01`
  const supabase = getSupabaseAdmin()
  const linked = username !== 'Partner TAP'
  const { data: snapRows, error: snapError } = await supabase
    .from('affiliate_paid')
    .select('keterangan_biaya,tanggal')
    .eq('platform', TIKTOK_AFFILIATE_PLATFORM)
    .eq('nama_partner', AFFILIATE_CENTER_PARTNER)
    .eq('tanggal', dateEnd)
    .limit(20)
  if (snapError) throw new Error(snapError.message)
  const snapshot = (snapRows || []).find((row) => {
    const meta = parseSnapshotMeta(row)
    return meta.dateStart === dateStart && meta.dateEnd === dateEnd
  })
  const note = parseSnapshotMeta(snapshot)
  const saved = note.creator_stats?.[username]
    || note.creator_stats?.[username.toLowerCase()]
    || {}
  if (saved.official) {
    const pesanan = Number(saved.orders || saved.pesanan) || 0
    const gmv = Number(saved.gmv) || 0
    const row = {
      nama: username,
      nickname: saved.nickname || '',
      avatar: saved.avatar || '',
      followers: Number(saved.followers) || 0,
      creatorId: saved.creatorId || '',
      rating: saved.rating || '',
      linked,
      official: true,
      gmv,
      cost: Number(saved.commission || saved.cost) || 0,
      pesanan,
      items: Number(saved.items) || 0,
      refund: Number(saved.refund) || 0,
      refundItems: Number(saved.refundItems) || 0,
      videos: Number(saved.videos) || 0,
      lives: Number(saved.lives) || 0,
      samples: Number(saved.samples) || 0,
      ctor: Number(saved.ctor) || null,
      views: Number(saved.views) || null,
      impressions: Number(saved.impressions) || 0,
      aov: Number(saved.aov) || (pesanan > 0 ? Math.round(gmv / pesanan) : 0),
      collab: note.collab_by_creator?.[username] || { open: 0, target: 0, partner: 0 },
    }
    return {
      success: true,
      dateStart,
      dateEnd,
      connected: linked && Boolean(row.nickname || row.avatar || row.creatorId),
      creator: row,
      byCreator: { [username]: row },
      profilesReady: Boolean(row.avatar || row.nickname),
      creatorsReady: true,
    }
  }
  const [{ data: paidRows, error: paidError }, compass] = await Promise.all([
    supabase
      .from('affiliate_paid')
      .select('tanggal,nama_partner,gmv,cost,komisi_tiktok,komisi_shopee,items_sold,conv_rate,fee_partnership,sample_shopee,jumlah_konten,jumlah_live,sample_tiktok,take_rate_gmv')
      .eq('platform', TIKTOK_AFFILIATE_PLATFORM)
      .eq('nama_partner', username)
      .gte('tanggal', dateStart)
      .lte('tanggal', dateEnd),
    getAffiliateCompassCreators({ dateStart, dateEnd, allowCreate: false, download: false }).catch(() => null),
  ])
  if (paidError) throw new Error(paidError.message)
  const synced = lookupSyncedCreator(dateStart, dateEnd, username)
  const official = compass?.byCreator?.[username]
    || compass?.byCreator?.[username.toLowerCase()]
    || (synced?.official ? synced : null)
    || (saved.official ? saved : null)
  const row = {
    nama: username,
    nickname: saved.nickname || '',
    avatar: saved.avatar || '',
    followers: Number(saved.followers) || 0,
    creatorId: saved.creatorId || '',
    rating: saved.rating || '',
    linked,
    official: Boolean(official),
    gmv: 0,
    cost: 0,
    pesanan: 0,
    items: 0,
    refund: 0,
    refundItems: 0,
    videos: 0,
    lives: 0,
    samples: 0,
    ctor: Number(saved.ctor) || null,
    views: Number(saved.views) || null,
    aov: 0,
    collab: note.collab_by_creator?.[username] || { open: 0, target: 0, partner: 0 },
  }
  for (const part of paidRows || []) {
    row.gmv += Number(part.gmv) || 0
    row.cost += Number(part.cost || part.komisi_tiktok || part.komisi_shopee) || 0
    row.pesanan += Number(part.conv_rate) || 0
    row.items += Number(part.items_sold) || 0
    row.refund += Number(part.fee_partnership) || 0
    row.refundItems += Number(part.sample_shopee) || 0
    row.lives = Math.max(row.lives, Number(part.jumlah_live) || 0)
    row.samples = Math.max(row.samples, Number(part.sample_tiktok) || 0)
  }
  if (official) {
    row.official = true
    row.gmv = Number(official.gmv) || row.gmv
    row.cost = Number(official.commission || official.cost) || row.cost
    row.pesanan = Number(official.orders || official.pesanan) || row.pesanan
    row.items = Number(official.items) || row.items
    row.refund = Number(official.refund) || 0
    row.refundItems = Number(official.refundItems) || 0
    row.videos = Number(official.videos) || 0
    row.lives = Number(official.lives) || 0
    row.samples = Number(official.samples) || 0
    row.aov = Number(official.aov) || 0
  } else if (synced) {
    row.gmv = Number(synced.gmv) || row.gmv
    row.cost = Number(synced.commission || synced.cost) || row.cost
    row.pesanan = Number(synced.orders || synced.pesanan) || row.pesanan
    row.items = Number(synced.items) || row.items
    row.refund = Number(synced.refund) || 0
    row.refundItems = Number(synced.refundItems) || 0
    row.aov = Number(synced.aov) || (row.pesanan > 0 ? Math.round(row.gmv / row.pesanan) : 0)
  }
  const extrasKey = `${dateStart}|${dateEnd}`
  const extras = creatorExtrasCache.get(extrasKey)?.value || {}
  const extra = extras[username] || extras[username.toLowerCase()] || {}
  row.nickname = extra.nickname || row.nickname
  row.avatar = extra.avatar || row.avatar
  row.followers = Math.max(Number(extra.followers) || 0, row.followers)
  row.creatorId = extra.creatorId || row.creatorId
  row.rating = extra.rating || row.rating
  if (!row.official && Number(extra.postedVideos || extra.videos) > 0) {
    row.videos = Number(extra.postedVideos || extra.videos)
  }
  if (Number(extra.ctor) > 0) row.ctor = Number(extra.ctor)
  if (Number(extra.views) > 0) row.views = Number(extra.views)
  const collabCached = collabBreakdownCache.get(extrasKey)?.value?.byCreator || {}
  row.collab = collabCached[username] || collabCached[username.toLowerCase()] || row.collab

  if (linked) {
    let connection = await loadTiktokConnection(supabase)
    if (connection?.access_token) {
      connection = await ensureTiktokToken(supabase, connection)
      const shopCipher = String(connection.client_id || '').trim()
      const [profileMap, videoStat, liveCount] = await Promise.all([
        collectCreatorProfiles(connection.access_token, shopCipher).catch(() => ({})),
        collectOneCreatorVideos(connection.access_token, shopCipher, dateStart, dateEnd, username),
        Number(row.lives) > 0 || row.official
          ? Promise.resolve(row.lives)
          : collectOneCreatorLives(connection.access_token, shopCipher, dateStart, dateEnd, username),
      ])
      const profile = profileMap[username] || profileMap[username.toLowerCase()] || {}
      row.nickname = profile.nickname || row.nickname
      row.avatar = profile.avatar || row.avatar
      row.followers = Math.max(Number(profile.followers) || 0, row.followers)
      row.creatorId = profile.creatorId || videoStat?.creatorId || row.creatorId
      if (videoStat) {
        row.nickname = videoStat.nickname || row.nickname
        row.creatorId = videoStat.creatorId || row.creatorId
        if (!row.official) row.videos = Number(videoStat.postedVideos || videoStat.videos) || 0
        row.views = Number(videoStat.views) > 0 ? Number(videoStat.views) : row.views
        row.ctor = Number(videoStat.ctor) > 0 ? Number(videoStat.ctor) : row.ctor
      }
      if (liveCount != null && !row.official) row.lives = Number(liveCount) || 0
      if (row.creatorId) {
        try {
          const market = await tiktokGetMarketplaceCreator({
            accessToken: connection.access_token,
            shopCipher,
            creatorUserId: row.creatorId,
          })
          const creator = market.creator || market
          row.nickname = creator.nickname || row.nickname
          row.avatar = creator.avatar?.url || row.avatar
          row.followers = Math.max(Number(creator.follower_count) || 0, row.followers)
          row.rating = creator.rating || row.rating
        } catch (error) {
          console.warn(`TikTok marketplace creator ${username}: ${error.message}`)
        }
      }
      persistCreatorExtras(dateStart, dateEnd, { [username]: row }).catch((error) => {
        console.warn(`TikTok persist creator detail: ${error.message}`)
      })
    }
  }
  if (!row.aov && row.pesanan > 0) row.aov = Math.round(row.gmv / row.pesanan)

  return {
    success: true,
    dateStart,
    dateEnd,
    connected: linked && Boolean(row.nickname || row.avatar || row.creatorId),
    creator: row,
    byCreator: { [username]: row },
    profilesReady: Boolean(row.avatar || row.nickname),
    creatorsReady: true,
  }
}

function pickPositive(...values) {
  for (const value of values) {
    const n = Number(value)
    if (Number.isFinite(n) && n > 0) return n
  }
  return 0
}

async function collectAffiliateProductTotals(accessToken, shopCipher, dateStart, dateEnd) {
  const exclusive = addIsoDays(dateEnd, 1)
  let gmv = 0
  let items = 0
  let orders = 0
  let clicks = 0
  let videos = 0
  let pageToken = ''
  for (let page = 0; page < 30; page += 1) {
    const data = await tiktokGetShopProductsPerformance({
      accessToken,
      shopCipher,
      startDate: dateStart,
      endDateExclusive: exclusive,
      pageToken,
      pageSize: 100,
    })
    for (const product of data.products || []) {
      const row = product.affiliate_total_performance || {}
      gmv += Number(row.attributed_gmv?.amount ?? row.attributed_gmv) || 0
      items += Number(row.attributed_sold_items) || 0
      orders += Number(row.attributed_orders) || 0
      clicks += Number(row.product_clicks) || 0
      const videoPerf = product.affiliate_video_performance || {}
      if (page === 0 && product === (data.products || [])[0]) {
        console.log(`TikTok product video fields ${Object.keys(videoPerf).join(',')}`)
      }
      videos += Number(videoPerf.new_video_count ?? videoPerf.video_count ?? videoPerf.videos) || 0
    }
    pageToken = data.next_page_token || ''
    if (!pageToken || !(data.products || []).length) break
  }
  return {
    gmv: Math.round(gmv),
    items,
    orders,
    clicks,
    videos,
    ctor: clicks > 0 ? Number(((orders / clicks) * 100).toFixed(2)) : 0,
  }
}

function eachIsoDay(start, end) {
  const days = []
  let cur = start
  while (cur <= end) {
    days.push(cur)
    cur = addIsoDays(cur, 1)
  }
  return days
}

function dailyUniqueAverage(byDay, dateStart, dateEnd) {
  const days = eachIsoDay(dateStart, dateEnd)
  if (!days.length) return 0
  const total = days.reduce((sum, day) => sum + (byDay[day]?.size || 0), 0)
  return Math.round(total / days.length)
}

function creatorContentRow(map, username) {
  const name = String(username || '').trim()
  if (!name) return null
  if (!map[name]) map[name] = { videos: 0, lives: 0 }
  return map[name]
}

function videoPostedOn(video) {
  const raw = video?.video_post_time || video?.post_time || video?.create_time
  if (raw == null || raw === '') return ''
  if (typeof raw === 'number' || /^\d{10,13}$/.test(String(raw))) {
    return wibDateFromUnix(raw) || ''
  }
  const text = String(raw).trim()
  // Compass/Analytics returns a shop-local clock ("2026-10-31 20:00:00") with no timezone.
  // Date.parse would treat that as server local time and shift the WIB date.
  const naive = text.match(/^(\d{4}-\d{2}-\d{2})(?:[ T]\d{2}:\d{2}(?::\d{2})?)?$/)
  if (naive) return naive[1]
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text
  const parsed = Date.parse(text)
  if (Number.isFinite(parsed)) {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date(parsed))
  }
  const iso = text.slice(0, 10)
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso : ''
}

function videoKey(video) {
  return String(video?.id || video?.video_id || video?.item_id || '').trim()
}

function videoGmvAmount(video) {
  const raw = video?.gmv?.amount ?? video?.gmv ?? video?.attributed_gmv?.amount ?? video?.attributed_gmv
  return Number(raw) || 0
}

async function countPostedVideosInRange(accessToken, shopCipher, dateStart, dateEnd) {
  const exclusive = addIsoDays(dateEnd, 1)
  const ids = new Set()
  const withGmv = new Set()
  let pageToken = ''
  let scanned = 0
  let noDate = 0
  for (let page = 0; page < 800; page += 1) {
    const data = await tiktokGetShopVideosPerformance({
      accessToken,
      shopCipher,
      startDate: dateStart,
      endDateExclusive: exclusive,
      pageToken,
      pageSize: 100,
      sortField: 'post_time',
    })
    const list = data.videos || []
    scanned += list.length
    if (page === 0 && list[0]) {
      const sample = list[0]
      console.log(
        `TikTok video sample keys ${Object.keys(sample).join(',')} · post ${sample.video_post_time || sample.post_time || ''} · id ${videoKey(sample)}`
      )
    }
    let postedInPage = 0
    for (const video of list) {
      const postedOn = videoPostedOn(video)
      if (!postedOn) {
        noDate += 1
        continue
      }
      if (postedOn > dateEnd || postedOn < dateStart) continue
      postedInPage += 1
      const id = videoKey(video) || `row:${page}:${postedInPage}:${postedOn}`
      ids.add(id)
      if (videoGmvAmount(video) > 0) withGmv.add(id)
    }
    pageToken = data.next_page_token || ''
    if (!pageToken || !list.length) break
  }
  console.log(
    `TikTok posted videos ${dateStart}..${dateEnd} · ${ids.size} unik · gmv>0 ${withGmv.size} · noDate ${noDate} · scanned ${scanned}`
  )
  return ids.size
}

async function collectPostedContentStats(accessToken, shopCipher, dateStart, dateEnd) {
  const exclusive = addIsoDays(dateEnd, 1)
  const posters = new Set()
  const postersByDay = {}
  const creatorContent = {}
  function addPoster(day, name) {
    const tanggal = String(day || '').slice(0, 10)
    const username = String(name || '').trim()
    if (!username || tanggal < dateStart || tanggal > dateEnd) return
    posters.add(username)
    if (!postersByDay[tanggal]) postersByDay[tanggal] = new Set()
    postersByDay[tanggal].add(username)
  }
  const collectVideos = (async () => {
    const ids = new Set()
    let pageToken = ''
    for (let page = 0; page < 800; page += 1) {
      const data = await tiktokGetShopVideosPerformance({
        accessToken,
        shopCipher,
        startDate: dateStart,
        endDateExclusive: exclusive,
        pageToken,
        pageSize: 100,
        sortField: 'post_time',
      })
      const list = data.videos || []
      let postedInPage = 0
      for (const video of list) {
        const postedOn = videoPostedOn(video)
        if (!postedOn || postedOn > dateEnd || postedOn < dateStart) continue
        postedInPage += 1
        const id = videoKey(video) || `row:${page}:${postedInPage}:${postedOn}`
        const first = !ids.has(id)
        ids.add(id)
        if (!first) continue
        const username = video.creator?.user_name || video.username
        addPoster(postedOn, username)
        const row = creatorContentRow(creatorContent, username)
        if (row) row.videos += 1
      }
      pageToken = data.next_page_token || ''
      if (!pageToken || !list.length) break
    }
    return ids.size
  })()
  const collectLives = (async () => {
    let lives = 0
    let pageToken = ''
    for (let page = 0; page < 150; page += 1) {
      const data = await tiktokGetShopLivesPerformance({
        accessToken,
        shopCipher,
        startDate: dateStart,
        endDateExclusive: exclusive,
        pageToken,
        pageSize: 100,
      })
      if (page === 0) lives = Number(data.total_count) || 0
      const list = data.live_stream_sessions || data.lives || []
      for (const live of list) {
        const username = live.username || live.creator?.user_name
        const liveDay = wibDateFromUnix(live.start_time)
          || String(live.start_date || live.start_time || '').slice(0, 10)
        addPoster(liveDay, username)
        if (liveDay >= dateStart && liveDay <= dateEnd) {
          const row = creatorContentRow(creatorContent, username)
          if (row) row.lives += 1
        }
      }
      pageToken = data.next_page_token || ''
      if (!pageToken || !list.length) break
    }
    return lives
  })()
  const [videos, lives] = await Promise.all([collectVideos, collectLives])
  return {
    videos,
    lives,
    posters: posters.size,
    avgPosting: dailyUniqueAverage(postersByDay, dateStart, dateEnd),
    creatorContent,
  }
}

async function fetchOfficialPerformanceCards(accessToken, shopCipher, dateStart, dateEnd, options = {}) {
  const key = officialCacheKey(dateStart, dateEnd)
  const cached = officialCardCache.get(key)
  if (cached && Date.now() - cached.at < OFFICIAL_CARD_TTL_MS) {
    const postedReady = cached.value.videosSource === 'posted' && Number(cached.value.videos) > 0
    if (postedReady && (!options.withContent || cached.value.contentComplete)) return cached.value
    if (postedReady && options.withContent) {
      const content = await collectPostedContentStats(accessToken, shopCipher, dateStart, dateEnd)
      const cards = {
        ...cached.value,
        videos: content.videos || cached.value.videos,
        videosSource: 'posted',
        posters: pickPositive(content.posters, cached.value.posters),
        avgPosting: pickPositive(content.avgPosting, cached.value.avgPosting),
        lives: pickPositive(cached.value.lives, content.lives),
        creatorContent: content.creatorContent || cached.value.creatorContent || {},
        contentComplete: true,
      }
      officialCardCache.set(key, { at: Date.now(), value: cards })
      return cards
    }
  }
  const exclusive = addIsoDays(dateEnd, 1)
  const lite = options.lite !== false
  const [shop, shopDaily, livesPage, productTotals, postedVideos, creatorExtras] = await Promise.all([
    tiktokGetShopPerformance({
      accessToken,
      shopCipher,
      startDate: dateStart,
      endDateExclusive: exclusive,
      granularity: 'ALL',
    }),
    options.skipTrend
      ? Promise.resolve(null)
      : tiktokGetShopPerformance({
        accessToken,
        shopCipher,
        startDate: dateStart,
        endDateExclusive: exclusive,
        granularity: '1D',
      }).catch(() => null),
    tiktokGetShopLivesPerformance({
      accessToken,
      shopCipher,
      startDate: dateStart,
      endDateExclusive: exclusive,
      pageSize: 1,
    }),
    options.skipProducts
      ? Promise.resolve(null)
      : collectAffiliateProductTotals(accessToken, shopCipher, dateStart, dateEnd).catch((error) => {
        console.warn(`TikTok affiliate product totals: ${error.message}`)
        return null
      }),
    options.countVideos && !options.withContent
      ? countPostedVideosInRange(accessToken, shopCipher, dateStart, dateEnd).catch((error) => {
        console.warn(`TikTok posted videos: ${error.message}`)
        return 0
      })
      : Promise.resolve(0),
    lite
      ? Promise.resolve({})
      : collectAffiliateVideoWindow(
        accessToken,
        shopCipher,
        dateStart,
        dateEnd,
        dateStart,
        dateEnd,
        12,
      )
        .then((part) => finalizeCreatorStats(mergeVideoParts([part]), {}, {}))
        .catch((error) => {
          console.warn(`TikTok creator extras: ${error.message}`)
          return {}
        }),
  ])
  const interval = shop?.performance?.intervals?.[0]
  const cards = {
    gmv: affiliateGmvFromShopInterval(interval) || productTotals?.gmv || 0,
    items: Number(productTotals?.items) || 0,
    orders: Number(productTotals?.orders) || 0,
    ctor: Number(productTotals?.ctor) || 0,
    lives: Number(livesPage?.total_count) || 0,
    videos: Number(postedVideos) || 0,
    videosSource: Number(postedVideos) > 0 ? 'posted' : '',
    posters: cached?.value?.posters || 0,
    avgPosting: cached?.value?.avgPosting || 0,
    creatorContent: cached?.value?.creatorContent || {},
    creatorExtras: Object.keys(creatorExtras || {}).length
      ? creatorExtras
      : (cached?.value?.creatorExtras || {}),
    latest: shop?.latest_available_date || '',
    content: contentSplitFromShopInterval(interval),
    trend: (shopDaily?.performance?.intervals || []).map((row) => {
      const split = contentSplitFromShopInterval(row)
      return {
        tanggal: String(row.start_date || '').slice(0, 10),
        gmv: affiliateGmvFromShopInterval(row),
        video_gmv: split.VIDEO,
        live_gmv: split.LIVE,
        shop_gmv: split.SHOP,
      }
    }).filter((row) => row.tanggal),
  }
  if (options.withContent && !cards.contentComplete) {
    const content = await collectPostedContentStats(accessToken, shopCipher, dateStart, dateEnd)
    if (content.videos) {
      cards.videos = content.videos
      cards.videosSource = 'posted'
    }
    cards.posters = pickPositive(content.posters, cards.posters)
    cards.avgPosting = pickPositive(content.avgPosting, cards.avgPosting)
    cards.creatorContent = content.creatorContent || cards.creatorContent || {}
    cards.contentComplete = true
    if (!cards.lives) cards.lives = content.lives
  }
  console.log(
    `TikTok official cards ${dateStart}..${dateEnd} · GMV ${cards.gmv} · items ${cards.items} · videos ${cards.videos} unique (product ${productTotals?.videos || 0}) · lives ${cards.lives}`
  )
  officialCardCache.set(key, { at: Date.now(), value: cards })
  return cards
}

function mergeCreatorStats(row, stats = {}) {
  const official = Boolean(stats.official)
  const fromCompass = official || Number(stats.gmv) > 0
  const gmv = fromCompass ? Number(stats.gmv) : row.gmv
  const pesanan = fromCompass && Number(stats.orders) ? Number(stats.orders) : row.pesanan
  return {
    ...row,
    nickname: stats.nickname || row.nickname || '',
    avatar: stats.avatar || row.avatar || '',
    followers: Number(stats.followers) || row.followers || 0,
    creatorId: stats.creatorId || row.creatorId || '',
    rating: stats.rating || row.rating || '',
    linked: Boolean(row.nama && row.nama !== 'Partner TAP'),
    official,
    gmv,
    cost: fromCompass && Number(stats.commission) ? Number(stats.commission) : row.cost,
    pesanan,
    items: fromCompass && Number(stats.items) ? Number(stats.items) : row.items,
    refund: official ? Number(stats.refund) || 0 : row.refund,
    refundItems: official ? Number(stats.refundItems) || 0 : row.refundItems,
    videos: official ? Number(stats.videos) || 0 : Number(stats.postedVideos) || 0,
    lives: official ? Number(stats.lives) || 0 : Math.max(Number(stats.lives) || 0, Number(row.lives) || 0),
    samples: official ? Number(stats.samples) || 0 : Math.max(Number(stats.samples) || 0, Number(row.samples) || 0),
    ctor: Number(stats.ctor) > 0 ? Number(stats.ctor) : (row.ctor ?? null),
    views: Number(stats.views) > 0 ? Number(stats.views) : (row.views || null),
    aov: Number(stats.aov) || (pesanan > 0 ? Math.round(gmv / pesanan) : 0),
  }
}

export async function refreshOfficialSnapshot(params = {}) {
  if (!hasTiktokShopCreds()) throw new Error('App TikTok Shop belum dikonfigurasi.')
  const supabase = getSupabaseAdmin()
  let connection = await loadTiktokConnection(supabase)
  if (!connection?.access_token) throw new Error('TikTok Shop belum di-authorize.')
  connection = await ensureTiktokToken(supabase, connection)
  const shopCipher = String(connection.client_id || '').trim()
  const dateEnd = params.dateEnd || addIsoDays(wibTodayIso(), -1)
  const dateStart = params.dateStart || `${dateEnd.slice(0, 7)}-01`
  const official = await fetchOfficialPerformanceCards(
    connection.access_token,
    shopCipher,
    dateStart,
    dateEnd,
    { withContent: true },
  )
  const overview = await getAffiliateOverview({ dateStart, dateEnd })
  const snapshot = {
    tanggal: dateEnd,
    nama_partner: AFFILIATE_CENTER_PARTNER,
    platform: TIKTOK_AFFILIATE_PLATFORM,
    gmv: Math.round(official.gmv || overview.cards?.gmv || 0),
    cost: Math.round(overview.cards?.commission || 0),
    komisi_shopee: Math.round(overview.cards?.commission || 0),
    komisi_tiktok: Math.round(overview.cards?.commission || 0),
    items_sold: Math.round(overview.cards?.items || 0),
    conv_rate: 0,
    roi: 0,
    jumlah_konten: Math.round(official.videos || 0),
    jumlah_live: Math.round(official.lives || 0),
    reach: Math.round(overview.cards?.avgSelling || 0),
    sample_tiktok: Math.round(overview.cards?.samples || 0),
    take_rate_gmv: Number(overview.cards?.ctor) || 0,
    fee_partnership: Math.round(overview.cards?.refund || 0),
    keterangan_biaya: JSON.stringify({
      source: 'affiliate_center',
      dateStart,
      dateEnd,
      gmv_formula: 'creator_video_attributed+creator_live_attributed+affiliate_product_card',
      creator_stats: {},
      avg_posting_daily: official.avgPosting || official.posters || 0,
      avg_selling_daily: overview.cards?.avgSelling || 0,
      latest_available_date: official.latest || '',
    }),
  }
  await replaceMatchingSnapshots(supabase, [snapshot], TIKTOK_AFFILIATE_PLATFORM)
  const { error } = await supabase.from('affiliate_paid').insert([{
    ...snapshot,
    conv_rate: capRate(snapshot.conv_rate),
    roi: capRate(snapshot.roi),
    take_rate_gmv: capRate(snapshot.take_rate_gmv),
  }])
  if (error) throw new Error(error.message)
  return {
    success: true,
    dateStart,
    dateEnd,
    gmv: snapshot.gmv,
    videos: snapshot.jumlah_konten,
    lives: snapshot.jumlah_live,
    posters: official.posters,
    sellers: snapshot.reach,
  }
}

async function loadAllCreatorPaidRows(queryFn) {
  const pageSize = 1000
  const batchSize = 6
  const all = []
  let from = 0
  for (let guard = 0; guard < 30; guard += 1) {
    const parts = await Promise.all(
      Array.from({ length: batchSize }, (_, i) => (
        queryFn().range(from + i * pageSize, from + i * pageSize + pageSize - 1)
      )),
    )
    let short = false
    for (const part of parts) {
      if (part.error) throw new Error(part.error.message)
      const rows = part.data || []
      all.push(...rows)
      if (rows.length < pageSize) short = true
    }
    if (short) return all
    from += batchSize * pageSize
  }
  return all
}

function compassFileExists(moduleType, dateStart, dateEnd) {
  try {
    return fs.existsSync(compassDiskFile(moduleType, dateStart, dateEnd))
  } catch {
    return false
  }
}

// Bump when the way export rows are merged changes, so stored snapshots are
// rebuilt from the files on their next read.
const COMPASS_MERGE_VERSION = 2

async function refreshSnapshotFromDisk(dateStart, dateEnd, snapshot, note) {
  const segs = compassCoverPlan(dateStart, dateEnd)
  if (!segs.length) return null
  const creatorEnds = segs
    .filter((seg) => compassFileExists('CREATOR', seg.dateStart, seg.dateEnd))
    .map((seg) => seg.dateEnd)
  const baseComplete = segs.every((seg) => compassFileExists('BASE', seg.dateStart, seg.dateEnd))
  const through = String(note?.compass_creator_through || '')
  // A day's file can arrive after a later day's file. Counting covered segments
  // catches that case, which the "newest end date" check alone would miss.
  const creatorNewer = creatorEnds.length > 0 && (
    creatorEnds.some((end) => end > through)
    || creatorEnds.length > Number(note?.compass_creator_segments || 0)
    || Number(note?.compass_merge_version || 0) < COMPASS_MERGE_VERSION
  )
  const exactCore = `${dateStart}|${dateEnd}`
  const exactFile = compassFileExists('BASE', dateStart, dateEnd)
  const needBase = !exactFile && baseComplete && note?.videos_source !== 'compass' && note?.core_metrics_exact !== exactCore
  if (exactFile) {
    const metrics = parseCompassBaseWorkbook(readDiskCompass('BASE', dateStart, dateEnd))
    const aligned = Number(metrics?.gmv) > 0
      && note?.core_metrics_exact === exactCore
      && Math.round(Number(snapshot?.gmv) || 0) === Math.round(Number(metrics.gmv) || 0)
      && Math.round(Number(snapshot?.items_sold) || 0) === Math.round(Number(metrics.items) || 0)
      && Math.round(Number(snapshot?.fee_partnership) || 0) === Math.round(Number(metrics.refund_gmv) || 0)
      && Math.round(Number(snapshot?.cost) || 0) === Math.round(Number(metrics.commission) || 0)
      && Math.round(Number(snapshot?.jumlah_konten) || 0) === Math.round(Number(metrics.videos) || 0)
      && Math.round(Number(snapshot?.jumlah_live) || 0) === Math.round(Number(metrics.lives) || 0)
      && (!Number(metrics.posting_creators) || Math.round(Number(note?.posting_creators_official) || 0) === Math.round(Number(metrics.posting_creators) || 0))
      && (!Number(metrics.selling_creators) || Math.round(Number(note?.selling_creators_official) || 0) === Math.round(Number(metrics.selling_creators) || 0))
    if (Number(metrics?.gmv) > 0 && !aligned) {
      const saved = await persistAffiliateCenterSnapshot({
        dateStart,
        dateEnd,
        metrics,
        creators: [],
        extraNote: {
          videos_source: 'compass',
          gmv_formula: 'compass_core_metrics',
          core_metrics_exact: exactCore,
          buyers: Math.round(Number(metrics.buyers) || 0),
          videos_with_sales: Math.round(Number(metrics.videos_with_sales) || 0),
          lives_with_sales: Math.round(Number(metrics.lives_with_sales) || 0),
          products_sold: Math.round(Number(metrics.products) || 0),
          avg_collab_products: Math.round(Number(metrics.avg_collab_products) || 0),
        },
      })
      return saved.snapshot
    }
  }
  if (note?.core_metrics_exact === exactCore) {
    const official = compassFileExists('BASE', dateStart, dateEnd)
      ? parseCompassBaseWorkbook(readDiskCompass('BASE', dateStart, dateEnd))
      : {}
    const pinned = {}
    if (Number(official.posting_creators) > 0) pinned.posting_creators = Number(official.posting_creators)
    if (Number(official.selling_creators) > 0) pinned.selling_creators = Number(official.selling_creators)
    const fillUniqueFromCreators = (rows) => {
      if (!(pinned.posting_creators > 0)) {
        pinned.posting_creators = rows.filter((row) => Number(row.videos) > 0 || Number(row.lives) > 0).length
      }
      if (!(pinned.selling_creators > 0)) {
        pinned.selling_creators = rows.filter((row) => (
          Number(row.orders) > 0 || Number(row.gmv) > 0 || Number(row.refund) > 0
        )).length
      }
    }
    if (creatorNewer) {
      const covered = await loadCoveredCompass('', '', dateStart, dateEnd, {
        allowCreate: false,
        download: false,
        skipBase: true,
        skipCreators: false,
      })
      if (!(covered.creators || []).length) return null
      fillUniqueFromCreators(covered.creators)
      const saved = await persistAffiliateCenterSnapshot({
        dateStart,
        dateEnd,
        metrics: pinned,
        creators: covered.creators,
        extraNote: {
          compass_creator_through: creatorEnds.slice().sort().at(-1) || through,
          compass_creator_segments: creatorEnds.length,
          compass_merge_version: COMPASS_MERGE_VERSION,
        },
      })
      return saved.snapshot
    }
    const storedCreators = Object.values(note?.creator_stats || {})
    if (storedCreators.length) fillUniqueFromCreators(storedCreators)
    const drifted = (pinned.posting_creators > 0 && pinned.posting_creators !== Number(note.posting_creators_official))
      || (pinned.selling_creators > 0 && pinned.selling_creators !== Number(note.selling_creators_official))
    if (!drifted) return null
    const saved = await persistAffiliateCenterSnapshot({
      dateStart,
      dateEnd,
      metrics: pinned,
      creators: [],
    })
    return saved.snapshot
  }
  if (!creatorNewer && !needBase) return null
  const covered = await loadCoveredCompass('', '', dateStart, dateEnd, {
    allowCreate: false,
    download: false,
    skipBase: !needBase,
    skipCreators: !creatorNewer,
  })
  const creators = creatorNewer ? (covered.creators || []) : []
  const metrics = {}
  if (creators.length) {
    const totals = totalsFromCompassCreators(creators)
    metrics.refund_gmv = totals.refund_gmv
    metrics.commission = totals.commission
    metrics.samples = totals.samples
    metrics.posting_creators = creators.filter((row) => Number(row.videos) > 0 || Number(row.lives) > 0).length
    metrics.selling_creators = creators.filter((row) => (
      Number(row.orders) > 0 || Number(row.gmv) > 0 || Number(row.refund) > 0
    )).length
  }
  if (needBase && covered.baseReady && covered.metrics) {
    const base = covered.metrics
    if (Number(base.videos) > 0) metrics.videos = base.videos
    if (Number(base.refund_gmv) > 0) metrics.refund_gmv = base.refund_gmv
    if (Number(base.commission) > 0) metrics.commission = base.commission
    if (Number(base.samples) > 0) metrics.samples = base.samples
    if (Number(base.sample_content) > 0) metrics.sample_content = base.sample_content
    if (Number(base.sample_content_gmv) > 0) metrics.sample_content_gmv = base.sample_content_gmv
    if (Number(base.sample_cogs) > 0) metrics.sample_cogs = base.sample_cogs
    if (Number(base.sample_roi) > 0) metrics.sample_roi = base.sample_roi
    if (segs.length === 1) {
      if (Number(base.posting_creators) > 0) metrics.posting_creators = base.posting_creators
      if (Number(base.selling_creators) > 0) metrics.selling_creators = base.selling_creators
    }
  }
  if (!Object.keys(metrics).length && !creators.length) return null
  const saved = await persistAffiliateCenterSnapshot({
    dateStart,
    dateEnd,
    metrics,
    creators,
    extraNote: {
      ...(creatorNewer ? {
        compass_creator_through: creatorEnds.slice().sort().at(-1) || through,
        compass_creator_segments: creatorEnds.length,
        compass_merge_version: COMPASS_MERGE_VERSION,
      } : {}),
      ...(Number(metrics.videos) > 0 ? { videos_source: 'compass' } : {}),
    },
  })
  return saved.snapshot
}

// Which days of the requested range are backed by an official creator export.
function compassCreatorCoverage(dateStart, dateEnd) {
  const plan = compassCoverPlan(dateStart, dateEnd)
  if (!plan.length) return { planned: false, segments: 0, covered: 0, missing: [], through: '' }
  if (compassFileExists('CREATOR', dateStart, dateEnd)) {
    return { planned: true, segments: 1, covered: 1, missing: [], through: dateEnd }
  }
  const have = plan.filter((seg) => compassFileExists('CREATOR', seg.dateStart, seg.dateEnd))
  const missing = plan
    .filter((seg) => !compassFileExists('CREATOR', seg.dateStart, seg.dateEnd))
    .map((seg) => ({ dateStart: seg.dateStart, dateEnd: seg.dateEnd }))
  return {
    planned: true,
    segments: plan.length,
    covered: have.length,
    missing,
    through: have.map((seg) => seg.dateEnd).sort().at(-1) || '',
  }
}

function claimCompassDownloadLock() {
  const file = path.join(COMPASS_DISK_DIR, '.download-lock')
  fs.mkdirSync(COMPASS_DISK_DIR, { recursive: true })
  try {
    const fd = fs.openSync(file, 'wx')
    fs.writeFileSync(fd, String(process.pid))
    fs.closeSync(fd)
    return true
  } catch {
    try {
      const pid = Number(fs.readFileSync(file, 'utf8'))
      if (pid) process.kill(pid, 0)
      else throw new Error('empty lock')
      return false
    } catch {
      try { fs.unlinkSync(file) } catch { /* stale lock already gone */ }
      try {
        const fd = fs.openSync(file, 'wx')
        fs.writeFileSync(fd, String(process.pid))
        fs.closeSync(fd)
        return true
      } catch {
        return false
      }
    }
  }
}

function releaseCompassDownloadLock() {
  try { fs.unlinkSync(path.join(COMPASS_DISK_DIR, '.download-lock')) } catch { /* already released */ }
}

export function affiliateCompassTargets(endDate) {
  const end = endDate || addIsoDays(wibTodayIso(), -1)
  const monthStart = `${end.slice(0, 7)}-01`
  const ranges = []
  const push = (dateStart, dateEnd) => {
    if (!dateStart || !dateEnd || dateStart > dateEnd) return
    const key = `${dateStart}|${dateEnd}`
    if (ranges.some((row) => `${row.dateStart}|${row.dateEnd}` === key)) return
    if (!compassCoverPlan(dateStart, dateEnd).length) return
    ranges.push({ dateStart, dateEnd })
  }
  push(end, end)
  push(addIsoDays(end, -6), end)
  push(addIsoDays(end, -29), end)
  let cursor = monthStart
  while (cursor <= end) {
    push(cursor, cursor)
    cursor = addIsoDays(cursor, 1)
  }
  return ranges
}

// Oldest months first would burn the hourly create slot on dates TikTok may
// no longer export. Newest missing 30-day CREATOR window first, one per cycle.
function affiliateCompassYearBacklog(endDate) {
  const end = endDate || addIsoDays(wibTodayIso(), -1)
  return [
    ['2026-05-31', '2026-06-29'],
    ['2026-06-30', '2026-06-30'],
    ['2026-05-01', '2026-05-30'],
    ['2026-04-01', '2026-04-30'],
    ['2026-03-02', '2026-03-31'],
    ['2026-01-31', '2026-03-01'],
    ['2026-01-01', '2026-01-30'],
  ].filter(([, dateEnd]) => dateEnd <= end)
    .map(([dateStart, dateEnd]) => ({ dateStart, dateEnd }))
}

function compassBacklogActive() {
  try {
    const pid = Number(fs.readFileSync(path.join(COMPASS_DISK_DIR, '.sync-worker'), 'utf8'))
    if (!pid) return false
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

// TikTok releases a day's creator export some hours after the shop totals.
// Retrying every 2 hours picks the file up soon after it is released.
const COMPASS_UNAVAILABLE_RETRY_MS = 2 * 60 * 60 * 1000

export async function downloadNextMissingCompassFile(params = {}) {
  if (!hasTiktokShopCreds()) throw new Error('App TikTok Shop belum dikonfigurasi.')
  if (params.respectWorker !== false && compassBacklogActive()) {
    return { tried: false, busy: true, ok: false, error: 'sync backlog sedang berjalan' }
  }
  if (!claimCompassDownloadLock()) return { tried: false, busy: true, ok: false, error: 'unduhan Compass lain sedang berjalan' }
  try {
    const supabase = getSupabaseAdmin()
    let connection = await loadTiktokConnection(supabase)
    if (!connection?.access_token) throw new Error('TikTok Shop belum di-authorize.')
    connection = await ensureTiktokToken(supabase, connection)
    const shopCipher = String(connection.client_id || '').trim()
    const latest = await getLatestShopDate(connection.access_token, shopCipher)
    const yesterday = addIsoDays(wibTodayIso(), -1)
    const requested = params.dateEnd || yesterday
    const end = latest && latest < requested ? latest : requested
    const ranges = params.ranges || affiliateCompassTargets(end)
    const moduleTypes = params.moduleTypes || ['BASE', 'CREATOR']
    const unavailableFile = path.join(COMPASS_DISK_DIR, '.unavailable.json')
    let unavailable = {}
    try { unavailable = JSON.parse(fs.readFileSync(unavailableFile, 'utf8')) } catch { unavailable = {} }
    const ready = new Set()
    try {
      for (const moduleType of moduleTypes) {
        const listed = await tiktokListCompassTasks({
          accessToken: connection.access_token,
          shopCipher,
          docType: moduleType,
        })
        for (const row of listed.tasks || listed.list || []) {
          if (!/SUCCEEDED|RUNNING|PENDING|PROCESSING/i.test(String(row.status || ''))) continue
          const span = compassFilenameRange(row.file_name)
          if (span) ready.add(`${moduleType}|${span.start}|${span.end}`)
        }
      }
    } catch (error) {
      console.warn(`TikTok Compass priority list: ${error.message}`)
    }
    const missing = []
    for (const range of ranges) {
      for (const seg of compassCoverPlan(range.dateStart, range.dateEnd)) {
        for (const moduleType of moduleTypes) {
          if (latest && seg.dateEnd > latest) continue
          if (compassFileExists(moduleType, seg.dateStart, seg.dateEnd)) continue
          const key = `${moduleType}|${seg.dateStart}|${seg.dateEnd}`
          if (Number(unavailable[key] || 0) > Date.now()) continue
          missing.push({
            range,
            seg,
            moduleType,
            key,
            ready: ready.has(key),
          })
        }
      }
    }
    if (params.yearBacklog !== false) {
      for (const range of affiliateCompassYearBacklog(end)) {
        for (const seg of compassCoverPlan(range.dateStart, range.dateEnd)) {
          if (latest && seg.dateEnd > latest) continue
          if (compassFileExists('CREATOR', seg.dateStart, seg.dateEnd)) continue
          const key = `CREATOR|${seg.dateStart}|${seg.dateEnd}`
          if (Number(unavailable[key] || 0) > Date.now()) continue
          missing.push({
            range,
            seg,
            moduleType: 'CREATOR',
            key,
            ready: ready.has(key),
          })
        }
      }
    }
    missing.sort((a, b) => {
      const readyDiff = Number(b.ready) - Number(a.ready)
      if (readyDiff) return readyDiff
      const aFresh = a.seg.dateEnd >= yesterday && !a.ready
      const bFresh = b.seg.dateEnd >= yesterday && !b.ready
      return Number(aFresh) - Number(bFresh)
    })
    for (const item of missing) {
      try {
        const report = await loadCompassReport(
          connection.access_token,
          shopCipher,
          item.moduleType,
          item.seg.window.window_type,
          item.seg.dateEnd,
          item.seg.dateStart,
          { download: true, allowCreate: params.allowCreate !== false, waitNew: true },
        )
        const ok = item.moduleType === 'BASE'
          ? Number(report?.metrics?.gmv) > 0
          : (report?.creators || []).length > 0
        return {
          tried: true,
          ok,
          busy: false,
          moduleType: item.moduleType,
          dateStart: item.seg.dateStart,
          dateEnd: item.seg.dateEnd,
          range: item.range,
          end,
          error: ok ? '' : 'file Compass kosong',
        }
      } catch (error) {
        if (/available export day/i.test(error.message)) {
          unavailable[item.key] = Date.now() + COMPASS_UNAVAILABLE_RETRY_MS
          try { fs.writeFileSync(unavailableFile, JSON.stringify(unavailable)) } catch { /* skip memory only */ }
          continue
        }
        return {
          tried: true,
          ok: false,
          busy: false,
          moduleType: item.moduleType,
          dateStart: item.seg.dateStart,
          dateEnd: item.seg.dateEnd,
          range: item.range,
          end,
          error: error.message,
        }
      }
    }
    return { tried: false, done: missing.length === 0, waiting: missing.length > 0, ok: missing.length === 0, busy: false, end }
  } finally {
    releaseCompassDownloadLock()
  }
}

async function countSyncedContent(supabase, dateStart, dateEnd) {
  const ids = new Set()
  const pageSize = 1000
  for (let page = 0; page < 30; page += 1) {
    const { data, error } = await supabase
      .from('affiliate_paid')
      .select('nama_partner')
      .eq('platform', TIKTOK_CONTENT_PLATFORM)
      .gte('tanggal', dateStart)
      .lte('tanggal', dateEnd)
      .range(page * pageSize, page * pageSize + pageSize - 1)
    if (error) {
      console.warn(`TikTok content count: ${error.message}`)
      return ids.size
    }
    for (const row of data || []) {
      if (row.nama_partner) ids.add(row.nama_partner)
    }
    if (!data || data.length < pageSize) break
  }
  return ids.size
}

export async function getAffiliateContentCounts(params = {}) {
  const supabase = getSupabaseAdmin()
  const dateEnd = params.dateEnd || addIsoDays(wibTodayIso(), -1)
  const dateStart = params.dateStart || `${dateEnd.slice(0, 7)}-01`
  const cacheKey = `${dateStart}|${dateEnd}`
  const cached = contentCountCache.get(cacheKey)
  if (cached && Date.now() - cached.at < CONTENT_COUNT_TTL_MS) return cached.value

  const { data, error } = await supabase
    .from('affiliate_paid')
    .select('id,jumlah_konten,jumlah_live,keterangan_biaya')
    .eq('platform', TIKTOK_AFFILIATE_PLATFORM)
    .eq('nama_partner', AFFILIATE_CENTER_PARTNER)
    .eq('tanggal', dateEnd)
    .limit(20)
  if (error) throw new Error(error.message)
  const snapshot = (data || []).find((row) => {
    const meta = parseSnapshotMeta(row)
    return meta.dateStart === dateStart && meta.dateEnd === dateEnd
  }) || null

  let videos = Number(snapshot?.jumlah_konten) || 0
  let lives = Number(snapshot?.jumlah_live) || 0
  if (videos > 0 && lives > 0) {
    const value = { success: true, matchedSnapshot: true, videos, lives }
    contentCountCache.set(cacheKey, { at: Date.now(), value })
    return value
  }
  if (!hasTiktokShopCreds()) {
    return { success: true, matchedSnapshot: Boolean(snapshot), videos, lives }
  }

  let connection = await loadTiktokConnection(supabase)
  if (!connection?.access_token) {
    return { success: true, matchedSnapshot: Boolean(snapshot), videos, lives }
  }
  connection = await ensureTiktokToken(supabase, connection)
  const shopCipher = String(connection.client_id || '').trim()
  const exclusive = addIsoDays(dateEnd, 1)
  const [videoCount, livesPage] = await Promise.all([
    videos > 0
      ? Promise.resolve(videos)
      : countPostedVideosInRange(connection.access_token, shopCipher, dateStart, dateEnd).catch((err) => {
        console.warn(`TikTok posted videos: ${err.message}`)
        return 0
      }),
    lives > 0
      ? Promise.resolve({ total_count: lives })
      : tiktokGetShopLivesPerformance({
        accessToken: connection.access_token,
        shopCipher,
        startDate: dateStart,
        endDateExclusive: exclusive,
        pageSize: 1,
      }).catch((err) => {
        console.warn(`TikTok live count: ${err.message}`)
        return null
      }),
  ])
  const nextVideos = videos > 0 ? videos : (Number(videoCount) || 0)
  const nextLives = lives > 0 ? lives : (Number(livesPage?.total_count) || 0)
  const patch = {}
  if (!(videos > 0) && nextVideos > 0) patch.jumlah_konten = Math.round(nextVideos)
  if (!(lives > 0) && nextLives > 0) patch.jumlah_live = Math.round(nextLives)
  if (snapshot?.id && Object.keys(patch).length) {
    const saved = await supabase.from('affiliate_paid').update(patch).eq('id', snapshot.id)
    if (saved.error) console.warn(`TikTok content count save: ${saved.error.message}`)
  }
  const value = { success: true, matchedSnapshot: Boolean(snapshot), videos: nextVideos, lives: nextLives }
  if (nextVideos > 0 || nextLives > 0) contentCountCache.set(cacheKey, { at: Date.now(), value })
  return value
}

function isoDaysInclusive(start, end) {
  if (!start || !end || start > end) return []
  const days = []
  let cursor = start
  while (cursor <= end && days.length < 400) {
    days.push(cursor)
    cursor = addIsoDays(cursor, 1)
  }
  return days
}

function sellerCenterCardFromRow(row) {
  const meta = parseSnapshotMeta(row)
  if (meta.dateStart !== row.tanggal || meta.dateEnd !== row.tanggal) return null
  if (meta.gmv_formula !== 'compass_creator_list') return null
  const posting = Math.round(Number(meta.posting_creators_official) || 0)
  const selling = Math.round(Number(meta.selling_creators_official) || 0)
  return {
    gmv: Math.round(Number(row.gmv) || 0),
    items: Math.round(Number(row.items_sold) || 0),
    refund: Math.round(Number(row.fee_partnership) || 0),
    commission: Math.round(Number(row.cost) || 0),
    videos: Math.round(Number(row.jumlah_konten) || 0),
    lives: Math.round(Number(row.jumlah_live) || 0),
    posting,
    selling,
    postingKnown: meta.posting_known === true || posting > 0,
    sellingKnown: meta.selling_known === true || selling > 0,
  }
}

function sellerCenterCardFromFiles(day) {
  const baseBuffer = readDiskCompass('BASE', day, day)
  const base = baseBuffer ? parseCompassBaseWorkbook(baseBuffer) : null
  const creatorBuffer = readDiskCompass('CREATOR', day, day)
  let creator = null
  let posting = 0
  let selling = 0
  if (creatorBuffer) {
    const creators = parseCompassCreatorWorkbook(creatorBuffer).filter(keepCompassCreator)
    creator = totalsFromCompassCreators(creators)
    posting = creators.filter((row) => Number(row.videos) > 0 || Number(row.lives) > 0).length
    selling = creators.filter((row) => Number(row.gmv) > 0 || Number(row.orders) > 0 || Number(row.refund) > 0).length
  }
  const fromBase = Number(base?.gmv) > 0
  const fromCreator = Number(creator?.gmv) > 0
  if (!fromBase && !fromCreator) return null
  return {
    gmv: Math.round(fromBase ? base.gmv : creator.gmv),
    items: Math.round(fromBase ? base.items : creator.items),
    refund: Math.round(fromBase ? base.refund_gmv : creator.refund_gmv),
    commission: Math.round(fromBase ? base.commission : creator.commission),
    videos: Math.round(fromBase ? base.videos : creator.videos),
    lives: Math.round(fromBase ? base.lives : creator.lives),
    posting,
    selling,
    postingKnown: Boolean(creatorBuffer) && posting > 0,
    sellingKnown: Boolean(creatorBuffer) && selling > 0,
  }
}

const sellerCenterDayCache = new Map()
let sellerCenterBaseRanges = null

function listSellerCenterBaseRanges() {
  if (sellerCenterBaseRanges) return sellerCenterBaseRanges
  sellerCenterBaseRanges = []
  try {
    for (const name of fs.readdirSync(COMPASS_DISK_DIR)) {
      const match = name.match(/^BASE_(\d{4}-\d{2}-\d{2})_(\d{4}-\d{2}-\d{2})\.xlsx$/)
      if (!match || match[1] >= match[2]) continue
      const length = daysBetween(match[1], match[2]) + 1
      if (length < 2 || length > 14) continue
      sellerCenterBaseRanges.push({ start: match[1], end: match[2], length })
    }
  } catch {
    sellerCenterBaseRanges = []
  }
  sellerCenterBaseRanges.sort((a, b) => a.length - b.length)
  return sellerCenterBaseRanges
}

async function loadSellerCenterDailyMap(supabase, dateStart, dateEnd) {
  const { data, error } = await supabase
    .from('affiliate_paid')
    .select('tanggal,gmv,cost,items_sold,jumlah_konten,jumlah_live,fee_partnership,keterangan_biaya')
    .eq('platform', TIKTOK_AFFILIATE_PLATFORM)
    .eq('nama_partner', AFFILIATE_CENTER_PARTNER)
    .gte('tanggal', dateStart)
    .lte('tanggal', dateEnd)
    .limit(500)
  if (error) throw new Error(error.message)
  const map = new Map()
  for (const row of data || []) {
    const card = sellerCenterCardFromRow(row)
    if (card) map.set(row.tanggal, card)
  }
  return map
}

async function rememberSellerCenterDaily(supabase, day, card) {
  const snapshot = {
    tanggal: day,
    nama_partner: AFFILIATE_CENTER_PARTNER,
    platform: TIKTOK_AFFILIATE_PLATFORM,
    gmv: Math.round(card.gmv),
    cost: Math.round(card.commission),
    komisi_shopee: Math.round(card.commission),
    komisi_tiktok: Math.round(card.commission),
    items_sold: Math.round(card.items),
    conv_rate: 0,
    roi: 0,
    jumlah_konten: Math.round(card.videos),
    jumlah_live: Math.round(card.lives),
    reach: card.postingKnown ? Math.round(card.posting) : 0,
    sample_tiktok: 0,
    take_rate_gmv: 0,
    engagement_rate: 0,
    fee_partnership: Math.round(card.refund),
    sample_shopee: 0,
    keterangan_biaya: JSON.stringify({
      source: 'affiliate_center',
      dateStart: day,
      dateEnd: day,
      gmv_formula: 'compass_creator_list',
      creator_list_source: card.postingKnown ? 'seller_center_daily_file' : 'seller_center_range_residual',
      posting_creators_official: card.postingKnown ? Math.round(card.posting) : 0,
      selling_creators_official: card.sellingKnown ? Math.round(card.selling) : 0,
      posting_known: Boolean(card.postingKnown),
      selling_known: Boolean(card.sellingKnown),
      videos_source: 'compass',
    }),
  }
  await replaceMatchingSnapshots(supabase, [snapshot], TIKTOK_AFFILIATE_PLATFORM)
  const { error } = await supabase.from('affiliate_paid').insert([{
    ...snapshot,
    conv_rate: 0,
    roi: 0,
    take_rate_gmv: 0,
    engagement_rate: 0,
  }])
  if (error) throw new Error(error.message)
}

async function fillSellerCenterFromFiles(supabase, known, days) {
  for (const day of days) {
    if (known.has(day)) continue
    const card = sellerCenterCardFromFiles(day)
    if (!card) continue
    known.set(day, card)
    sellerCenterDayCache.set(day, card)
    try {
      await rememberSellerCenterDaily(supabase, day, card)
    } catch (error) {
      console.warn(`TikTok Seller Center harian ${day}: ${error.message}`)
    }
  }
}

async function sellerCenterResidualDay(supabase, day, known) {
  const ranges = listSellerCenterBaseRanges().filter((range) => range.start <= day && range.end >= day)
  for (const range of ranges) {
    const span = isoDaysInclusive(range.start, range.end)
    const others = span.filter((item) => item !== day)
    const unloaded = others.filter((item) => !known.has(item) && !sellerCenterDayCache.has(item))
    if (unloaded.length) {
      const loaded = await loadSellerCenterDailyMap(supabase, range.start, range.end)
      for (const [item, card] of loaded) {
        known.set(item, card)
        sellerCenterDayCache.set(item, card)
      }
    }
    for (const item of others) {
      if (known.has(item)) continue
      if (sellerCenterDayCache.has(item)) {
        known.set(item, sellerCenterDayCache.get(item))
        continue
      }
    }
    await fillSellerCenterFromFiles(supabase, known, others.filter((item) => !known.has(item)))
    if (others.some((item) => !known.has(item))) continue
    const buffer = readDiskCompass('BASE', range.start, range.end)
    if (!buffer) continue
    const metrics = parseCompassBaseWorkbook(buffer)
    if (!(Number(metrics.gmv) > 0)) continue
    const sum = others.reduce((acc, item) => {
      const card = known.get(item)
      acc.gmv += card.gmv
      acc.items += card.items
      acc.refund += card.refund
      acc.commission += card.commission
      acc.videos += card.videos
      acc.lives += card.lives
      return acc
    }, { gmv: 0, items: 0, refund: 0, commission: 0, videos: 0, lives: 0 })
    const card = {
      gmv: Math.round(Number(metrics.gmv) - sum.gmv),
      items: Math.round(Number(metrics.items) - sum.items),
      refund: Math.round(Number(metrics.refund_gmv) - sum.refund),
      commission: Math.round(Number(metrics.commission) - sum.commission),
      videos: Math.round(Number(metrics.videos) - sum.videos),
      lives: Math.round(Number(metrics.lives) - sum.lives),
      posting: 0,
      selling: 0,
      postingKnown: false,
      sellingKnown: false,
    }
    const usable = ['gmv', 'items', 'refund', 'commission', 'videos', 'lives'].every((key) => card[key] >= 0)
    if (!usable || !(card.gmv > 0)) continue
    return card
  }
  return null
}

export async function sellerCenterRangeCards(supabase, dateStart, dateEnd) {
  const days = isoDaysInclusive(dateStart, dateEnd)
  if (!days.length || days.length > 120) return null
  const known = new Map()
  for (const day of days) {
    if (sellerCenterDayCache.has(day)) known.set(day, sellerCenterDayCache.get(day))
  }
  if (days.some((day) => !known.has(day))) {
    const loaded = await loadSellerCenterDailyMap(supabase, dateStart, dateEnd)
    for (const [day, card] of loaded) {
      known.set(day, card)
      sellerCenterDayCache.set(day, card)
    }
  }
  await fillSellerCenterFromFiles(supabase, known, days)
  const missing = days.filter((day) => !known.has(day))
  if (missing.length > 0 && missing.length <= 4) {
    for (const day of missing) {
      const card = await sellerCenterResidualDay(supabase, day, known)
      if (!card) continue
      known.set(day, card)
      sellerCenterDayCache.set(day, card)
      try {
        await rememberSellerCenterDaily(supabase, day, card)
      } catch (error) {
        console.warn(`TikTok Seller Center harian ${day}: ${error.message}`)
      }
    }
  }
  if (days.some((day) => !known.has(day))) return null
  const totals = days.reduce((acc, day) => {
    const card = known.get(day)
    acc.gmv += card.gmv
    acc.items += card.items
    acc.refund += card.refund
    acc.commission += card.commission
    acc.videos += card.videos
    acc.lives += card.lives
    acc.posting += card.posting
    acc.selling += card.selling
    if (!card.postingKnown) acc.postingKnown = false
    if (!card.sellingKnown) acc.sellingKnown = false
    return acc
  }, {
    gmv: 0, items: 0, refund: 0, commission: 0, videos: 0, lives: 0,
    posting: 0, selling: 0, postingKnown: true, sellingKnown: true,
  })
  const count = days.length
  return {
    complete: true,
    gmv: totals.gmv,
    items: totals.items,
    refund: totals.refund,
    commission: totals.commission,
    videos: totals.videos,
    lives: totals.lives,
    postingCreators: totals.postingKnown ? Math.round(totals.posting / count) : 0,
    sellingCreators: totals.sellingKnown ? Math.round(totals.selling / count) : 0,
    postingKnown: totals.postingKnown,
    sellingKnown: totals.sellingKnown,
    daily: days.map((day) => {
      const card = known.get(day)
      return {
        tanggal: day,
        gmv: card.gmv,
        items: card.items,
        refund: card.refund,
        commission: card.commission,
        videos: card.videos,
        lives: card.lives,
        posting: card.postingKnown ? card.posting : 0,
        selling: card.sellingKnown ? card.selling : 0,
      }
    }),
  }
}

function mergeTiktokAffiliateDaily(shopRows, sellerCenter) {
  const byDate = new Map()
  for (const row of shopRows || []) {
    const tanggal = String(row?.tanggal || '')
    if (!tanggal) continue
    byDate.set(tanggal, { ...row })
  }
  for (const row of sellerCenter?.daily || []) {
    const current = byDate.get(row.tanggal) || { tanggal: row.tanggal }
    byDate.set(row.tanggal, { ...current, ...row, omzet_affiliate: current.omzet_affiliate, pesanan_affiliate: current.pesanan_affiliate, biaya_affiliate: current.biaya_affiliate, roi_affiliate: current.roi_affiliate })
  }
  return [...byDate.values()].sort((a, b) => String(a.tanggal).localeCompare(String(b.tanggal)))
}

export async function getAffiliateOverview(params = {}) {
  const supabase = getSupabaseAdmin()
  const status = await getTiktokConnectionStatus()
  const dateEnd = params.dateEnd || addIsoDays(wibTodayIso(), -1)
  const dateStart = params.dateStart || `${dateEnd.slice(0, 7)}-01`
  if (!status.connected) {
    return { success: true, connected: false, dateStart, dateEnd, creators: [], daily: [], cards: {}, note: {} }
  }

  const creatorSelect = () => supabase
    .from('affiliate_paid')
    .select('tanggal,nama_partner,gmv,cost,komisi_tiktok,komisi_shopee,items_sold,conv_rate,fee_partnership,sample_shopee,jumlah_konten,jumlah_live,sample_tiktok,take_rate_gmv')
    .eq('platform', TIKTOK_AFFILIATE_PLATFORM)
    .gte('tanggal', dateStart)
    .lte('tanggal', dateEnd)
    .neq('nama_partner', AFFILIATE_CENTER_PARTNER)

  async function loadOfficialCards() {
    try {
      let connection = await loadTiktokConnection(supabase)
      if (!connection?.access_token) return null
      connection = await ensureTiktokToken(supabase, connection)
      return fetchOfficialPerformanceCards(
        connection.access_token,
        String(connection.client_id || '').trim(),
        dateStart,
        dateEnd,
        { withContent: Boolean(params.withContent), lite: true, skipTrend: true },
      )
    } catch (error) {
      console.warn(`TikTok official cards overlay: ${error.message}`)
      return null
    }
  }

  const snapshotOnly = Boolean(params.snapshotOnly)
  const [snapResult, dailyResult, sellerCenter] = await Promise.all([
    supabase
      .from('affiliate_paid')
      .select('tanggal,nama_partner,gmv,cost,komisi_shopee,komisi_tiktok,items_sold,conv_rate,roi,jumlah_konten,jumlah_live,reach,sample_tiktok,sample_shopee,take_rate_gmv,engagement_rate,fee_partnership,keterangan_biaya')
      .eq('platform', TIKTOK_AFFILIATE_PLATFORM)
      .eq('nama_partner', AFFILIATE_CENTER_PARTNER)
      .eq('tanggal', dateEnd)
      .limit(20),
    supabase
      .from('penjualan_harian')
      .select('tanggal,omzet_affiliate,biaya_affiliate,pesanan_affiliate,roi_affiliate')
      .eq('channel', TIKTOK_CHANNEL)
      .eq('source', TIKTOK_SOURCE)
      .gte('tanggal', dateStart)
      .lte('tanggal', dateEnd)
      .order('tanggal'),
    sellerCenterRangeCards(supabase, dateStart, dateEnd).catch((error) => {
      console.warn(`TikTok Seller Center cards: ${error.message}`)
      return null
    }),
  ])
  if (snapResult.error) throw new Error(snapResult.error.message)
  let snapshot = (snapResult.data || []).find((row) => {
    const meta = parseSnapshotMeta(row)
    return meta.dateStart === dateStart && meta.dateEnd === dateEnd
  }) || null
  if (!params.withContent) {
    try {
      const refreshed = await refreshSnapshotFromDisk(dateStart, dateEnd, snapshot, parseSnapshotMeta(snapshot))
      if (refreshed?.keterangan_biaya) snapshot = refreshed
    } catch (error) {
      console.warn(`TikTok disk compass: ${error.message}`)
    }
  }
  const snapshotNote = parseSnapshotMeta(snapshot)
  const officialReady = Number(snapshot?.gmv) > 0
    && Object.keys(snapshotNote.creator_stats || {}).length > 0
    && Number(snapshotNote.posting_creators_official) > 0
    && Number(snapshot?.fee_partnership) > 0
    && Number(snapshot?.cost) > 0
  const skipOrderCreators = Object.values(snapshotNote.creator_stats || {}).some((row) => Number(row.gmv) > 0)
  const needSplitOverlay = !snapshotHasGmvSplit(snapshotNote)
  const skipLiveOverlay = snapshotOnly || (officialReady && !needSplitOverlay)
  let pageResults = [{ data: [] }]
  let overlay = null
  let syncedVideos = 0
  if (!skipOrderCreators || !skipLiveOverlay) {
    const [orders, live, videoCount] = await Promise.all([
      skipOrderCreators
        ? Promise.resolve([{ data: [] }])
        : loadAllCreatorPaidRows(creatorSelect).then((rows) => [{ data: rows }]),
      skipLiveOverlay
        ? Promise.resolve(null)
        : params.live
          ? refreshAffiliateCenterLive({
            dateStart,
            dateEnd,
            allowCreate: false,
            skipCompassFile: true,
            withContent: Boolean(params.withContent),
            withProducts: true,
            force: false,
          }).catch((error) => {
            console.warn(`TikTok live Affiliate Center: ${error.message}`)
            return null
          })
          : loadOfficialCards(),
      skipOrderCreators
        ? Promise.resolve(0)
        : countSyncedContent(supabase, dateStart, dateEnd),
    ])
    pageResults = orders
    overlay = live
    syncedVideos = videoCount
  }
  const live = !snapshotOnly && params.live ? overlay : null
  const officialCards = snapshotOnly
    ? null
    : (params.live ? overlay?.officialCards : overlay)

  const note = parseSnapshotMeta(snapshot)
  const liveMetrics = live?.metrics || null
  const creatorStats = {}
  if (live?.creators?.length) {
    for (const row of live.creators) {
      if (!keepCompassCreator(row)) continue
      creatorStats[row.nama] = statFromCompassRow(row)
    }
  } else {
    Object.assign(creatorStats, note.creator_stats || {})
  }
  delete note.creator_stats
  if (officialCards?.avgPosting) note.avg_posting_daily = Math.round(officialCards.avgPosting)
  if (liveMetrics?.avg_posting) note.avg_posting_daily = Math.round(liveMetrics.avg_posting)
  if (liveMetrics?.avg_selling) note.avg_selling_daily = Math.round(liveMetrics.avg_selling)
  if (liveMetrics?.ctor) note.ctor = Number(liveMetrics.ctor)
  if (live) note.live_synced_at = new Date().toISOString()
  const diskSample = sampleNoteFromDisk(dateStart, dateEnd)
  if (diskSample?.fromSampleAnalysis) {
    note.sample_content = diskSample.sample_content
    note.sample_content_gmv = diskSample.sample_content_gmv
    note.sample_cogs = diskSample.sample_cogs
    note.sample_shipping = diskSample.sample_shipping
    note.sample_roi = diskSample.sample_roi
  } else if (diskSample) {
    if (!Number(note.sample_content) && diskSample.sample_content) note.sample_content = diskSample.sample_content
  }

  const all = []
  for (const part of Array.isArray(pageResults) ? pageResults : [{ data: pageResults }]) {
    if (part?.error) throw new Error(part.error.message)
    all.push(...(part.data || (Array.isArray(part) ? part : [])))
  }

  const map = {}
  const sellingByDay = {}
  for (const row of all) {
    const name = row.nama_partner || 'Partner TAP'
    if (!map[name]) {
      map[name] = {
        nama: name, gmv: 0, cost: 0, pesanan: 0, items: 0, refund: 0, refundItems: 0,
        videos: 0, lives: 0, samples: 0, ctor: null, views: null, nickname: '', avatar: '', followers: 0,
      }
    }
    map[name].gmv += Number(row.gmv) || 0
    map[name].cost += Number(row.cost || row.komisi_tiktok || row.komisi_shopee) || 0
    map[name].pesanan += Number(row.conv_rate) || 0
    map[name].items += Number(row.items_sold) || 0
    map[name].refund += Number(row.fee_partnership) || 0
    map[name].refundItems += Number(row.sample_shopee) || 0
    if (Number(row.jumlah_konten) > 0 || Number(row.jumlah_live) > 0) map[name].posted = true
    map[name].lives = Math.max(map[name].lives, Number(row.jumlah_live) || 0)
    map[name].samples = Math.max(map[name].samples, Number(row.sample_tiktok) || 0)
    if (Number(row.take_rate_gmv) > 0) map[name].ctor = Number(row.take_rate_gmv)
    if (Number(row.gmv) > 0 && row.tanggal) {
      if (!sellingByDay[row.tanggal]) sellingByDay[row.tanggal] = new Set()
      sellingByDay[row.tanggal].add(name)
    }
  }
  const sellingDays = Object.keys(sellingByDay)
  const dailySellingAvg = sellingDays.length
    ? Math.round(sellingDays.reduce((sum, day) => sum + sellingByDay[day].size, 0) / sellingDays.length)
    : 0
  const sellingFromOrders = Object.values(map).filter((row) => row.gmv > 0).length
  const postingFromOrders = Object.values(map).filter((row) => row.posted).length

  const hasCachedCompass = Boolean(
    note.compass_ready
    || live?.creators?.length
    || Object.values(creatorStats).some((row) => Number(row.gmv) > 0 && Number(row.views) > 0),
  )
  const officialCreatorList = Object.values(creatorStats).some((row) => row.official && Number(row.gmv) > 0)
  const compassReady = Boolean(
    live?.creators?.length
    || (officialCreatorList && Number(note.posting_creators_official) > 0)
  )
  const contentByCreator = officialCards?.creatorContent || {}
  const extrasByCreator = officialCards?.creatorExtras || {}
  const hasOfficialCreatorGmv = Object.values(creatorStats).some((row) => Number(row.gmv) > 0)
  const emptyCreatorRow = (nama) => ({
    nama, gmv: 0, cost: 0, pesanan: 0, items: 0, refund: 0, refundItems: 0,
    videos: 0, lives: 0, samples: 0, ctor: null, views: null, nickname: '', avatar: '', followers: 0,
  })
  function decorateCreator(nama, base) {
    return mergeCreatorStats(base, {
      ...(extrasByCreator[nama] || extrasByCreator[String(nama || '').toLowerCase()] || {}),
      ...(contentByCreator[nama] || {}),
      ...(creatorStats[nama] || creatorStats[String(nama || '').toLowerCase()] || {}),
    })
  }
  let creators
  if (skipOrderCreators || hasOfficialCreatorGmv) {
    creators = Object.entries(creatorStats)
      .filter(([, stat]) => (
        Number(stat.gmv) > 0 || Number(stat.refund) > 0 || Number(stat.videos) > 0 || Number(stat.lives) > 0 || Number(stat.samples) > 0
      ))
      .map(([nama]) => decorateCreator(nama, emptyCreatorRow(nama)))
      .sort((a, b) => b.gmv - a.gmv)
  } else {
    for (const [nama, stat] of Object.entries(creatorStats)) {
      if (map[nama]) continue
      if (!(Number(stat.gmv) > 0 || (hasCachedCompass && (Number(stat.videos) > 0 || Number(stat.lives) > 0)))) continue
      map[nama] = emptyCreatorRow(nama)
    }
    creators = Object.values(map)
      .map((row) => decorateCreator(row.nama, row))
      .filter((row) => Number(row.gmv) > 0 || Number(row.videos) > 0 || Number(row.lives) > 0)
      .sort((a, b) => b.gmv - a.gmv)
  }

  const sellingShown = creators.filter((row) => Number(row.gmv) > 0).length
  const postingShown = creators.filter((row) => Number(row.videos) > 0 || Number(row.lives) > 0 || row.posted).length
  const summed = creators.reduce((acc, row) => {
    acc.gmv += row.gmv
    acc.cost += row.cost
    acc.pesanan += row.pesanan
    acc.items += row.items
    acc.refund += row.refund
    return acc
  }, { gmv: 0, cost: 0, pesanan: 0, items: 0, refund: 0 })

  const matched = Boolean(snapshot)
  const fromCompass = Boolean(liveMetrics?.gmv || live?.creators?.length || (matched && note.source === 'affiliate_center'))
  const source = fromCompass || officialCards?.gmv ? 'affiliate_center' : 'affiliate_orders'
  if (officialCards?.trend?.length) note.trend = officialCards.trend
  if (officialCards?.content) note.content = officialCards.content

  let collabByCreator = note.collab_by_creator || {}
  if (params.withCollab) {
    try {
      const supabaseLive = getSupabaseAdmin()
      let connection = await loadTiktokConnection(supabaseLive)
      if (connection?.access_token) {
        connection = await ensureTiktokToken(supabaseLive, connection)
        const breakdown = await collectCollabBreakdown(
          connection.access_token,
          String(connection.client_id || '').trim(),
          dateStart,
          dateEnd,
        )
        note.collab = breakdown.collab
        collabByCreator = breakdown.byCreator
        delete note.collab_by_creator
      }
    } catch (error) {
      console.warn(`TikTok collab breakdown: ${error.message}`)
    }
  }

  const creatorsWithCollab = creators.map((row) => ({
    ...row,
    collab: collabByCreator[row.nama] || row.collab || { open: 0, target: 0, partner: 0 },
  }))

  const cards = {
    gmv: pickPositive(liveMetrics?.gmv, snapshot?.gmv, officialCards?.gmv, summed.gmv),
    items: pickPositive(liveMetrics?.items, snapshot?.items_sold, officialCards?.items, summed.items),
    refund: pickPositive(liveMetrics?.refund_gmv, snapshot?.fee_partnership, summed.refund),
    commission: pickPositive(liveMetrics?.commission, snapshot?.cost, summed.cost),
    videos: pickPositive(
      liveMetrics?.videos,
      note.videos_source === 'compass' ? snapshot?.jumlah_konten : 0,
      officialCards?.videos,
      snapshot?.jumlah_konten,
      syncedVideos,
    ),
    lives: pickPositive(
      liveMetrics?.lives,
      note.videos_source === 'compass' ? snapshot?.jumlah_live : 0,
      officialCards?.lives,
      snapshot?.jumlah_live,
    ),
    samples: pickPositive(
      diskSample?.fromSampleAnalysis ? diskSample.samples : 0,
      liveMetrics?.samples,
      snapshot?.sample_tiktok,
    ),
    postingCreators: pickPositive(liveMetrics?.posting_creators, note.posting_creators_official, officialCards?.posters, postingFromOrders, postingShown),
    sellingCreators: pickPositive(liveMetrics?.selling_creators, note.selling_creators_official, sellingFromOrders, sellingShown),
    avgPosting: pickPositive(officialCards?.avgPosting, liveMetrics?.avg_posting, note.avg_posting_daily),
    avgSelling: pickPositive(liveMetrics?.avg_selling, note.avg_selling_daily, skipOrderCreators ? 0 : dailySellingAvg),
    ctor: pickPositive(officialCards?.ctor, liveMetrics?.ctor, snapshot?.take_rate_gmv, note.ctor),
  }
  const sellerCenterDaily = Boolean(sellerCenter?.complete)
  const coreMetricsExact = note.core_metrics_exact === `${dateStart}|${dateEnd}`
  if (sellerCenterDaily && !coreMetricsExact) {
    cards.gmv = sellerCenter.gmv
    cards.items = sellerCenter.items
    cards.refund = sellerCenter.refund
    cards.commission = sellerCenter.commission
    cards.videos = sellerCenter.videos
    cards.lives = sellerCenter.lives
    if (sellerCenter.postingKnown) cards.postingCreators = sellerCenter.postingCreators
    if (sellerCenter.sellingKnown) cards.sellingCreators = sellerCenter.sellingCreators
  }
  if (coreMetricsExact) {
    if (Number(snapshot?.gmv) > 0) cards.gmv = Number(snapshot.gmv)
    if (Number(snapshot?.items_sold) > 0) cards.items = Number(snapshot.items_sold)
    if (Number(snapshot?.fee_partnership) > 0) cards.refund = Number(snapshot.fee_partnership)
    if (Number(snapshot?.cost) > 0) cards.commission = Number(snapshot.cost)
    if (Number(snapshot?.jumlah_konten) > 0) cards.videos = Number(snapshot.jumlah_konten)
    if (Number(snapshot?.jumlah_live) > 0) cards.lives = Number(snapshot.jumlah_live)
    if (Number(note.posting_creators_official) > 0) cards.postingCreators = Number(note.posting_creators_official)
    if (Number(note.selling_creators_official) > 0) cards.sellingCreators = Number(note.selling_creators_official)
  }

  return {
    success: true,
    connected: true,
    shop_name: status.shop_name,
    dateStart,
    dateEnd,
    source: sellerCenterDaily ? 'affiliate_center' : source,
    matchedSnapshot: matched,
    sellerCenterDaily: sellerCenterDaily && !coreMetricsExact,
    postingComparable: !coreMetricsExact && sellerCenterDaily && Boolean(sellerCenter.postingKnown),
    sellingComparable: !coreMetricsExact && sellerCenterDaily && Boolean(sellerCenter.sellingKnown),
    videoCountExact: coreMetricsExact
      || sellerCenterDaily
      || Number(snapshot?.jumlah_konten) > 0
      || Number(officialCards?.videos) > 0
      || Number(liveMetrics?.videos) > 0
      || note.videos_source === 'compass',
    liveCountExact: coreMetricsExact
      || sellerCenterDaily
      || Number(snapshot?.jumlah_live) > 0
      || Number(officialCards?.lives) > 0
      || Number(liveMetrics?.lives) > 0
      || note.videos_source === 'compass',
    liveSynced: Boolean(live),
    compassWindow: isCompassishRange(dateStart, dateEnd),
    compassReady,
    latestAvailableDate: officialCards?.latest || '',
    contentReady: Boolean(officialCards?.contentComplete),
    creatorsReady: Boolean(
      officialCreatorList
      || creators.filter((row) => Number(row.gmv) > 0).slice(0, 12)
        .filter((row) => Number(row.views) > 0 || Number(row.ctor) > 0).length >= 6
    ),
    profilesReady: Boolean(
      creators.filter((row) => row.nama !== 'Partner TAP' && Number(row.gmv) > 0).slice(0, 12)
        .filter((row) => row.avatar).length >= 4
    ),
    collabReady: Boolean(
      Number(note.collab?.open) > 0
      || Number(note.collab?.target) > 0
      || Number(note.collab?.partner) > 0
    ),
    note,
    cards,
    creators: creatorsWithCollab,
    creatorCount: creatorsWithCollab.length,
    creatorsOfficial: creatorsWithCollab.some((row) => row.official),
    creatorCoverage: compassCreatorCoverage(dateStart, dateEnd),
    daily: mergeTiktokAffiliateDaily(dailyResult.data || [], sellerCenter),
  }
}

export async function getAffiliateCatalog(params = {}) {
  const kind = String(params.kind || 'products')
  const dateEnd = params.dateEnd || addIsoDays(wibTodayIso(), -1)
  const dateStart = params.dateStart || `${dateEnd.slice(0, 7)}-01`
  if (!hasTiktokShopCreds()) throw new Error('App TikTok Shop belum dikonfigurasi.')
  const supabase = getSupabaseAdmin()
  let connection = await loadTiktokConnection(supabase)
  if (!connection?.access_token) throw new Error('TikTok Shop belum di-authorize.')
  connection = await ensureTiktokToken(supabase, connection)
  const shopCipher = String(connection.client_id || '').trim()
  const accessToken = connection.access_token
  const exclusive = addIsoDays(dateEnd, 1)
  const pageToken = String(params.pageToken || '')

  if (kind === 'videos') {
    const data = await tiktokGetShopVideosPerformance({
      accessToken,
      shopCipher,
      startDate: dateStart,
      endDateExclusive: exclusive,
      pageToken,
      pageSize: 20,
      accountType: 'AFFILIATE_ACCOUNTS',
      sortField: 'gmv',
    })
    const rows = (data.videos || [])
      .filter((video) => Number(video.views) > 0)
      .map((video) => ({
        id: videoKey(video),
        title: video.title || '',
        username: video.username || video.creator?.user_name || '',
        postedOn: videoPostedOn(video),
        views: Number(video.views) || 0,
        gmv: Math.round(videoGmvAmount(video)),
        orders: Number(video.sku_orders) || 0,
        items: Number(video.items_sold) || 0,
      }))
    return {
      success: true,
      kind,
      dateStart,
      dateEnd,
      total: Number(data.total_count) || 0,
      nextPageToken: data.next_page_token || '',
      rows,
    }
  }

  if (kind === 'lives') {
    const data = await tiktokGetShopLivesPerformance({
      accessToken,
      shopCipher,
      startDate: dateStart,
      endDateExclusive: exclusive,
      pageToken,
      pageSize: 20,
      accountType: 'AFFILIATE_ACCOUNTS',
    })
    const list = data.live_stream_sessions || data.lives || []
    const rows = list
      .map((live) => {
        const traffic = live.traffic_performance || live.traffic || {}
        const sales = live.sales_performance || live.sales || {}
        const views = Number(traffic.views ?? live.views) || 0
        return {
          id: String(live.id || live.live_id || ''),
          title: live.title || live.live_title || '',
          username: live.username || live.creator?.user_name || '',
          postedOn: wibDateFromUnix(live.start_time) || String(live.start_time || '').slice(0, 10),
          views,
          gmv: Math.round(moneyAmount(live.live_attributed_gmv || sales.gmv || live.gmv)),
          orders: Number(live.live_attributed_sku_orders || sales.sku_orders || sales.orders) || 0,
        }
      })
      .filter((row) => row.views > 0 || row.gmv > 0)
    return {
      success: true,
      kind,
      dateStart,
      dateEnd,
      total: Number(data.total_count) || 0,
      nextPageToken: data.next_page_token || '',
      rows,
    }
  }

  const data = await tiktokGetShopProductsPerformance({
    accessToken,
    shopCipher,
    startDate: dateStart,
    endDateExclusive: exclusive,
    pageToken,
    pageSize: 20,
  })
  const products = data.products || []
  const rows = []
  for (const product of products) {
    const affiliate = product.affiliate_total_performance || {}
    const video = product.affiliate_video_performance || {}
    const live = product.affiliate_live_performance || {}
    const gmv = Math.round(moneyAmount(affiliate.attributed_gmv))
    const items = Number(affiliate.attributed_sold_items) || 0
    const videos = Number(video.new_video_count) || 0
    const lives = Number(live.new_live_count) || 0
    if (!(gmv > 0 || items > 0 || videos > 0 || lives > 0)) continue
    rows.push({
      id: String(product.id || ''),
      title: product.title || product.name || '',
      gmv,
      items,
      orders: Number(affiliate.attributed_orders) || 0,
      videos,
      lives,
    })
  }
  const catalog = await loadProductCatalog(accessToken, shopCipher, rows.map((row) => row.id))
  for (const row of rows) {
    const known = catalog.get(row.id)
    if (known?.name) row.title = known.name
  }
  return {
    success: true,
    kind: 'products',
    dateStart,
    dateEnd,
    total: Number(data.total_count) || 0,
    nextPageToken: data.next_page_token || '',
    rows,
  }
}

const SAMPLE_PIPELINE_TTL_MS = 10 * 60 * 1000
let samplePipelineCache = { at: 0, payload: null }

function mapSampleApplication(row) {
  return {
    id: row.id,
    status: row.status,
    order_id: row.order_id && row.order_id !== '0' ? row.order_id : '',
    username: row.creator?.username || '',
    nickname: row.creator?.nickname || '',
    avatar: row.creator?.avatar_url || '',
    followers: Number(row.creator?.follower_count) || 0,
    creator_gmv: sampleMoney(row.creator?.gmv),
    content_count: Number(row.creator?.content_count) || 0,
    product: row.product?.title || row.product?.sku_name || '',
    sku: row.product?.sku_name || '',
    image: row.product?.sku_image_url || '',
    expire_at: row.approve_expiration_time || 0,
  }
}

async function loadSamplePipeline(params = {}) {
  if (samplePipelineCache.payload && Date.now() - samplePipelineCache.at < SAMPLE_PIPELINE_TTL_MS) {
    return samplePipelineCache.payload
  }
  if (!hasTiktokShopCreds()) throw new Error('App TikTok Shop belum dikonfigurasi.')
  const supabase = getSupabaseAdmin()
  let connection = await loadTiktokConnection(supabase)
  if (!connection?.access_token) throw new Error('TikTok Shop belum di-authorize.')
  connection = await ensureTiktokToken(supabase, connection)
  const shopCipher = String(connection.client_id || '').trim()
  const maxPages = Number(params.maxPages) || 8
  const applications = []
  let pageToken = ''
  const statusCounts = {}
  for (let page = 0; page < maxPages; page += 1) {
    const data = await tiktokSearchSampleApplications({
      accessToken: connection.access_token,
      shopCipher,
      pageToken,
      pageSize: 50,
      status: params.status,
    })
    const list = data.sample_applications || []
    for (const row of list) {
      applications.push(mapSampleApplication(row))
      const status = String(row.status || 'UNKNOWN')
      statusCounts[status] = (statusCounts[status] || 0) + 1
    }
    pageToken = data.next_page_token || ''
    if (!pageToken || !list.length) break
    await sleep(80)
  }
  const shipped = applications.filter((row) => (
    ['SHIPPED', 'CONTENT_PENDING', 'COMPLETED', 'OPS_COMPLETED'].includes(String(row.status || ''))
  )).length
  const payload = {
    success: true,
    shop_id: connection.shop_id,
    total: applications.length,
    has_more: Boolean(pageToken),
    statusCounts,
    pipeline_shipped: shipped,
    applications,
  }
  samplePipelineCache = { at: Date.now(), payload }
  return payload
}

export async function listSampleApplications(params = {}) {
  const dateStart = params.dateStart || ''
  const dateEnd = params.dateEnd || ''
  if (params.pipelineOnly) {
    const pipeline = await loadSamplePipeline(params)
    return { ...pipeline, dateStart, dateEnd }
  }
  const overview = await getAffiliateOverview({ dateStart, dateEnd, snapshotOnly: true })
  const creatorSamples = {}
  const creators = (overview.creators || []).map((row) => {
    if (row.samples) creatorSamples[row.nama] = row.samples
    return {
      nama: row.nama,
      nickname: row.nickname || '',
      gmv: row.gmv,
      samples: Number(row.samples) || 0,
      items: row.items,
      videos: row.videos,
    }
  })
  return {
    success: true,
    shop_id: overview.shop_name || '',
    dateStart,
    dateEnd,
    source: overview.source,
    matchedSnapshot: overview.matchedSnapshot,
    compassWindow: overview.compassWindow,
    total: creators.length,
    has_more: false,
    statusCounts: {},
    shipped: Number(overview.cards?.samples) || 0,
    sampleContent: Number(overview.note?.sample_content) || 0,
    contentGmv: Number(overview.note?.sample_content_gmv) || 0,
    sampleCogs: Number(overview.note?.sample_cogs) || 0,
    sampleShipping: Number(overview.note?.sample_shipping) || 0,
    sampleRoi: Number(overview.note?.sample_roi) || 0,
    pipeline_shipped: 0,
    creatorSamples,
    creators,
    applications: [],
  }
}

export async function listCreatorConversations(params = {}) {
  if (!hasTiktokShopCreds()) throw new Error('App TikTok Shop belum dikonfigurasi.')
  const supabase = getSupabaseAdmin()
  let connection = await loadTiktokConnection(supabase)
  if (!connection?.access_token) throw new Error('TikTok Shop belum di-authorize.')
  connection = await ensureTiktokToken(supabase, connection)
  const shopCipher = String(connection.client_id || '').trim()
  const conversations = []
  let pageToken = ''
  const maxPages = Number(params.maxPages) || 6
  for (let page = 0; page < maxPages; page += 1) {
    const data = await tiktokListConversations({
      accessToken: connection.access_token,
      shopCipher,
      pageToken,
      pageSize: 50,
      conversationStatus: params.status || 'ALL',
    })
    const list = data.conversations || []
    conversations.push(...list)
    pageToken = data.next_page_token || ''
    if (!data.has_more || !pageToken || !list.length) break
    await sleep(80)
  }
  return {
    success: true,
    shop_id: connection.shop_id,
    unread: conversations.reduce((sum, row) => sum + (Number(row.unread_count) || 0), 0),
    total: conversations.length,
    conversations: conversations.map((row) => ({
      id: row.id,
      username: row.username || '',
      avatar: row.avatar || '',
      unread: Number(row.unread_count) || 0,
    })),
  }
}

function unixSeconds(value) {
  const n = Number(value)
  if (!Number.isFinite(n) || n <= 0) return 0
  return n > 1e12 ? Math.floor(n / 1000) : Math.floor(n)
}

function wibHour(unix) {
  const sec = unixSeconds(unix)
  if (!sec) return 0
  const hour = Number(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta',
    hour: 'numeric',
    hourCycle: 'h23',
  }).format(new Date(sec * 1000)))
  return Number.isFinite(hour) ? hour : 0
}

function tiktokShopLiveShift(startUnix, hours) {
  if (Number(hours) >= 20) return 'TIKTOK | 24 Jam'
  const hour = wibHour(startUnix)
  if (hour >= 0 && hour < 6) return 'TIKTOK | Shift 4 (00.00 - 06.00)'
  if (hour < 12) return 'TIKTOK | Shift 1 (06.00 - 12.00)'
  if (hour < 18) return 'TIKTOK | Shift 2 (12.00 - 18.00)'
  return 'TIKTOK | Shift 3 (18.00 - 00.00)'
}

function pickLiveNumber(...values) {
  for (const value of values) {
    const n = Number(value?.amount ?? value)
    if (Number.isFinite(n) && n > 0) return n
  }
  return 0
}

function livePercent(value, clicks = 0, impressions = 0) {
  if (typeof value === 'string' && value.includes('%')) {
    const parsed = Number(String(value).replace('%', '').trim())
    if (Number.isFinite(parsed) && parsed > 0) return Number(parsed.toFixed(2))
  }
  const raw = Number(value)
  if (Number.isFinite(raw) && raw > 0) {
    return raw <= 1 ? Number((raw * 100).toFixed(2)) : Number(raw.toFixed(2))
  }
  if (impressions > 0 && clicks > 0) return Number(((clicks / impressions) * 100).toFixed(2))
  return 0
}

function enterRoomRateOf(traffic, interaction, live, views, liveImpressions) {
  if (liveImpressions > 0 && views > 0) {
    return Number(((views / liveImpressions) * 100).toFixed(2))
  }
  return livePercent(
    traffic.tap_through_rate
    ?? traffic.enter_room_rate
    ?? interaction.enter_room_rate
    ?? live.enter_room_rate
    ?? traffic.err
    ?? live.err,
    views,
    liveImpressions,
  )
}

function accountTypeLabel(accountType) {
  return accountType === 'MARKETING_ACCOUNTS' ? 'Marketing' : 'Official'
}

function mapTiktokShopLive(live, accountType) {
  const id = String(live.id || live.live_id || live.room_id || '').trim()
  const start = unixSeconds(live.start_time)
  const end = unixSeconds(live.end_time)
  const ongoing = start > 0 && end <= 0
  const endTs = ongoing ? Math.floor(Date.now() / 1000) : end
  const seconds = start > 0 ? Math.max(0, endTs - start) : 0
  const hours = seconds > 0 ? Number((seconds / 3600).toFixed(2)) : 0.01
  const sales = live.sales_performance || live.sales || {}
  const traffic = live.traffic_performance || live.traffic || {}
  const interaction = live.interaction_performance || live.interaction || {}
  const gmv = affiliateMoney(live.live_attributed_gmv || live.live_gmv || sales.gmv || sales.live_gmv)
  const orders = pickLiveNumber(
    live.live_attributed_sku_orders,
    sales.sku_orders,
    sales.created_sku_orders,
    sales.orders,
    live.sku_orders,
  )
  const viewers = pickLiveNumber(
    interaction.viewers,
    traffic.unique_viewers,
    traffic.enter_room_uv,
    traffic.viewers,
    live.unique_viewers,
  )
  const views = pickLiveNumber(interaction.views, traffic.views, viewers)
  const pcu = pickLiveNumber(traffic.pcu, traffic.peak_concurrent_viewers, live.pcu, interaction.pcu)
  const clicks = pickLiveNumber(
    interaction.product_clicks,
    traffic.product_clicks,
    sales.product_clicks,
    live.product_clicks,
  )
  const productImpressions = pickLiveNumber(
    interaction.product_impressions,
    traffic.product_impressions,
  )
  const liveImpressions = pickLiveNumber(
    traffic.impressions,
    traffic.live_impressions,
    live.impressions,
    live.live_impressions,
  )
  const avgWatch = pickLiveNumber(
    interaction.avg_viewing_duration,
    traffic.avg_viewing_duration,
    live.avg_viewing_duration,
  )
  const ctr = livePercent(
    interaction.click_through_rate ?? traffic.ctr ?? live.ctr,
    clicks,
    views || productImpressions,
  )
  const gpmRaw = affiliateMoney(sales.show_gpm || live.show_gpm)
  const gpm = gpmRaw || (gmv && views ? Number(((gmv / views) * 1000).toFixed(0)) : 0)
  const likes = pickLiveNumber(interaction.likes)
  const comments = pickLiveNumber(interaction.comments)
  const shares = pickLiveNumber(interaction.shares)
  const err = enterRoomRateOf(traffic, interaction, live, views, liveImpressions)
  const username = String(live.username || live.user_name || live.creator?.user_name || '').trim()
  const title = String(live.name || live.title || live.live_title || '').trim()
  const typeLabel = accountTypeLabel(accountType)
  const shift = tiktokShopLiveShift(start, hours)
  const jadwal = title
    ? `${typeLabel} · ${shift} · ${title.slice(0, 80)}`
    : `${typeLabel} · ${shift}`
  const marker = `${TIKTOK_SHOP_LIVE_MARKER}${accountType}:${id || `${username}:${start}`}`
  return {
    marker,
    ongoing,
    accountType,
    startTime: start,
    liveId: id,
    extras: {
      likes,
      comments,
      shares,
      followers: pickLiveNumber(interaction.new_followers),
      items: pickLiveNumber(sales.items_sold, live.live_attributed_items_sold),
      customers: pickLiveNumber(sales.customers),
      ctor: livePercent(sales.click_to_order_rate),
      impressions: liveImpressions,
      username,
    },
    payload: {
      tanggal: wibDateFromUnix(start) || wibTodayIso(),
      nama_host: username || title || 'TikTok Shop Live',
      platform: TIKTOK_SHOP_LIVE_PLATFORM,
      brand: BRAND,
      jadwal_sesi: jadwal,
      durasi_jam: hours,
      durasi_menit: seconds > 0 ? Math.round(seconds / 60) : 0,
      gmv,
      pesanan: orders,
      penonton: viewers,
      total_penonton: views,
      penonton_puncak: pcu,
      durasi_ditonton: avgWatch,
      gpm_tayangan: gpm,
      ctr_tiktok: ctr,
      err_tiktok: err,
      klik_produk_tiktok: clicks,
      bukti_screenshot: `${marker}:${start}:${endTs}`,
    },
  }
}

function wibDateTimeLabel(unix) {
  const sec = unixSeconds(unix)
  if (!sec) return ''
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(sec * 1000))
}

function tiktokLiveWatchUrl(username) {
  const host = String(username || '').trim().replace(/^@/, '')
  return host ? `https://www.tiktok.com/@${host}/live` : ''
}

function tiktokLiveEmbedUrl(username, roomId) {
  const host = String(username || '').trim().replace(/^@/, '')
  const handle = /^[A-Za-z0-9._]{2,30}$/.test(host) ? host : ''
  const params = 'autoplay=1&muted=1'
  if (handle) return `https://www.tiktok.com/embed/@${handle}/live?${params}`
  const id = String(roomId || '').trim()
  return id ? `https://www.tiktok.com/embed/live/${id}?${params}` : ''
}

function parseStoredJadwal(jadwal) {
  const parts = String(jadwal || '').split(' · ').map((part) => part.trim()).filter(Boolean)
  return {
    account: parts[0] || '',
    shift: parts[1] || '',
    title: parts.slice(2).join(' · '),
  }
}

async function upsertTiktokShopLives(supabase, rows) {
  if (!rows.length) return { inserted: 0, updated: 0 }
  const dates = new Set()
  for (const row of rows) {
    const day = row.payload.tanggal
    if (!day) continue
    dates.add(day)
    dates.add(addIsoDays(day, -1))
    dates.add(addIsoDays(day, 1))
  }
  const stored = await loadByDates(supabase, 'livestream', 'id,bukti_screenshot,tanggal', {
    platform: TIKTOK_SHOP_LIVE_PLATFORM,
    dates: [...dates],
  })
  const updates = []
  const inserts = []
  const extraIds = []
  for (const row of rows) {
    const existing = stored.filter((item) => {
      const bukti = String(item.bukti_screenshot || '')
      return bukti === row.marker || bukti.startsWith(`${row.marker}:`)
    })
    if (existing.length) {
      const keep = existing.find((item) => item.bukti_screenshot === row.payload.bukti_screenshot)
        || [...existing].sort((a, b) => String(b.bukti_screenshot || '').length - String(a.bukti_screenshot || '').length)[0]
      updates.push({ id: keep.id, fields: row.payload })
      extraIds.push(...existing.filter((item) => item.id !== keep.id).map((item) => item.id))
    } else {
      inserts.push(row.payload)
    }
  }
  if (extraIds.length) {
    const { error: deleteError } = await supabase.from('livestream').delete().in('id', extraIds)
    if (deleteError) throw new Error(`Gagal menghapus sesi TikTok Shop Live ganda: ${deleteError.message}`)
  }
  await updateByIds(supabase, 'livestream', updates, 'Gagal memperbarui sesi TikTok Shop Live')
  await insertChunks(supabase, 'livestream', inserts, 'Gagal menambah sesi TikTok Shop Live')
  return { inserted: inserts.length, updated: updates.length }
}

function serializeLiveNow(row) {
  const parsed = parseStoredJadwal(row.payload.jadwal_sesi)
  const username = String(row.extras?.username || '').trim()
  return {
    marker: row.marker,
    account: parsed.account || accountTypeLabel(row.accountType),
    username,
    host: username || row.payload.nama_host,
    title: parsed.title || '',
    shift: parsed.shift || '',
    startTime: row.startTime,
    startedAt: wibDateTimeLabel(row.startTime),
    durationHours: Number(row.payload.durasi_jam) || 0,
    durationSeconds: row.startTime
      ? Math.max(0, Math.floor(Date.now() / 1000) - Number(row.startTime))
      : Math.round((Number(row.payload.durasi_jam) || 0) * 3600),
    gmv: Number(row.payload.gmv) || 0,
    orders: Number(row.payload.pesanan) || 0,
    items: Number(row.extras?.items) || 0,
    customers: Number(row.extras?.customers) || 0,
    viewers: Number(row.payload.penonton) || 0,
    views: Number(row.payload.total_penonton) || 0,
    clicks: Number(row.payload.klik_produk_tiktok) || 0,
    impressions: Number(row.extras?.impressions) || 0,
    ctr: Number(row.payload.ctr_tiktok) || 0,
    err: Number(row.payload.err_tiktok) || 0,
    ctor: Number(row.extras?.ctor) || 0,
    avgWatch: Number(row.payload.durasi_ditonton) || 0,
    likes: Number(row.extras?.likes) || 0,
    comments: Number(row.extras?.comments) || 0,
    shares: Number(row.extras?.shares) || 0,
    followers: Number(row.extras?.followers) || 0,
    gpm: Number(row.payload.gpm_tayangan) || 0,
    roomId: row.liveId || '',
    watchUrl: tiktokLiveWatchUrl(username),
    embedUrl: tiktokLiveEmbedUrl(username, row.liveId),
    workbenchUrl: row.liveId
      ? `https://shop.tiktok.com/workbench/live/overview?room_id=${row.liveId}&region=ID`
      : '',
  }
}

async function paginateShopLiveSessions(accessToken, shopCipher, chunkStart, chunkEnd, accountType, apiVersion = '202509', options = {}) {
  const lives = []
  let pageToken = ''
  const exclusive = addIsoDays(chunkEnd, 1)
  for (let page = 0; page < 40; page += 1) {
    const data = await tiktokGetShopLivesPerformance({
      accessToken,
      shopCipher,
      startDate: chunkStart,
      endDateExclusive: exclusive,
      pageToken,
      pageSize: 100,
      accountType,
      apiVersion,
      retries: options.retries,
    })
    const list = data.live_stream_sessions || data.lives || []
    lives.push(...list)
    pageToken = data.next_page_token || ''
    if (!pageToken || !list.length) break
    await sleep(120)
  }
  return lives
}

function mergeLiveTraffic(baseLives, detailedLives) {
  const extraById = new Map()
  for (const live of detailedLives || []) {
    const id = String(live?.id || live?.live_id || '').trim()
    if (id) extraById.set(id, live)
  }
  for (const live of baseLives || []) {
    const extra = extraById.get(String(live?.id || live?.live_id || '').trim())
    if (!extra) continue
    if (extra.traffic) live.traffic = extra.traffic
    else if (extra.traffic_performance) live.traffic = extra.traffic_performance
  }
  return baseLives
}

async function sumLiveMinuteTraffic(accessToken, shopCipher, liveId) {
  let pageToken = ''
  let views = 0
  let impressions = 0
  for (let page = 0; page < 20; page += 1) {
    const data = await tiktokGetShopLiveMinutePerformance({
      accessToken,
      shopCipher,
      liveId,
      pageToken,
    })
    const intervals = data.performance?.intervals || data.intervals || []
    for (const interval of intervals) {
      const traffic = interval.traffic || {}
      views += Number(traffic.views) || 0
      impressions += Number(traffic.impressions) || 0
    }
    pageToken = data.next_page_token || ''
    if (!pageToken || !intervals.length) break
    await sleep(80)
  }
  return { views, impressions }
}

async function fillMissingLiveImpressions(accessToken, shopCipher, lives) {
  for (const live of lives || []) {
    const traffic = live.traffic || live.traffic_performance || {}
    if (pickLiveNumber(traffic.impressions, traffic.live_impressions) > 0) continue
    const id = String(live.id || live.live_id || '').trim()
    if (!id) continue
    try {
      const totals = await sumLiveMinuteTraffic(accessToken, shopCipher, id)
      if (totals.impressions > 0) {
        live.traffic = {
          ...traffic,
          impressions: totals.impressions,
          views: pickLiveNumber(traffic.views, totals.views),
        }
      }
    } catch (error) {
      console.warn(`TikTok live impressions ${id}: ${error.message}`)
    }
    await sleep(80)
  }
  return lives
}

async function fetchShopLiveWindow(accessToken, shopCipher, chunkStart, chunkEnd, accountType) {
  const lives = await paginateShopLiveSessions(
    accessToken,
    shopCipher,
    chunkStart,
    chunkEnd,
    accountType,
    '202509',
  )
  try {
    const detailed = await paginateShopLiveSessions(
      accessToken,
      shopCipher,
      chunkStart,
      chunkEnd,
      accountType,
      '202609',
    )
    mergeLiveTraffic(lives, detailed)
  } catch (error) {
    console.warn(`TikTok Shop live traffic ${accountType} ${chunkStart}–${chunkEnd}: ${error.message}`)
  }
  await fillMissingLiveImpressions(accessToken, shopCipher, lives)
  return lives
}

export async function fetchTiktokShopLiveOverview({ dateStart, dateEnd } = {}) {
  const start = String(dateStart || '').slice(0, 10)
  const end = String(dateEnd || '').slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end) || end < start) {
    throw new Error('Rentang tanggal Dashboard Live tidak valid.')
  }
  const supabase = getSupabaseAdmin()
  const connection = await ensureTiktokToken(supabase, await loadTiktokConnection(supabase))
  if (!connection?.access_token || !connection.client_id) {
    throw new Error('TikTok Shop belum terhubung.')
  }
  const endDateExclusive = addIsoDays(end, 1)
  const overview = await tiktokGetShopLiveOverview({
    accessToken: connection.access_token,
    shopCipher: connection.client_id,
    startDate: start,
    endDateExclusive,
  })
  let days = []
  try {
    days = await tiktokGetShopLiveOverviewDays({
      accessToken: connection.access_token,
      shopCipher: connection.client_id,
      startDate: start,
      endDateExclusive,
    })
  } catch (error) {
    console.warn(`TikTok live overview harian: ${error.message}`)
  }
  return { ...overview, days, dateStart: start, dateEnd: end }
}

export async function fetchTiktokShopLiveMinutes({ lives } = {}) {
  const supabase = getSupabaseAdmin()
  const connection = await ensureTiktokToken(supabase, await loadTiktokConnection(supabase))
  if (!connection?.access_token || !connection.client_id) {
    throw new Error('TikTok Shop belum terhubung.')
  }
  const { liveMinuteSeries } = await import('../../tiktokShopLiveMinutes.js')
  return liveMinuteSeries({
    accessToken: connection.access_token,
    shopCipher: connection.client_id,
    lives,
  })
}

export async function syncLivestream(params = {}) {
  if (!hasTiktokShopCreds()) throw new Error('App TikTok Shop belum dikonfigurasi.')
  const supabase = getSupabaseAdmin()
  let connection = await loadTiktokConnection(supabase)
  if (!connection?.access_token) throw new Error('TikTok Shop belum di-authorize.')
  connection = await ensureTiktokToken(supabase, connection)
  const shopCipher = String(connection.client_id || '').trim()
  if (!shopCipher) throw new Error('Shop cipher TikTok belum tersedia.')

  const dateEnd = params.dateEnd || wibTodayIso()
  const dateStart = params.dateStart || addIsoDays(dateEnd, -89)
  const accountTypes = (params.accountTypes || TIKTOK_SHOP_LIVE_TYPES)
    .map((type) => String(type || '').trim().toUpperCase())
    .filter((type) => TIKTOK_SHOP_LIVE_TYPES.includes(type))
  if (!accountTypes.length) throw new Error('Tipe akun live TikTok Shop tidak valid.')

  const chunks = affiliateDateChunks(dateStart, dateEnd, TIKTOK_SHOP_LIVE_CHUNK_DAYS)
  const mapped = []
  const errors = []
  for (const accountType of accountTypes) {
    for (const chunk of chunks) {
      try {
        const lives = await fetchShopLiveWindow(
          connection.access_token,
          shopCipher,
          chunk.start,
          chunk.end,
          accountType,
        )
        for (const live of lives) mapped.push(mapTiktokShopLive(live, accountType))
      } catch (error) {
        errors.push(`${accountType} ${chunk.start}–${chunk.end}: ${error.message}`)
      }
      await sleep(250)
    }
  }

  const unique = new Map()
  for (const row of mapped) unique.set(row.marker, row)
  const { inserted, updated } = await upsertTiktokShopLives(supabase, [...unique.values()])

  const sessions = unique.size
  const official = [...unique.values()].filter((row) => row.accountType === 'OFFICIAL_ACCOUNTS').length
  const marketing = sessions - official
  const liveNow = [...unique.values()].filter((row) => row.ongoing).length
  const gmv = [...unique.values()].reduce((sum, row) => sum + (Number(row.payload.gmv) || 0), 0)

  return {
    success: true,
    platform: TIKTOK_SHOP_LIVE_PLATFORM,
    dateStart,
    dateEnd,
    sessions,
    official,
    marketing,
    liveNow,
    inserted,
    updated,
    gmv: Math.round(gmv),
    errors,
    message: errors.length
      ? `${sessions} sesi TikTok Shop Live (${inserted} baru, ${updated} diperbarui). ${errors.length} jendela gagal.`
      : `${sessions} sesi TikTok Shop Live (${inserted} baru, ${updated} diperbarui) · Official ${official} · Marketing ${marketing}`,
  }
}

let liveNowCache = null
let liveNowPending = null

export function fetchTiktokShopLiveNow(params = {}) {
  const fresh = params.fresh === true
  if (!fresh && liveNowCache && Date.now() - liveNowCache.at < 20_000) {
    return Promise.resolve(liveNowCache.data)
  }
  if (!fresh && liveNowPending) return liveNowPending
  liveNowPending = loadTiktokShopLiveNow(params)
    .then((data) => {
      liveNowCache = { at: Date.now(), data }
      return data
    })
    .finally(() => {
      liveNowPending = null
    })
  return liveNowPending
}

async function loadTiktokShopLiveNow(params = {}) {
  if (!hasTiktokShopCreds()) throw new Error('App TikTok Shop belum dikonfigurasi.')
  const supabase = getSupabaseAdmin()
  let connection = await loadTiktokConnection(supabase)
  if (!connection?.access_token) throw new Error('TikTok Shop belum di-authorize.')
  connection = await ensureTiktokToken(supabase, connection)
  const shopCipher = String(connection.client_id || '').trim()
  if (!shopCipher) throw new Error('Shop cipher TikTok belum tersedia.')

  const lookbackDays = Math.min(8, Math.max(4, Number(params.lookbackDays) || 7))
  const dateEnd = wibTodayIso()
  const dateStart = addIsoDays(dateEnd, -(lookbackDays - 1))
  const errors = []
  const listed = await Promise.all(TIKTOK_SHOP_LIVE_TYPES.map(async (accountType) => {
    try {
      const lives = await paginateShopLiveSessions(
        connection.access_token,
        shopCipher,
        dateStart,
        dateEnd,
        accountType,
        '202509',
        { retries: 2 },
      )
      return lives.map((live) => mapTiktokShopLive(live, accountType))
    } catch (error) {
      errors.push(`${accountType}: ${error.message}`)
      return []
    }
  }))
  const mapped = listed.flat()

  const unique = new Map()
  for (const row of mapped) unique.set(row.marker, row)
  const refreshed = [...unique.values()]
  const nowSec = Math.floor(Date.now() / 1000)
  const ongoing = refreshed
    .filter((item) => item.ongoing)
    .sort((a, b) => (Number(b.payload.gmv) || 0) - (Number(a.payload.gmv) || 0))
  // Keep the open room current, and the rooms that just ended, without
  // rewriting every finished session on each preview refresh.
  const persist = refreshed.filter((item) => {
    if (item.ongoing) return true
    const end = Number(String(item.payload?.bukti_screenshot || '').split(':').pop()) || 0
    return end > 0 && nowSec - end <= 6 * 3600
  })
  if (persist.length) {
    upsertTiktokShopLives(supabase, persist).catch((error) => {
      console.warn(`Simpan live realtime: ${error.message}`)
    })
  }
  const lives = ongoing.map(serializeLiveNow)

  return {
    success: true,
    mode: 'live',
    platform: TIKTOK_SHOP_LIVE_PLATFORM,
    dateStart,
    dateEnd,
    liveNow: lives.length,
    inserted: 0,
    updated: persist.length,
    gmv: Math.round(lives.reduce((sum, row) => sum + (Number(row.gmv) || 0), 0)),
    lives,
    errors,
    updatedAt: new Date().toISOString(),
    message: lives.length
      ? `${lives.length} live sedang berjalan · GMV Rp ${Math.round(lives.reduce((sum, row) => sum + (Number(row.gmv) || 0), 0)).toLocaleString('id-ID')}`
      : 'Tidak ada live TikTok Shop yang sedang berjalan.',
  }
}

function liveChannelOf(product) {
  return product.seller_live_performance || product.live_performance || product.live || {}
}

function mapShopLiveProduct(product) {
  const live = liveChannelOf(product)
  const name = String(
    product.product_name
    || product.title
    || product.name
    || product.product?.product_name
    || product.product?.title
    || '',
  ).trim()
  const gmv = affiliateMoney(live.attributed_gmv || live.live_attributed_gmv || live.gmv)
  const qty = pickLiveNumber(live.attributed_sold_items, live.live_attributed_items_sold, live.items_sold)
  const orders = pickLiveNumber(live.attributed_orders, live.orders)
  const skuOrders = pickLiveNumber(live.attributed_sku_orders, live.sku_orders)
  if (!gmv && !qty && !skuOrders) return null
  return {
    id: String(product.id || product.product_id || name || ''),
    name: name || String(product.id || 'Produk live'),
    sku: String(product.sku_name || product.seller_sku || product.shop_sku || product.sku || '').trim(),
    qty,
    gmv,
    orders,
    skuOrders,
  }
}

function addSessionLiveProduct(map, product) {
  const sales = product.sales || product.sales_performance || {}
  const id = String(product.id || product.product_id || '').trim()
  const name = String(product.name || product.product_name || product.title || '').trim()
  const gmv = affiliateMoney(sales.direct_gmv || sales.gmv || product.direct_gmv)
  const qty = pickLiveNumber(sales.items_sold, product.items_sold)
  const skuOrders = pickLiveNumber(sales.sku_orders, sales.created_sku_orders)
  const orders = pickLiveNumber(sales.main_orders, sales.sku_orders)
  if (!id || (!gmv && !qty && !skuOrders)) return
  if (!map.has(id)) {
    map.set(id, {
      id,
      name: name || id,
      sku: '',
      qty: 0,
      gmv: 0,
      orders: 0,
      skuOrders: 0,
    })
  }
  const rec = map.get(id)
  rec.gmv += gmv
  rec.qty += qty
  rec.orders += orders
  rec.skuOrders += skuOrders
  if (name && (rec.name === rec.id || !rec.name)) rec.name = name
}

function breakdownValue(list, type, money = false) {
  const match = (list || []).find((item) => String(item?.type || '').toUpperCase() === type)
  if (!match) return 0
  return money ? affiliateMoney(match) : pickLiveNumber(match.amount, match)
}

function liveOverlapsWindows(marker, windows) {
  if (!windows?.length) return true
  const start = Number(marker?.start) || 0
  const end = Number(marker?.end) || 0
  if (start <= 0) return false
  const close = end > start ? end : start + 60
  return windows.some((window) => {
    const from = Number(window?.start) || 0
    const to = Number(window?.end) || 0
    return from > 0 && to > from && start < to && close > from
  })
}

function orderUnix(order) {
  return Number(order?.paid_time || order?.create_time) || 0
}

function inOrderWindows(unix, windows) {
  const sec = Number(unix) || 0
  if (sec <= 0 || !windows?.length) return false
  return windows.some((window) => {
    const from = Number(window?.start) || 0
    const to = Number(window?.end) || 0
    return from > 0 && to > from && sec >= from && sec < to
  })
}

function lineItemQty(item) {
  const qty = Number(item?.quantity ?? item?.sku_count)
  return Number.isFinite(qty) && qty > 0 ? qty : 1
}

function lineItemGmv(item) {
  const price = moneyAmount(item?.sale_price || item?.original_price)
  return price > 0 ? price * lineItemQty(item) : 0
}

function addWindowLiveProduct(map, item, liveIds) {
  const productId = String(item?.product_id || item?.productId || '').trim()
  const skuId = String(item?.sku_id || item?.id || '').trim()
  const id = productId || skuId
  if (!id) return
  if (liveIds?.size && !liveIds.has(id) && !(productId && liveIds.has(productId))) return
  const qty = lineItemQty(item)
  const gmv = lineItemGmv(item)
  if (!qty && !gmv) return
  if (!map.has(id)) {
    map.set(id, {
      id,
      name: String(item.product_name || item.sku_name || item.seller_sku || id).trim() || id,
      sku: String(item.seller_sku || item.sku_name || '').trim(),
      image: firstImageUrl(item.sku_image || item.product_image || item.image),
      qty: 0,
      gmv: 0,
      orders: 0,
      skuOrders: 0,
    })
  }
  const rec = map.get(id)
  rec.qty += qty
  rec.gmv += gmv
  rec.skuOrders += 1
  rec.orders += 1
  if (!rec.image) rec.image = firstImageUrl(item.sku_image || item.product_image || item.image)
  const name = String(item.product_name || '').trim()
  if (name && (rec.name === rec.id || !rec.name)) rec.name = name
}

async function collectOrdersInWindows(accessToken, shopCipher, windows) {
  const ordersById = new Map()
  for (const window of windows || []) {
    const ge = Number(window?.start) || 0
    const lt = Number(window?.end) || 0
    if (ge <= 0 || lt <= ge) continue
    let pageToken = ''
    for (let page = 0; page < 25; page += 1) {
      const data = await tiktokSearchOrders({
        accessToken,
        shopCipher,
        createTimeGe: ge,
        createTimeLt: lt,
        pageToken,
      })
      const list = data.orders || data.order_list || data.list || []
      for (const row of list) {
        const id = String(row.id || row.order_id || '')
        if (id && !ordersById.has(id)) ordersById.set(id, row)
      }
      pageToken = data.next_page_token || data.next_page || ''
      if (!pageToken || !list.length) break
      await sleep(40)
    }
  }
  const ids = [...ordersById.keys()]
  for (let i = 0; i < ids.length; i += DETAIL_BATCH) {
    const batch = ids.slice(i, i + DETAIL_BATCH)
    try {
      const details = await tiktokGetOrderDetails({
        accessToken,
        shopCipher,
        ids: batch,
      })
      for (const order of details) {
        const id = String(order.id || order.order_id || '')
        if (id) ordersById.set(id, order)
      }
    } catch (error) {
      console.warn('Detail pesanan live', error.message)
    }
    await sleep(40)
  }
  return [...ordersById.values()]
}

function productsFromLiveOrders(orders, windows, liveIds) {
  const products = new Map()
  const skus = new Map()
  let counted = 0
  for (const order of orders || []) {
    if (!tiktokCountsAsSale(order) || isTiktokCancelled(order.status)) continue
    if (!inOrderWindows(orderUnix(order), windows)) continue
    counted += 1
    const items = Array.isArray(order.line_items) ? order.line_items : []
    for (const item of items) {
      addWindowLiveProduct(products, item, liveIds)
      const skuId = String(item?.sku_id || '').trim()
      if (!skuId) continue
      if (liveIds?.size) {
        const productId = String(item?.product_id || '').trim()
        if (productId && !liveIds.has(productId) && !liveIds.has(skuId)) continue
      }
      if (!skus.has(skuId)) {
        skus.set(skuId, {
          id: skuId,
          name: String(item.product_name || item.sku_name || skuId).trim() || skuId,
          sku: String(item.seller_sku || item.sku_name || skuId).trim(),
          variant: String(item.sku_name || '').trim(),
          image: firstImageUrl(item.sku_image || item.product_image || item.image),
          qty: 0,
          gmv: 0,
        })
      }
      const rec = skus.get(skuId)
      rec.qty += lineItemQty(item)
      rec.gmv += lineItemGmv(item)
      if (!rec.image) rec.image = firstImageUrl(item.sku_image || item.product_image || item.image)
    }
  }
  return {
    products: [...products.values()].sort((a, b) => b.gmv - a.gmv || b.qty - a.qty),
    skus: [...skus.values()].sort((a, b) => b.gmv - a.gmv || b.qty - a.qty).slice(0, 10),
    orders: counted,
  }
}

async function loadLiveIdsForRange(supabase, dateStart, dateEnd, windows = []) {
  const from = windows.length ? addIsoDays(dateStart, -4) : dateStart
  const { data, error } = await supabase
    .from('livestream')
    .select('bukti_screenshot,tanggal')
    .eq('platform', TIKTOK_SHOP_LIVE_PLATFORM)
    .gte('tanggal', from)
    .lte('tanggal', dateEnd)
    .order('tanggal', { ascending: false })
    .limit(400)
  if (error) throw new Error(`Gagal membaca sesi live: ${error.message}`)
  const ids = []
  const seen = new Set()
  for (const row of data || []) {
    const parsed = parseTiktokShopLiveMarker(row?.bukti_screenshot)
    const id = String(parsed.id || '').trim()
    if (!id || seen.has(id)) continue
    if (windows.length && !liveOverlapsWindows(parsed, windows)) continue
    seen.add(id)
    ids.push(id)
  }
  return ids
}

async function fetchLiveProductsBySession(accessToken, shopCipher, liveIds) {
  const map = new Map()
  let used = 0
  const errors = []
  for (const liveId of liveIds.slice(0, 30)) {
    try {
      const data = await tiktokGetShopLiveProductsPerformance({
        accessToken,
        shopCipher,
        liveId,
      })
      used += 1
      for (const product of data.products || data.list || []) addSessionLiveProduct(map, product)
    } catch (error) {
      errors.push(`${liveId}: ${error.message}`)
    }
    await sleep(120)
  }
  return {
    products: [...map.values()],
    sessions: used,
    errors,
  }
}

async function fetchLiveProductsByChannel(accessToken, shopCipher, dateStart, exclusive) {
  const mapped = []
  let pageToken = ''
  for (let page = 0; page < 8; page += 1) {
    const data = await tiktokGetShopProductsPerformance({
      accessToken,
      shopCipher,
      startDate: dateStart,
      endDateExclusive: exclusive,
      pageToken,
      pageSize: 100,
      productStatusFilter: 'ALL',
    })
    const list = data.products || data.list || []
    for (const product of list) {
      const row = mapShopLiveProduct(product)
      if (row) mapped.push(row)
    }
    pageToken = data.next_page_token || ''
    if (!pageToken || !list.length) break
  }
  return mapped
}

function firstImageUrl(image) {
  if (!image) return ''
  if (typeof image === 'string') return image
  const list = Array.isArray(image) ? image : [image]
  for (const item of list) {
    const url = String(
      item?.thumb_urls?.[0]
      || item?.urls?.[0]
      || item?.url
      || item?.thumb_url
      || '',
    ).trim()
    if (url) return url
  }
  return ''
}

function skuVariantLabel(sku) {
  return (sku?.sales_attributes || [])
    .map((attr) => String(attr.value_name || attr.name || '').trim())
    .filter(Boolean)
    .join(' / ')
}

function skuImageUrl(sku) {
  const fromAttr = (sku?.sales_attributes || [])
    .map((attr) => firstImageUrl(attr.sku_img || attr.sku_image))
    .find(Boolean)
  return fromAttr || firstImageUrl(sku?.sku_img || sku?.image)
}

function productPdpUrl(detail, productId) {
  const fromApi = String(detail?.product_detail_url || detail?.product_url || '').trim()
  if (fromApi) return fromApi
  const id = String(productId || detail?.id || '').trim()
  return id ? `https://www.tiktok.com/view/product/${id}?region=ID` : ''
}

function catalogFromDetail(raw) {
  const detail = raw?.product || raw || {}
  const id = String(detail.id || detail.product_id || '').trim()
  const skus = (detail.skus || []).map((sku) => {
    const skuId = String(sku.id || sku.sku_id || '').trim()
    const sellerSku = String(sku.seller_sku || sku.seller_sku_name || '').trim()
    const variant = skuVariantLabel(sku)
    return {
      id: skuId,
      sku: sellerSku,
      variant,
      name: variant || sellerSku || skuId,
      image: skuImageUrl(sku),
    }
  })
  const sellerSkus = [...new Set(skus.map((item) => item.sku).filter(Boolean))]
  return {
    id,
    name: String(detail.title || detail.name || detail.product_name || '').trim(),
    image: firstImageUrl(detail.main_images || detail.images || detail.main_image),
    pdpUrl: productPdpUrl(detail, id),
    skuLabel: sellerSkus.length <= 2
      ? sellerSkus.join(' · ')
      : `${sellerSkus[0]} +${sellerSkus.length - 1} SKU`,
    sellerSkus,
    skus,
  }
}

async function loadProductCatalog(accessToken, shopCipher, productIds) {
  const catalog = new Map()
  const ids = [...new Set((productIds || []).map((id) => String(id || '').trim()).filter(Boolean))]
  for (let i = 0; i < ids.length; i += 4) {
    const batch = ids.slice(i, i + 4)
    const rows = await Promise.all(batch.map(async (id) => {
      try {
        const detail = await tiktokGetProduct({ accessToken, shopCipher, productId: id })
        return catalogFromDetail(detail)
      } catch {
        return { id, pdpUrl: productPdpUrl({}, id) }
      }
    }))
    for (const row of rows) {
      if (row?.id) catalog.set(String(row.id), row)
    }
    if (i + 4 < ids.length) await sleep(120)
  }
  return catalog
}

function applyProductCatalog(products, catalog) {
  return (products || []).map((row) => {
    const cat = catalog.get(String(row.id))
    if (!cat) {
      return {
        ...row,
        pdpUrl: row.pdpUrl || productPdpUrl({}, row.id),
      }
    }
    return {
      ...row,
      name: cat.name || row.name,
      sku: cat.skuLabel || row.sku,
      image: cat.image || row.image || '',
      pdpUrl: cat.pdpUrl || row.pdpUrl,
      sellerSkus: cat.sellerSkus || [],
    }
  })
}

async function fetchLiveSkus(accessToken, shopCipher, dateStart, exclusive, products, catalog) {
  const productIds = products.slice(0, 8).map((row) => row.id).filter(Boolean)
  if (!productIds.length) return []
  let pageToken = ''
  const skuRows = []
  for (let page = 0; page < 3; page += 1) {
    const data = await tiktokGetShopSkusPerformance({
      accessToken,
      shopCipher,
      startDate: dateStart,
      endDateExclusive: exclusive,
      pageToken,
      pageSize: 100,
      productIds,
    })
    skuRows.push(...(data.skus || data.list || []))
    pageToken = data.next_page_token || ''
    if (!pageToken || !(data.skus || data.list || []).length) break
  }

  const names = new Map()
  for (const cat of catalog.values()) {
    for (const sku of cat.skus || []) {
      names.set(String(sku.id), {
        sku: sku.sku,
        name: cat.name,
        variant: sku.variant,
        image: sku.image || cat.image,
        pdpUrl: cat.pdpUrl,
      })
    }
  }

  const mapped = []
  for (const sku of skuRows.slice(0, 10)) {
    const skuId = String(sku.id || sku.sku_id || '')
    if (!skuId) continue
    let gmv = 0
    let qty = 0
    try {
      const detail = await tiktokGetShopSkuPerformanceDetail({
        accessToken,
        shopCipher,
        skuId,
        startDate: dateStart,
        endDateExclusive: exclusive,
      })
      const interval = detail.performance?.intervals?.[0] || detail.intervals?.[0] || {}
      gmv = breakdownValue(interval.gmv_breakdown, 'LIVE', true)
      qty = breakdownValue(interval.items_sold_breakdown, 'LIVE')
      await sleep(80)
    } catch {
      continue
    }
    if (!gmv && !qty) continue
    const meta = names.get(skuId) || {}
    mapped.push({
      id: skuId,
      name: meta.name || `SKU ${skuId}`,
      sku: meta.sku || skuId,
      variant: meta.variant || '',
      image: meta.image || '',
      pdpUrl: meta.pdpUrl || '',
      qty,
      gmv,
    })
  }
  return mapped.sort((a, b) => b.gmv - a.gmv || b.qty - a.qty).slice(0, 10)
}

async function sumTiktokShopOmzet(supabase, dateStart, dateEnd) {
  const { data, error } = await supabase
    .from('penjualan_harian')
    .select('omzet')
    .eq('channel', TIKTOK_CHANNEL)
    .eq('source', TIKTOK_SOURCE)
    .gte('tanggal', dateStart)
    .lte('tanggal', dateEnd)
  if (error) throw new Error(`Gagal membaca omzet TikTok Shop: ${error.message}`)
  return (data || []).reduce((sum, row) => sum + (Number(row.omzet) || 0), 0)
}

function withTakeRate(row, shopOmzet) {
  const gmv = Number(row.gmv) || 0
  return {
    ...row,
    takeRate: shopOmzet > 0 ? Number(((gmv / shopOmzet) * 100).toFixed(2)) : null,
  }
}

export async function fetchLiveTopProducts(params = {}) {
  if (!hasTiktokShopCreds()) throw new Error('App TikTok Shop belum dikonfigurasi.')
  const supabase = getSupabaseAdmin()
  let connection = await loadTiktokConnection(supabase)
  if (!connection?.access_token) throw new Error('TikTok Shop belum di-authorize.')
  connection = await ensureTiktokToken(supabase, connection)
  const shopCipher = String(connection.client_id || '').trim()
  if (!shopCipher) throw new Error('Shop cipher TikTok belum tersedia.')

  const dateEnd = params.dateEnd || wibTodayIso()
  const dateStart = params.dateStart || addIsoDays(dateEnd, -29)
  const exclusive = addIsoDays(dateEnd, 1)

  const windows = Array.isArray(params.windows) ? params.windows.filter((item) => Number(item?.start) > 0 && Number(item?.end) > Number(item.start)) : []
  let source = 'seller_live'
  let sessions = 0
  let mapped = []
  let windowSkus = []
  let windowOrders = 0
  if (windows.length) {
    const liveIds = await loadLiveIdsForRange(supabase, dateStart, dateEnd, windows)
    const fromSessions = liveIds.length
      ? await fetchLiveProductsBySession(connection.access_token, shopCipher, liveIds)
      : { products: [], sessions: 0, errors: [] }
    sessions = fromSessions.sessions
    const liveProductIds = new Set(
      (fromSessions.products || []).map((row) => String(row.id || '').trim()).filter(Boolean),
    )
    const orders = await collectOrdersInWindows(
      connection.access_token,
      shopCipher,
      windows,
    )
    const fromOrders = productsFromLiveOrders(orders, windows, liveProductIds.size ? liveProductIds : null)
    windowOrders = fromOrders.orders
    if (fromOrders.products.length) {
      mapped = fromOrders.products
      windowSkus = fromOrders.skus
      source = 'live_orders'
    } else {
      mapped = fromSessions.products
      source = mapped.length ? 'live_session' : 'live_orders'
    }
  } else {
    mapped = await fetchLiveProductsByChannel(
      connection.access_token,
      shopCipher,
      dateStart,
      exclusive,
    )
    if (!mapped.length) {
      const liveIds = await loadLiveIdsForRange(supabase, dateStart, dateEnd)
      const fromSessions = liveIds.length
        ? await fetchLiveProductsBySession(connection.access_token, shopCipher, liveIds)
        : { products: [], sessions: 0, errors: [] }
      mapped = fromSessions.products
      sessions = fromSessions.sessions
      if (mapped.length) source = 'live_session'
    }
  }

  let products = mapped
    .sort((a, b) => b.gmv - a.gmv || b.qty - a.qty)
    .slice(0, 15)
  const catalog = await loadProductCatalog(
    connection.access_token,
    shopCipher,
    products.map((row) => row.id),
  )
  products = applyProductCatalog(products, catalog)

  let skus = windowSkus
  if (!skus.length && source !== 'live_orders') {
    try {
      skus = await fetchLiveSkus(
        connection.access_token,
        shopCipher,
        dateStart,
        exclusive,
        products,
        catalog,
      )
    } catch {
      skus = []
    }
  } else {
    skus = applyProductCatalog(skus, catalog)
  }

  let shopOmzet = 0
  try {
    shopOmzet = await sumTiktokShopOmzet(supabase, dateStart, dateEnd)
  } catch (error) {
    console.warn(`Omzet TikTok Shop untuk take rate: ${error.message}`)
  }
  products = products.map((row) => withTakeRate(row, shopOmzet))
  skus = skus.map((row) => withTakeRate(row, shopOmzet))

  return {
    products,
    skus,
    shopOmzet,
    dateStart,
    dateEnd,
    source,
    sessions,
    message: products.length
      ? source === 'live_orders'
        ? `${products.length} produk dari ${windowOrders} pesanan di jam sesi live`
        : source === 'live_session'
          ? `${products.length} produk terjual di live Seller Center · ${sessions} sesi`
          : `${products.length} produk LIVE attributed sesuai Seller Center`
      : windows.length
        ? 'Belum ada pesanan produk di jam sesi live yang dipilih.'
        : 'Belum ada produk yang terjual melalui live pada periode ini.',
  }
}

/**
 * Best-selling products for the whole shop, all channels combined, from
 * TikTok Shop product analytics (`total_performance`). Read-only: nothing is
 * written to penjualan_harian and no sync state changes.
 */
export async function fetchShopTopProducts(params = {}) {
  if (!hasTiktokShopCreds()) throw new Error('App TikTok Shop belum dikonfigurasi.')
  const supabase = getSupabaseAdmin()
  let connection = await loadTiktokConnection(supabase)
  if (!connection?.access_token) throw new Error('TikTok Shop belum di-authorize.')
  connection = await ensureTiktokToken(supabase, connection)
  const shopCipher = String(connection.client_id || '').trim()
  if (!shopCipher) throw new Error('Shop cipher TikTok belum tersedia.')

  const dateEnd = params.dateEnd || wibTodayIso()
  const dateStart = params.dateStart || addIsoDays(dateEnd, -29)
  const limit = Math.min(Math.max(Number(params.limit) || 10, 1), 50)

  const data = await tiktokGetShopProductsPerformance({
    accessToken: connection.access_token,
    shopCipher,
    startDate: dateStart,
    endDateExclusive: addIsoDays(dateEnd, 1),
    pageSize: limit,
    sortField: 'items_sold',
    productStatusFilter: 'ALL',
  })

  const ranked = (data.products || data.list || [])
    .map((product) => {
      const total = product.total_performance || {}
      const id = String(product.id || product.product_id || '').trim()
      return {
        id,
        name: id ? `Produk ${id}` : 'Produk',
        sku: '',
        qty: pickLiveNumber(total.items_sold),
        orders: pickLiveNumber(total.orders),
        gmv: affiliateMoney(total.gmv),
      }
    })
    .filter((row) => row.id && row.qty > 0)
    .sort((a, b) => b.qty - a.qty || b.gmv - a.gmv)
    .slice(0, limit)

  const catalog = await loadProductCatalog(
    connection.access_token,
    shopCipher,
    ranked.map((row) => row.id),
  )

  return {
    products: applyProductCatalog(ranked, catalog),
    dateStart,
    dateEnd,
    latestAvailableDate: String(data.latest_available_date || ''),
  }
}
