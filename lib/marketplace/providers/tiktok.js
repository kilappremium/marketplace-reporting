/**
 * TikTok Shop marketplace provider.
 * Orders only → penjualan_harian (channel=TikTok, source=tiktok_shop_api).
 */
import { createClient } from '@supabase/supabase-js'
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
  tiktokOrderAmount,
  tiktokItemCount,
  isTiktokCancelled,
  wibDateFromUnix,
  sleep,
} from '../tiktokShop.js'

const BRAND = 'Kilap Premium'
const CHUNK_DAYS = 7
const DETAIL_BATCH = 50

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
    source: TIKTOK_SOURCE,
  }
}

function finalizeDaily(row) {
  const masuk = Number(row.pesanan_masuk) || 0
  const batal = Number(row.pesanan_batal) || 0
  row.cancel_rate = masuk > 0 ? Number(((batal / masuk) * 100).toFixed(2)) : 0
  row.aov_order = masuk - batal > 0
    ? Number((row.omzet / (masuk - batal)).toFixed(0))
    : 0
  return row
}

function addIsoDays(iso, days) {
  const date = new Date(`${iso}T00:00:00+07:00`)
  date.setDate(date.getDate() + days)
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(date)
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

async function collectOrders(accessToken, shopCipher, dateStart, dateEnd) {
  const ordersById = new Map()
  let cursor = dateStart
  while (cursor <= dateEnd) {
    const windowEnd = addIsoDays(cursor, CHUNK_DAYS - 1)
    const chunkEnd = windowEnd < dateEnd ? windowEnd : dateEnd
    let pageToken = ''
    const ids = []
    for (let page = 0; page < 40; page += 1) {
      const data = await tiktokSearchOrders({
        accessToken,
        shopCipher,
        createTimeGe: jakartaUnix(cursor, false),
        createTimeLt: jakartaUnix(chunkEnd, true) + 1,
        pageToken,
      })
      const list = data.orders || data.order_list || data.list || []
      for (const row of list) {
        const id = String(row.id || row.order_id || '')
        if (!id) continue
        ids.push(id)
        if (!ordersById.has(id)) ordersById.set(id, row)
      }
      pageToken = data.next_page_token || data.next_page || ''
      if (!pageToken || !list.length) break
      await sleep(80)
    }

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
        console.warn('TikTok order detail fallback', error.message)
      }
      await sleep(80)
    }
    cursor = addIsoDays(chunkEnd, 1)
  }
  return [...ordersById.values()]
}

async function saveDailyRows(supabase, rows) {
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
      source: TIKTOK_SOURCE,
    }
    const { data: existing, error: findError } = await supabase
      .from('penjualan_harian')
      .select('id')
      .eq('tanggal', row.tanggal)
      .eq('channel', TIKTOK_CHANNEL)
      .eq('source', TIKTOK_SOURCE)
      .limit(1)
    if (findError) throw new Error(`Gagal membaca penjualan_harian: ${findError.message}`)
    if (existing?.[0]?.id) {
      const { error } = await supabase.from('penjualan_harian').update(metrics).eq('id', existing[0].id)
      if (error) throw new Error(`Gagal update penjualan_harian: ${error.message}`)
      updated += 1
    } else if (row.pesanan_masuk > 0 || row.omzet > 0) {
      const { error } = await supabase.from('penjualan_harian').insert({
        tanggal: row.tanggal,
        channel: TIKTOK_CHANNEL,
        ...metrics,
      })
      if (error) throw new Error(`Gagal insert penjualan_harian: ${error.message}`)
      inserted += 1
    }
  }
  return { inserted, updated }
}

export async function sync(params = {}) {
  if (!hasTiktokShopCreds()) {
    throw new Error('App TikTok Shop belum dikonfigurasi.')
  }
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

  const dateEnd = params.dateEnd || wibTodayIso()
  const dateStart = params.dateStart || addIsoDays(dateEnd, -29)
  const orders = await collectOrders(
    connection.access_token,
    connection.client_id,
    dateStart,
    dateEnd,
  )

  const byDay = {}
  for (const order of orders) {
    const tanggal = wibDateFromUnix(order.create_time)
    if (!tanggal || tanggal < dateStart || tanggal > dateEnd) continue
    if (!byDay[tanggal]) {
      byDay[tanggal] = emptyDaily(tanggal, connection.shop_id, connection.shop_name)
    }
    const row = byDay[tanggal]
    row.pesanan_masuk += 1
    if (isTiktokCancelled(order.status)) row.pesanan_batal += 1
    row.omzet += tiktokOrderAmount(order)
    row.jumlah_produk_terjual += tiktokItemCount(order)
  }

  const dates = Object.keys(byDay).sort()
  const daily = dates.map((tanggal) => finalizeDaily(byDay[tanggal]))
  const saved = await saveDailyRows(supabase, daily)
  await supabase
    .from('marketplace_connections')
    .update({ last_sync_at: new Date().toISOString(), last_error: null })
    .eq('id', connection.id)

  return {
    success: true,
    dateStart,
    dateEnd,
    orders: orders.length,
    days: daily.length,
    inserted: saved.inserted,
    updated: saved.updated,
    shop_id: connection.shop_id,
  }
}
