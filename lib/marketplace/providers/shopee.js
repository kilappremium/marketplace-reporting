/**
 * Shopee provider.
 * Existing Shopee routes (app/api/shopee-auth, app/api/shopee-callback) are untouched.
 */
import crypto from 'crypto'
import { createClient } from '@supabase/supabase-js'
import { loadScDailyLock } from '../scDailyLock.js'
import { adsProdukRatiosForDate, loadAdsProdukLock } from '../adsProdukLock.js'
import { adsTokoRatiosForDate, loadAdsTokoLock } from '../adsTokoLock.js'
import {
  SELLER_CENTRE_ORDER_FILTERS,
  sourceForSellerCentreFilter,
} from '../sellerCentreFilters.js'
import {
  adsConnectionShopId,
  amsConnectionShopId,
  credsForConnection,
  getAdsPartnerCreds,
  getAmsPartnerCreds,
  getLivePartnerCreds,
  getShopPartnerCreds,
  hasAdsPartnerCreds,
  hasAmsPartnerCreds,
  hasLivePartnerCreds,
  isLiveConnection,
  liveConnectionShopId,
  realShopId,
} from '../shopeePartner.js'
import { shopeeVideoWatchUrl } from '../../shopeeVideo.js'
import { mergeBuyerIndex, readBuyerIndex, rememberBuyer, writeBuyerIndex } from '../buyerIndex.js'
import { insertChunks, loadByDates, pickDailyId, updateByIds } from '../bulkWrite.js'
import {
  amsApiEarliestStart,
  archiveMonthKey,
  listArchiveMonths,
  loadCompositionArchive,
  loadListArchive,
  saveCompositionArchive,
  saveListArchive,
} from '../../ams/archive.js'
import {
  listDbArchiveMonths,
  loadListFromDb,
  saveListToDb,
  upsertAffiliatePaidRows,
} from '../../ams/archiveDb.js'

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

export async function saveAdsShopConnection({
  shop_id,
  access_token,
  refresh_token,
  expire_in,
} = {}) {
  const { partnerId } = getAdsPartnerCreds()
  const realId = realShopId(shop_id)

  if (!realId) {
    throw new Error('shop_id is required to save the Shopee Ads connection.')
  }
  if (!access_token || !refresh_token) {
    throw new Error('Shopee Ads response missing access_token or refresh_token.')
  }

  const expireIn = Number(expire_in) || 0
  const tokenExpiredAt = expireIn > 0
    ? new Date(Date.now() + expireIn * 1000).toISOString()
    : null

  const supabase = getSupabaseAdmin()
  const { data: savedData, error } = await supabase
    .from('marketplace_connections')
    .upsert(
      {
        marketplace: 'shopee',
        shop_id: adsConnectionShopId(realId),
        shop_name: `Shopee Ads ${realId}`,
        partner_id: String(partnerId),
        access_token,
        refresh_token,
        token_expired_at: tokenExpiredAt,
        status: 'active',
        last_error: null,
      },
      {
        onConflict: 'marketplace,shop_id',
      }
    )
    .select()

  if (error) {
    throw new Error(`Failed to save Shopee Ads connection: ${error.message}`)
  }

  return {
    success: true,
    connected: true,
    shop_id: realId,
    partner_id: String(partnerId),
    savedData,
  }
}

export async function getAdsConnectionStatus() {
  const adsPartnerId = process.env.SHOPEE_ADS_PARTNER_ID || ''
  const status = {
    ads_partner_id: adsPartnerId || null,
    has_partner_key: Boolean(process.env.SHOPEE_ADS_PARTNER_KEY),
    connected: false,
    shop_id: null,
    last_sync_at: null,
  }

  if (!adsPartnerId) return status

  try {
    const supabase = getSupabaseAdmin()
    const connection = await loadAdsConnection(supabase)
    if (!connection) return status
    return {
      ...status,
      connected: Boolean(connection.access_token),
      shop_id: realShopId(connection),
      last_sync_at: connection.last_sync_at || null,
    }
  } catch {
    return status
  }
}

export async function saveAmsShopConnection({
  shop_id,
  access_token,
  refresh_token,
  expire_in,
} = {}) {
  const { partnerId } = getAmsPartnerCreds()
  const realId = realShopId(shop_id)

  if (!realId) {
    throw new Error('shop_id is required to save the Shopee Affiliate connection.')
  }
  if (!access_token || !refresh_token) {
    throw new Error('Shopee Affiliate response missing access_token or refresh_token.')
  }

  const expireIn = Number(expire_in) || 0
  const tokenExpiredAt = expireIn > 0
    ? new Date(Date.now() + expireIn * 1000).toISOString()
    : null

  const supabase = getSupabaseAdmin()
  const { data: savedData, error } = await supabase
    .from('marketplace_connections')
    .upsert(
      {
        marketplace: 'shopee',
        shop_id: amsConnectionShopId(realId),
        shop_name: `Shopee Affiliate ${realId}`,
        partner_id: String(partnerId),
        access_token,
        refresh_token,
        token_expired_at: tokenExpiredAt,
        status: 'active',
        last_error: null,
      },
      {
        onConflict: 'marketplace,shop_id',
      }
    )
    .select()

  if (error) {
    throw new Error(`Failed to save Shopee Affiliate connection: ${error.message}`)
  }

  return {
    success: true,
    connected: true,
    shop_id: realId,
    partner_id: String(partnerId),
    savedData,
  }
}

export async function getAmsConnectionStatus() {
  const amsPartnerId = process.env.SHOPEE_AMS_PARTNER_ID || ''
  const status = {
    ams_partner_id: amsPartnerId || null,
    has_partner_key: Boolean(process.env.SHOPEE_AMS_PARTNER_KEY),
    connected: false,
    shop_id: null,
    last_sync_at: null,
  }

  if (!amsPartnerId) return status

  try {
    const supabase = getSupabaseAdmin()
    const connection = await loadAmsConnection(supabase)
    if (!connection) return status
    return {
      ...status,
      connected: Boolean(connection.access_token),
      shop_id: realShopId(connection),
      last_sync_at: connection.last_sync_at || null,
    }
  } catch {
    return status
  }
}

export async function saveLiveShopConnection({
  shop_id,
  user_id,
  access_token,
  refresh_token,
  expire_in,
} = {}) {
  const { partnerId } = getLivePartnerCreds()
  const realId = realShopId(shop_id)
  const userId = String(user_id || '').trim()

  if (!realId) {
    throw new Error('shop_id is required to save the Shopee Livestream connection.')
  }
  if (!access_token || !refresh_token) {
    throw new Error('Shopee Livestream response missing access_token or refresh_token.')
  }

  const expireIn = Number(expire_in) || 0
  const tokenExpiredAt = expireIn > 0
    ? new Date(Date.now() + expireIn * 1000).toISOString()
    : null

  const supabase = getSupabaseAdmin()
  const { data: savedData, error } = await supabase
    .from('marketplace_connections')
    .upsert(
      {
        marketplace: 'shopee',
        shop_id: liveConnectionShopId(realId),
        shop_name: `Shopee Live ${realId}`,
        partner_id: String(partnerId),
        client_id: userId || null,
        access_token,
        refresh_token,
        token_expired_at: tokenExpiredAt,
        status: 'active',
        last_error: null,
      },
      {
        onConflict: 'marketplace,shop_id',
      }
    )
    .select()

  if (error) {
    throw new Error(`Failed to save Shopee Livestream connection: ${error.message}`)
  }

  return {
    success: true,
    connected: true,
    shop_id: realId,
    user_id: userId || null,
    partner_id: String(partnerId),
    savedData,
  }
}

export async function getLiveConnectionStatus() {
  const livePartnerId = process.env.SHOPEE_LIVE_PARTNER_ID || ''
  const status = {
    live_partner_id: livePartnerId || null,
    has_partner_key: Boolean(process.env.SHOPEE_LIVE_PARTNER_KEY),
    connected: false,
    shop_id: null,
    user_id: null,
    last_sync_at: null,
  }

  if (!livePartnerId) return status

  try {
    const supabase = getSupabaseAdmin()
    const { data: connections, error } = await supabase
      .from('marketplace_connections')
      .select(CONNECTION_SELECT)
      .eq('marketplace', 'shopee')
      .eq('status', 'active')
      .like('shop_id', 'live:%')
      .limit(1)

    if (error) throw new Error(error.message)
    const connection = connections?.[0]
    if (!connection) return status
    return {
      ...status,
      connected: Boolean(connection.access_token),
      shop_id: realShopId(connection),
      user_id: connection.client_id || null,
      last_sync_at: connection.last_sync_at || null,
    }
  } catch {
    return status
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
    .not('shop_id', 'like', 'ads:%')
    .not('shop_id', 'like', 'live:%')
    .not('shop_id', 'like', 'ams:%')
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
const ORDER_DETAIL_FIELDS = [
  'total_amount',
  'item_list',
  'pay_time',
  'update_time',
  'invoice_data',
  'payment_method',
  'actual_shipping_fee',
  'estimated_shipping_fee',
  'pickup_done_time',
  'buyer_user_id',
  'buyer_username',
  'package_list',
].join(',')
const ESCROW_DETAIL_PATH = '/api/v2/payment/get_escrow_detail'
const ESCROW_DETAIL_BATCH_PATH = '/api/v2/payment/get_escrow_detail_batch'
const TOKEN_REFRESH_PATH = '/api/v2/auth/access_token/get'

const UPDATE_TIME_OVERLAP_SECONDS = 15 * 60
const RECONCILE_DAYS = 1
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
const ADS_TIMEOUT_MS = 60000
const ADS_RETRY_ATTEMPTS = 4
const ADS_DAILY_PATH = '/api/v2/ads/get_all_cpc_ads_daily_performance'
const ADS_MAX_RANGE_DAYS = 30
const ADS_HOURLY_LOOKBACK_DAYS = 13
const ADS_KAMPANYE_PRODUK = 'Iklan Produk'
const ADS_KAMPANYE_TOKO = 'Iklan Toko'
const ADS_KAMPANYE_LIVE = 'Iklan Live'
const CONNECTION_SELECT =
  'id, shop_id, shop_name, brand, partner_id, client_id, access_token, refresh_token, token_expired_at, last_sync_at'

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

const SELLER_CENTRE_FILTERS = SELLER_CENTRE_ORDER_FILTERS

export function getSellerCentreDate(order, filterId = 'siap_dikirim') {
  if (!order) return null

  if (filterId === 'dibuat') {
    return getCreateDate(order)
  }

  if (filterId === 'dibayar' || filterId === 'siap_dibayar') {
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
  const take = (key) => parts.reduce((sum, part) => sum + (Number(part?.[key]) || 0), 0)
  return {
    impresi: Math.max(0, shop.impresi - take('impresi')),
    klik: Math.max(0, shop.klik - take('klik')),
    biaya: Math.max(0, shop.biaya - take('biaya')),
    omzet: Math.max(0, shop.omzet - take('omzet')),
    pesanan: Math.max(0, shop.pesananDirect - take('pesanan')),
    produk: Math.max(0, shop.produk - take('produk')),
    atc: 0,
  }
}

function metricsFromAdsRow(row) {
  if (!row) return null
  return {
    impresi: Number(row.impresi) || 0,
    klik: Number(row.klik) || 0,
    biaya: Number(row.biaya_iklan) || 0,
    omzet: Number(row.omzet) || 0,
    pesanan: Number(row.pesanan) || 0,
    produk: Number(row.produk_terjual) || 0,
    atc: Number(row.atc) || 0,
  }
}

function adsMetricsNonZero(metrics) {
  if (!metrics) return false
  return (
    roundMetric(metrics.impresi) > 0 ||
    roundMetric(metrics.klik) > 0 ||
    roundMetric(metrics.biaya) > 0 ||
    roundMetric(metrics.omzet) > 0 ||
    roundMetric(metrics.pesanan) > 0 ||
    roundMetric(metrics.produk) > 0 ||
    roundMetric(metrics.atc) > 0
  )
}

function capAdsMetrics(desired, ceiling) {
  return {
    impresi: Math.min(roundMetric(desired?.impresi), roundMetric(ceiling?.impresi)),
    klik: Math.min(roundMetric(desired?.klik), roundMetric(ceiling?.klik)),
    biaya: Math.min(roundMetric(desired?.biaya), roundMetric(ceiling?.biaya)),
    omzet: Math.min(roundMetric(desired?.omzet), roundMetric(ceiling?.omzet)),
    pesanan: Math.min(roundMetric(desired?.pesanan), roundMetric(ceiling?.pesanan)),
    produk: Math.min(roundMetric(desired?.produk), roundMetric(ceiling?.produk)),
    atc: Math.min(roundMetric(desired?.atc), roundMetric(ceiling?.atc)),
  }
}

function tokoMetricsFromShop(shop, tanggal, remainder) {
  const tokoRatios = adsTokoRatiosForDate(tanggal)
  if (!tokoRatios) return remainder
  return capAdsMetrics(scaleAdsMetrics(shop, tokoRatios), remainder)
}

function maybeLiveRow(tanggal, metrics) {
  if (!adsMetricsNonZero(metrics)) return null
  return buildAdsRow(tanggal, ADS_KAMPANYE_LIVE, metrics)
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

function rebuildTokoFromRemainder(rows, shopByDate, monthKeys) {
  const allowed = monthKeys instanceof Set ? monthKeys : null
  for (let i = 0; i < rows.length; i += 1) {
    if (rows[i].nama_kampanye !== ADS_KAMPANYE_TOKO) continue
    const tanggal = rows[i].tanggal
    if (allowed && !allowed.has(String(tanggal).slice(0, 7))) continue
    const shop = shopByDate.get(tanggal)
    if (!shop) continue
    const produk = metricsFromAdsRow(
      rows.find((row) => row.tanggal === tanggal && row.nama_kampanye === ADS_KAMPANYE_PRODUK)
    )
    const live = metricsFromAdsRow(
      rows.find((row) => row.tanggal === tanggal && row.nama_kampanye === ADS_KAMPANYE_LIVE)
    )
    const remainder = remainderAdsMetrics(shop, produk, live)
    const tokoMetrics = adsMetricsNonZero(live)
      ? remainder
      : tokoMetricsFromShop(shop, tanggal, remainder)
    rows[i] = buildAdsRow(tanggal, ADS_KAMPANYE_TOKO, tokoMetrics)
  }
}

function applyLiveSplit(rows, shopByDate) {
  const dates = [...new Set(rows.map((row) => row.tanggal).filter(Boolean))]
  for (const tanggal of dates) {
    const shop = shopByDate.get(tanggal)
    if (!shop) continue
    const produk = metricsFromAdsRow(
      rows.find((row) => row.tanggal === tanggal && row.nama_kampanye === ADS_KAMPANYE_PRODUK)
    )
    const tokoIndex = rows.findIndex(
      (row) => row.tanggal === tanggal && row.nama_kampanye === ADS_KAMPANYE_TOKO
    )
    const liveIndex = rows.findIndex(
      (row) => row.tanggal === tanggal && row.nama_kampanye === ADS_KAMPANYE_LIVE
    )
    const liveMetrics = liveIndex >= 0 ? metricsFromAdsRow(rows[liveIndex]) : null

    if (adsMetricsNonZero(liveMetrics)) {
      if (tokoIndex >= 0) {
        rows[tokoIndex] = buildAdsRow(
          tanggal,
          ADS_KAMPANYE_TOKO,
          remainderAdsMetrics(shop, produk, liveMetrics)
        )
      }
      continue
    }

    const tokoMetrics = tokoIndex >= 0 ? metricsFromAdsRow(rows[tokoIndex]) : null
    const leftover = remainderAdsMetrics(shop, produk, tokoMetrics)
    if (
      roundMetric(leftover.biaya) <= 0 &&
      roundMetric(leftover.omzet) <= 0 &&
      roundMetric(leftover.pesanan) <= 0
    ) {
      continue
    }
    const liveRow = maybeLiveRow(tanggal, leftover)
    if (!liveRow) continue
    if (liveIndex >= 0) rows[liveIndex] = liveRow
    else rows.push(liveRow)
  }
  return rows
}

function reconcileLockedAdsMonths(rows, shopApiByDate = shopTotalsByDate(rows)) {
  const produkLock = loadAdsProdukLock()
  const tokoLock = loadAdsTokoLock()
  const monthKeys = [...new Set(rows.map((row) => String(row.tanggal).slice(0, 7)))]
  const produkLockedMonths = new Set()

  for (const monthKey of monthKeys) {
    if (!hasCompleteMonth(rows, monthKey)) continue
    if (!produkLock.months?.[monthKey]?.produk) continue
    reconcileLockedCampaignMonth(rows, ADS_KAMPANYE_PRODUK, monthKey, produkLock.months[monthKey].produk)
    produkLockedMonths.add(monthKey)
  }

  rebuildTokoFromRemainder(rows, shopApiByDate, produkLockedMonths)

  for (const monthKey of monthKeys) {
    if (!hasCompleteMonth(rows, monthKey)) continue
    reconcileLockedCampaignMonth(rows, ADS_KAMPANYE_TOKO, monthKey, tokoLock.months?.[monthKey]?.toko)
  }

  applyLiveSplit(rows, shopApiByDate)
  return rows
}

function shopMetricsFromDailyRow(row) {
  return {
    impresi: roundMetric(row?.impression),
    klik: roundMetric(row?.clicks),
    biaya: roundMetric(row?.expense),
    omzet: roundMetric(row?.broad_gmv),
    pesananDirect: roundMetric(row?.direct_order),
    pesananBroad: roundMetric(row?.broad_order),
    produk: roundMetric(row?.broad_item_sold),
    produkDirect: roundMetric(row?.direct_item_sold),
  }
}

function mapAdsDailyRows(row, liveByDate = new Map()) {
  const tanggal = shopeeAdsDateToIso(row?.date)
  if (!tanggal || tanggal < adsApiEarliestIso()) return []

  const shop = shopMetricsFromDailyRow(row)

  const produkRatios = adsProdukRatiosForDate(tanggal)
  const produkMetrics = produkRatios
    ? scaleAdsMetrics(shop, produkRatios)
    : { ...shop, pesanan: shop.pesananDirect, atc: 0 }
  const existingLive = liveByDate.get(tanggal)
  const remainderAfterProduk = remainderAdsMetrics(shop, produkMetrics, existingLive)
  const tokoMetrics = adsMetricsNonZero(existingLive)
    ? remainderAfterProduk
    : tokoMetricsFromShop(shop, tanggal, remainderAfterProduk)

  return [
    buildAdsRow(tanggal, ADS_KAMPANYE_PRODUK, produkMetrics),
    buildAdsRow(tanggal, ADS_KAMPANYE_TOKO, tokoMetrics),
    maybeLiveRow(tanggal, existingLive),
  ].filter(Boolean)
}

async function loadLiveAdsByDate(supabase, dateStart, dateEnd) {
  const map = new Map()
  const { data, error } = await supabase
    .from('ads_shopee')
    .select('tanggal,impresi,klik,biaya_iklan,omzet,pesanan,produk_terjual,atc')
    .eq('nama_kampanye', ADS_KAMPANYE_LIVE)
    .gte('tanggal', dateStart)
    .lte('tanggal', dateEnd)

  if (error) {
    throw new Error(`Failed to load Iklan Live: ${error.message}`)
  }

  for (const row of data || []) {
    const metrics = metricsFromAdsRow(row)
    if (adsMetricsNonZero(metrics)) map.set(row.tanggal, metrics)
  }
  return map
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

  const updates = []
  const inserts = []
  for (const row of valid) {
    const id = existingMap.get(`${row.tanggal}|${row.nama_kampanye}`)
    if (id) updates.push({ id, fields: row })
    else inserts.push(row)
  }
  await updateByIds(supabase, 'ads_shopee', updates, 'Failed to update ads_shopee')
  await insertChunks(supabase, 'ads_shopee', inserts, 'Failed to insert ads_shopee')
  return { upserted: inserts.length + updates.length, inserted: inserts.length, updated: updates.length }
}

async function applyAdsToPenjualanHarian(supabase, adsRows) {
  const dates = [...new Set(adsRows.map((row) => row.tanggal).filter(Boolean))]
  if (!dates.length) return { dates: 0, updated: 0 }

  const dayRows = await loadByDates(supabase, 'ads_shopee', 'tanggal,omzet,biaya_iklan,pesanan', { dates })
  const totals = new Map()
  for (const row of dayRows) {
    const current = totals.get(row.tanggal) || { omzet_ads: 0, biaya_ads: 0, pesanan_ads: 0 }
    current.omzet_ads += Number(row.omzet) || 0
    current.biaya_ads += Number(row.biaya_iklan) || 0
    current.pesanan_ads += Number(row.pesanan) || 0
    totals.set(row.tanggal, current)
  }

  const daily = await loadByDates(supabase, 'penjualan_harian', 'id,tanggal', {
    channel: 'Shopee',
    source: 'shopee_api',
    dates,
  })
  const updates = daily.map((row) => ({
    id: row.id,
    fields: totals.get(row.tanggal) || { omzet_ads: 0, biaya_ads: 0, pesanan_ads: 0 },
  }))
  await updateByIds(supabase, 'penjualan_harian', updates, 'Failed to update penjualan_harian ads')
  return { dates: dates.length, updated: updates.length }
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

function buildShopSign(path, accessToken, shopId, partnerCreds) {
  const creds = partnerCreds || getShopPartnerCreds()
  const PARTNER_ID  = creds.partnerId
  const PARTNER_KEY = creds.partnerKey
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

async function shopeeShopRequest(path, accessToken, shopId, {
  extraParams = {},
  method = 'GET',
  body,
  timeoutMs = API_TIMEOUT_MS,
  partnerCreds,
} = {}) {
  const { PARTNER_ID, timestamp, sign } = buildShopSign(path, accessToken, shopId, partnerCreds)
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
  const timeout = setTimeout(() => controller.abort(), timeoutMs)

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

async function shopeeShopGet(path, accessToken, shopId, extraParams = {}, options = {}) {
  return shopeeShopRequest(path, accessToken, shopId, { extraParams, ...options })
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function isRetryableAdsError(message) {
  return /timeout|abort|freq_limit|too many|invalid_acceess_token|invalid_access_token|error_auth|error_server|internal error|503|502|429/i.test(
    String(message || '')
  )
}

async function ensureShopToken(supabase, connection) {
  const latest = await loadActiveConnection(supabase, connection.id)
  if (!isTokenExpired(latest.token_expired_at)) return latest
  return refreshConnectionToken(supabase, latest)
}

async function fetchAdsDailyRange(connection, shopId, chunk, supabase) {
  let current = connection
  let lastError = null

  for (let attempt = 1; attempt <= ADS_RETRY_ATTEMPTS; attempt++) {
    try {
      current = await ensureShopToken(supabase, current)
      return await shopeeShopGet(
        ADS_DAILY_PATH,
        current.access_token,
        shopId,
        {
          start_date: isoToShopeeAdsDate(chunk.start),
          end_date: isoToShopeeAdsDate(chunk.end),
        },
        {
          timeoutMs: ADS_TIMEOUT_MS,
          partnerCreds: credsForConnection(current),
        }
      )
    } catch (error) {
      lastError = error
      const message = error?.message || ''
      if (/date_too_old|error_date_too_old/i.test(message)) {
        throw error
      }
      if (!isRetryableAdsError(message) || attempt === ADS_RETRY_ATTEMPTS) {
        throw error
      }
      if (/invalid_acc|error_auth/i.test(message)) {
        try {
          current = await refreshConnectionToken(supabase, current)
        } catch (refreshError) {
          current = await loadActiveConnection(supabase, current.id)
          if (refreshError && !current.access_token) throw refreshError
        }
      }
      console.warn('ADS retry', { attempt, chunk, message })
      await sleep(1500 * attempt)
    }
  }

  throw lastError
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
  const { partnerId: PARTNER_ID, partnerKey: PARTNER_KEY } = credsForConnection(connection)
  const shop_id = realShopId(connection)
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
        body: JSON.stringify((() => {
          const payload = {
            refresh_token,
            partner_id: Number(PARTNER_ID),
          }
          const liveUserId = isLiveConnection(connection)
            ? String(connection.client_id || '').trim()
            : ''
          if (liveUserId) payload.user_id = Number(liveUserId)
          else payload.shop_id = Number(shop_id)
          return payload
        })()),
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

  if (data.response && typeof data.response === 'object') {
    data = { ...data, ...data.response }
  }

  if (!data.access_token || !data.refresh_token) {
    throw new Error('Shopee refresh response missing access_token or refresh_token.')
  }

  const expireIn = Number(data.expire_in) || 0
  const tokenExpiredAt = expireIn > 0
    ? new Date(Date.now() + expireIn * 1000).toISOString()
    : null

  const tokenPatch = {
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    token_expired_at: tokenExpiredAt,
    last_error: null,
  }
  const returnedUser = data.user_id || data.user_id_list?.[0]
  if (returnedUser && isLiveConnection(connection)) {
    tokenPatch.client_id = String(returnedUser)
  }

  const { data: updated, error } = await supabase
    .from('marketplace_connections')
    .update(tokenPatch)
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
      response_optional_fields: ORDER_DETAIL_FIELDS,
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

function rememberShopeeBuyers(rows) {
  const index = mergeBuyerIndex('shopee', readBuyerIndex('shopee'))
  let changed = false
  for (const row of rows || []) {
    const buyerId = row?.raw?.buyer_user_id || row?.buyer_user_id
    if (!buyerId) continue
    if (rememberBuyer(index, buyerId, {
      pay: getSellerCentreDate(row, 'siap_dibayar'),
      ship: getSellerCentreDate(row, 'siap_dikirim'),
    })) changed = true
  }
  if (changed) writeBuyerIndex('shopee', index)
  return index
}

export async function backfillShopeeCustomerIndex({
  dateStart = '2026-01-01',
  dateEnd,
} = {}) {
  const supabase = getSupabaseAdmin()
  let connection = await loadActiveConnection(supabase)
  connection = await ensureShopToken(supabase, connection)
  const shopId = String(connection.shop_id)
  const end = dateEnd || wibTodayIso()
  const index = mergeBuyerIndex('shopee', readBuyerIndex('shopee'))
  let fetched = 0
  let updated = 0
  let cursor = dateStart

  while (cursor <= end) {
    const rows = []
    let from = 0
    while (true) {
      const { data, error } = await supabase
        .from('shopee_orders')
        .select('order_sn, order_status, is_cancelled, payment_method, create_date, pay_date, create_time, pay_time, update_time, raw')
        .eq('shop_id', shopId)
        .eq('create_date', cursor)
        .order('order_sn', { ascending: true })
        .range(from, from + 999)
      if (error) throw new Error(error.message)
      rows.push(...(data || []))
      if (!data || data.length < 1000) break
      from += 1000
    }

    const missing = rows.filter((row) => !row.raw?.buyer_user_id)
    if (cursor.endsWith('-01')) {
      connection = await ensureShopToken(supabase, connection)
    }
    if (missing.length) {
      const orderSns = missing.map((row) => row.order_sn)
      let details
      try {
        details = await fetchOrderDetails(connection.access_token, shopId, orderSns)
      } catch (error) {
        if (!/access_token|invalid_acceess_token|error_auth/i.test(error.message || '')) throw error
        const previousToken = connection.access_token
        connection = await ensureShopToken(supabase, connection)
        if (connection.access_token === previousToken) {
          connection = await refreshConnectionToken(supabase, connection)
        }
        details = await fetchOrderDetails(connection.access_token, shopId, orderSns)
      }
      fetched += details.length
      const bySn = new Map(details.filter((order) => order.order_sn).map((order) => [order.order_sn, order]))
      const pending = []
      for (const row of missing) {
        const apiOrder = bySn.get(row.order_sn)
        if (!apiOrder) continue
        row.raw = { ...(row.raw || {}), ...apiOrder }
        pending.push(row)
      }
      for (let i = 0; i < pending.length; i += 12) {
        const slice = pending.slice(i, i + 12)
        await Promise.all(slice.map(async (row) => {
          const { error } = await supabase
            .from('shopee_orders')
            .update({ raw: row.raw })
            .eq('shop_id', shopId)
            .eq('order_sn', row.order_sn)
          if (error) throw new Error(`Gagal simpan buyer ${row.order_sn}: ${error.message}`)
        }))
        updated += slice.length
      }
    }

    for (const row of rows) {
      const buyerId = row.raw?.buyer_user_id
      if (!buyerId) continue
      rememberBuyer(index, buyerId, {
        pay: getSellerCentreDate(row, 'siap_dibayar'),
        ship: getSellerCentreDate(row, 'siap_dikirim'),
      })
    }
    writeBuyerIndex('shopee', index)
    if (cursor.endsWith('-01') || cursor === end) {
      console.log(`Shopee buyer index ${cursor} · ${Object.keys(index.buyers).length} pembeli · fetch ${fetched}`)
    }
    cursor = addIsoDays(cursor, 1)
  }

  index.ready = dateStart <= '2026-01-01'
  writeBuyerIndex('shopee', index)
  return {
    ready: index.ready,
    buyers: Object.keys(index.buyers).length,
    fetched,
    updated,
    dateStart,
    dateEnd: end,
  }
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
  let skippedZeroInserts = 0
  let skippedLocked = 0
  const lockedDates = loadScDailyLock().dates
  const pending = []

  for (const row of rows) {
    if ((row.source || 'shopee_api') === 'shopee_api' && lockedDates.has(row.tanggal)) {
      skippedLocked += 1
      continue
    }
    pending.push(row)
  }

  const existing = await loadByDates(supabase, 'penjualan_harian', 'id,tanggal,brand,source', {
    channel: 'Shopee',
    dates: pending.map((row) => row.tanggal),
  })
  const updates = []
  const inserts = []
  const usedIds = new Set()

  for (const row of pending) {
    const source = row.source || 'shopee_api'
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
      source,
    }
    const targetId = pickDailyId(existing, {
      tanggal: row.tanggal,
      source,
      brand: row.brand,
      allowLegacyNullBrand: source === 'shopee_api' && Boolean(row.brand),
    })
    if (targetId && !usedIds.has(targetId)) {
      usedIds.add(targetId)
      updates.push({ id: targetId, fields: metrics })
      continue
    }
    if (isZeroDailyRow(row)) {
      skippedZeroInserts += 1
      continue
    }
    inserts.push({
      tanggal: row.tanggal,
      channel: 'Shopee',
      source,
      ...metrics,
    })
  }

  await updateByIds(supabase, 'penjualan_harian', updates, 'Failed to update penjualan_harian')
  await insertChunks(supabase, 'penjualan_harian', inserts, 'Failed to insert penjualan_harian')
  return {
    updatedRows: updates.length,
    insertedRows: inserts.length,
    skippedZeroInserts,
    skippedLocked,
  }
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

async function loadAdsConnection(supabase, connectionId) {
  let query = supabase
    .from('marketplace_connections')
    .select(CONNECTION_SELECT)
    .eq('marketplace', 'shopee')
    .eq('status', 'active')

  if (connectionId) {
    query = query.eq('id', connectionId)
  } else {
    query = query.like('shop_id', 'ads:%')
  }

  const { data: connections, error } = await query.limit(1)
  if (error) {
    throw new Error(`Failed to load Shopee Ads connection: ${error.message}`)
  }

  const connection = connections?.[0]
  if (!connection) return null
  if (connectionId && !String(connection.shop_id || '').startsWith('ads:')) {
    return null
  }
  return connection
}

async function loadAmsConnection(supabase, connectionId) {
  let query = supabase
    .from('marketplace_connections')
    .select(CONNECTION_SELECT)
    .eq('marketplace', 'shopee')
    .eq('status', 'active')

  if (connectionId) {
    query = query.eq('id', connectionId)
  } else {
    query = query.like('shop_id', 'ams:%')
  }

  const { data: connections, error } = await query.limit(1)
  if (error) {
    throw new Error(`Failed to load Shopee Affiliate connection: ${error.message}`)
  }

  const connection = connections?.[0]
  if (!connection) return null
  if (connectionId && !String(connection.shop_id || '').startsWith('ams:')) {
    return null
  }
  return connection
}

async function loadLiveConnection(supabase, connectionId) {
  let query = supabase
    .from('marketplace_connections')
    .select(CONNECTION_SELECT)
    .eq('marketplace', 'shopee')
    .eq('status', 'active')

  if (connectionId) {
    query = query.eq('id', connectionId)
  } else {
    query = query.like('shop_id', 'live:%')
  }

  const { data: connections, error } = await query.limit(1)
  if (error) {
    throw new Error(`Failed to load Shopee Live connection: ${error.message}`)
  }

  const connection = connections?.[0]
  if (!connection) return null
  if (connectionId && !String(connection.shop_id || '').startsWith('live:')) {
    return null
  }
  return connection
}

async function loadActiveConnection(supabase, connectionId) {
  let query = supabase
    .from('marketplace_connections')
    .select(CONNECTION_SELECT)
    .eq('marketplace', 'shopee')
    .eq('status', 'active')

  if (connectionId) {
    query = query.eq('id', connectionId)
  } else {
    query = query.not('shop_id', 'like', 'ads:%').not('shop_id', 'like', 'live:%').not('shop_id', 'like', 'ams:%')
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
    const incrementalSet = new Set(incrementalSns)
    const previousRows = await loadExistingOrderDates(supabase, shopId, orderSns)
    const previousBySn = new Map(previousRows.map((row) => [row.order_sn, row]))
    const detailSns = orderSns.filter((sn) => incrementalSet.has(sn) || !previousBySn.has(sn))
    const orderDetails = detailSns.length
      ? await fetchOrderDetails(connection.access_token, shopId, detailSns)
      : []

    console.log(
      'TOTAL ORDERS',
      orderDetails.length,
      'listed',
      orderSns.length,
      'skipped',
      orderSns.length - detailSns.length
    )

    const mappedRows = orderDetails
      .filter((order) => order.order_sn)
      .map((order) => mapOrderRow(order, connection, syncedAt))

    const escrowSns = mappedRows
      .map((row) => row.order_sn)
      .filter((sn) => {
        if (incrementalSet.has(sn)) return true
        const previous = Number(previousBySn.get(sn)?.sales_amount)
        return !Number.isFinite(previous)
      })
    const escrow = escrowSns.length
      ? await fetchEscrowDetailMap(
          connection.access_token,
          shopId,
          escrowSns
        )
      : { map: new Map(), ok: 0, failed: 0 }
    const sales = mappedRows.length
      ? applySellerCentreSalesAmounts(mappedRows, escrow.map, previousRows)
      : { filled: 0, reused: 0, missing: 0 }

    const touchedPrevious = previousRows.filter((row) => incrementalSet.has(row.order_sn))
    const affectedDates = collectAffectedDates([...touchedPrevious, ...mappedRows])
    const upserted = await upsertOrders(supabase, mappedRows)
    rememberShopeeBuyers(mappedRows)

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
  const supabase = getSupabaseAdmin()
  let connection = null
  let adsApp = false

  if (params.connectionId) {
    connection = await loadAdsConnection(supabase, params.connectionId)
    adsApp = Boolean(connection)
    if (!connection) {
      connection = await loadActiveConnection(supabase, params.connectionId)
    }
  } else if (hasAdsPartnerCreds()) {
    connection = await loadAdsConnection(supabase)
    adsApp = Boolean(connection)
    if (!connection) {
      connection = await loadActiveConnection(supabase)
    }
  } else {
    connection = await loadActiveConnection(supabase, params.connectionId)
  }

  connection = await ensureShopToken(supabase, connection)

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

  const shopId = realShopId(connection)
  const liveByDate = await loadLiveAdsByDate(supabase, dateStart, dateEnd)
  const chunks = chunkIsoDateRanges(dateStart, dateEnd, ADS_MAX_RANGE_DAYS)
  const mapped = []
  const shopApiByDate = new Map()

  const earliest = adsApiEarliestIso()
  for (const chunk of chunks) {
    let range = chunk
    if (range.end < earliest) {
      console.warn('ADS skip range older than 6 months', chunk)
      continue
    }
    if (range.start < earliest) {
      range = { start: earliest, end: range.end }
      console.warn('ADS clip range to 6-month window', { ...chunk, clipped: range.start })
    }

    let data
    try {
      data = await fetchAdsDailyRange(connection, shopId, range, supabase)
    } catch (error) {
      const message = error?.message || ''
      if (/date_too_old|error_date_too_old/i.test(message)) {
        console.warn('ADS skip range older than 6 months', range)
        continue
      }
      throw error
    }
    const list = Array.isArray(data.response) ? data.response : []
    for (const row of list) {
      const dailyRows = mapAdsDailyRows(row, liveByDate)
      const tanggal = dailyRows[0]?.tanggal
      if (tanggal) shopApiByDate.set(tanggal, shopMetricsFromDailyRow(row))
      mapped.push(...dailyRows)
    }
  }

  reconcileLockedAdsMonths(mapped, shopApiByDate)

  const saved = await upsertAdsShopee(supabase, mapped)
  await supabase.from('ads_shopee').delete().eq('nama_kampanye', 'Iklan Lainnya')
  const penjualan = await applyAdsToPenjualanHarian(supabase, mapped)

  const lastSyncAt = new Date().toISOString()
  await markConnectionSuccess(supabase, connection.id, lastSyncAt)

  console.log('ADS SYNC COMPLETE', {
    dateStart,
    dateEnd,
    days: mapped.length,
    upserted: saved.upserted,
    ads_app: adsApp,
  })

  return {
    success: true,
    shop_id: shopId,
    ads_app: adsApp,
    dateStart,
    dateEnd,
    days: mapped.length,
    upserted: saved.upserted,
    inserted: saved.inserted,
    updated: saved.updated,
    penjualan_harian_dates: penjualan.dates,
    last_sync_at: lastSyncAt,
  }
}

const AMS_MARKER_PATH = '/api/v2/ams/get_performance_data_update_time'
const AMS_SHOP_PATH = '/api/v2/ams/get_shop_performance'
const AMS_AFFILIATE_PATH = '/api/v2/ams/get_affiliate_performance'
const AMS_PRODUCT_PATH = '/api/v2/ams/get_product_performance'
const AMS_CONTENT_PATH = '/api/v2/ams/get_content_performance'
const AMS_CONVERSION_PATH = '/api/v2/ams/get_conversion_report'
const ITEM_BASE_PATH = '/api/v2/product/get_item_base_info'

function isoToAmsDate(iso) {
  return String(iso || '').replace(/-/g, '')
}

function parseAmsNumber(value) {
  if (value == null || value === '' || value === '--') return 0
  const n = Number(String(value).replace(/,/g, ''))
  return Number.isFinite(n) ? n : 0
}

function lastDayOfIsoMonth(monthKey) {
  const [year, month] = String(monthKey).split('-').map(Number)
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10)
}

function amsDayLookbackStart(lastIso) {
  return amsApiEarliestStart(lastIso)
}

const AMS_SHOP_PARTNER = '__ams_shop__'
const AMS_DASHBOARD_CHANNELS = ['LiveStreaming', 'ShopeeVideo', 'SocialMedia', 'MetaAds']

function isAmsMetaAdsChannel(channel) {
  return channel === 'MetaAds'
}

function normalizeAmsDashboardChannel(channel) {
  return AMS_DASHBOARD_CHANNELS.includes(channel) ? channel : 'AllChannel'
}

function isAmsInvalidChannelError(error) {
  return /invalid channel/i.test(error?.message || '')
}

function mapAmsShopMetrics(payload) {
  const sales = parseAmsNumber(payload?.sales)
  const commission = parseAmsNumber(payload?.est_commission)
  const apiRoi = payload?.roi != null && payload?.roi !== '' && payload?.roi !== '--'
    ? parseAmsNumber(payload.roi)
    : null
  return {
    sales,
    commission,
    orders: parseAmsNumber(payload?.orders),
    items: parseAmsNumber(payload?.gross_item_sold || payload?.items_sold),
    clicks: parseAmsNumber(payload?.clicks),
    buyers: parseAmsNumber(payload?.total_buyers),
    newBuyers: parseAmsNumber(payload?.new_buyers),
    roi: apiRoi != null ? apiRoi : (commission > 0 ? sales / commission : 0),
  }
}

async function amsGet(connection, shopId, path, extra, supabase) {
  let current = connection
  let lastError = null
  for (let attempt = 1; attempt <= ADS_RETRY_ATTEMPTS; attempt += 1) {
    try {
      current = await ensureShopToken(supabase, current)
      const data = await shopeeShopGet(path, current.access_token, shopId, extra, {
        timeoutMs: ADS_TIMEOUT_MS,
        partnerCreds: credsForConnection(current),
      })
      return { connection: current, data }
    } catch (error) {
      lastError = error
      const message = error?.message || ''
      if (/invalid time range|invalid period/i.test(message)) throw error
      if (!isRetryableAdsError(message) || attempt === ADS_RETRY_ATTEMPTS) throw error
      await sleep(800 * attempt)
    }
  }
  throw lastError
}

async function applyAmsToPenjualanHarian(supabase, tanggal, metrics) {
  const roi = metrics.commission > 0 ? Number((metrics.sales / metrics.commission).toFixed(2)) : 0
  const affiliateCols = {
    omzet_affiliate: metrics.sales,
    biaya_affiliate: metrics.commission,
    pesanan_affiliate: metrics.orders,
    roi_affiliate: roi,
  }
  const sources = [...new Set(SELLER_CENTRE_ORDER_FILTERS.map((item) => item.source))]
  for (const source of sources) {
    const { error } = await supabase
      .from('penjualan_harian')
      .update(affiliateCols)
      .eq('tanggal', tanggal)
      .eq('channel', 'Shopee')
      .eq('source', source)
    if (error) {
      throw new Error(`Failed to update penjualan_harian affiliate: ${error.message}`)
    }
  }
}

async function upsertAmsDailySnapshot(supabase, tanggal, metrics) {
  const payload = {
    tanggal,
    nama_partner: AMS_SHOP_PARTNER,
    platform: 'shopee',
    gmv: metrics.sales,
    cost: metrics.commission,
    komisi_shopee: metrics.commission,
    items_sold: metrics.items,
    conv_rate: metrics.orders,
    impresi: metrics.clicks,
    reach: metrics.buyers,
    sample_shopee: metrics.newBuyers,
    roi: metrics.roi,
    sumber: 'api',
  }
  const { data: existing, error: loadError } = await supabase
    .from('affiliate_paid')
    .select('id,sumber')
    .eq('tanggal', tanggal)
    .eq('nama_partner', AMS_SHOP_PARTNER)
    .eq('platform', 'shopee')
    .limit(1)
  if (loadError) throw new Error(`Failed to load AMS daily snapshot: ${loadError.message}`)
  if (existing?.[0]?.id) {
    if (existing[0].sumber === 'manual' || existing[0].sumber === 'import') return
    const { error } = await supabase.from('affiliate_paid').update({ ...payload, sumber: 'api' }).eq('id', existing[0].id)
    if (error) throw new Error(`Failed to update AMS daily snapshot: ${error.message}`)
    return
  }
  const { error } = await supabase.from('affiliate_paid').insert(payload)
  if (error) throw new Error(`Failed to insert AMS daily snapshot: ${error.message}`)
}

async function upsertAmsMonthly(supabase, monthStart, metrics) {
  const { data: existing, error: loadError } = await supabase
    .from('affiliate_monthly')
    .select('id, gmv, cost, periode')
    .eq('tanggal', monthStart)
    .limit(1)
  if (loadError) throw new Error(`Failed to load affiliate_monthly: ${loadError.message}`)

  const shopeeFields = {
    items_sold_shopee: metrics.items,
    komisi_shopee: metrics.commission,
    jumlah_making_sales: metrics.orders,
  }
  const amsOnlyFields = {
    jumlah_video: metrics.clicks,
    total_affiliate: metrics.buyers,
    affiliate_acquisition: metrics.newBuyers,
  }

  if (existing?.[0]?.id) {
    const next = existing[0].periode === 'Shopee Affiliate'
      ? { ...shopeeFields, ...amsOnlyFields }
      : shopeeFields
    const { error } = await supabase.from('affiliate_monthly').update(next).eq('id', existing[0].id)
    if (error) throw new Error(`Failed to update affiliate_monthly: ${error.message}`)
    return 'updated'
  }

  const { error } = await supabase.from('affiliate_monthly').insert({
    tanggal: monthStart,
    periode: 'Shopee Affiliate',
    gmv: metrics.sales,
    cost: metrics.commission,
    komisi_shopee: metrics.commission,
    items_sold_shopee: metrics.items,
    jumlah_making_sales: metrics.orders,
    jumlah_video: metrics.clicks,
    total_affiliate: metrics.buyers,
    affiliate_acquisition: metrics.newBuyers,
    take_rate_gmv: metrics.sales > 0 ? Number(((metrics.commission / metrics.sales) * 100).toFixed(2)) : 0,
    rate_cost_gmv: metrics.sales > 0 ? Number(((metrics.commission / metrics.sales) * 100).toFixed(2)) : 0,
  })
  if (error) throw new Error(`Failed to insert affiliate_monthly: ${error.message}`)
  return 'inserted'
}

async function upsertAmsPaidRow(supabase, tanggal, row) {
  const nama = row.affiliate_username || row.affiliate_name || String(row.affiliate_id || '')
  if (!nama) return 'skipped'
  const metrics = mapAmsShopMetrics({
    sales: row.sales,
    est_commission: row.est_commission,
    orders: row.orders,
    gross_item_sold: row.items_sold || row.gross_item_sold,
    roi: row.roi,
    clicks: row.clicks,
    total_buyers: row.total_buyers,
    new_buyers: row.new_buyers,
  })
  const payload = {
    tanggal,
    nama_partner: nama,
    platform: 'shopee',
    gmv: metrics.sales,
    cost: metrics.commission,
    items_sold: metrics.items,
    roi: metrics.roi,
    komisi_shopee: metrics.commission,
    conv_rate: metrics.orders,
    impresi: metrics.clicks,
    reach: metrics.buyers,
  }

  const { data: existing, error: loadError } = await supabase
    .from('affiliate_paid')
    .select('id')
    .eq('tanggal', tanggal)
    .eq('nama_partner', nama)
    .eq('platform', 'shopee')
    .limit(1)
  if (loadError) throw new Error(`Failed to load affiliate_paid: ${loadError.message}`)

  if (existing?.[0]?.id) {
    const { error } = await supabase.from('affiliate_paid').update(payload).eq('id', existing[0].id)
    if (error) throw new Error(`Failed to update affiliate_paid: ${error.message}`)
    return 'updated'
  }
  const { error } = await supabase.from('affiliate_paid').insert(payload)
  if (error) throw new Error(`Failed to insert affiliate_paid: ${error.message}`)
  return 'inserted'
}

async function fetchAmsAffiliatePages(connection, shopId, extra, supabase) {
  const list = []
  let page = 1
  let current = connection
  while (page <= 250) {
    const fetched = await amsGet(current, shopId, AMS_AFFILIATE_PATH, { ...extra, page_no: page, page_size: 20 }, supabase)
    current = fetched.connection
    const body = fetched.data?.response || {}
    const chunk = Array.isArray(body.list) ? body.list : []
    list.push(...chunk)
    if (!body.has_more) break
    page += 1
    await sleep(180)
  }
  return { connection: current, list }
}

async function archiveAmsMonthLists(connection, shopId, supabase, monthStart, monthEnd, options = {}) {
  const orderType = options.orderType || 'ConfirmedOrder'
  const monthKey = archiveMonthKey(monthStart)
  const extra = {
    period_type: 'Month',
    start_date: isoToAmsDate(monthStart),
    end_date: isoToAmsDate(monthEnd),
    order_type: orderType,
    channel: 'AllChannel',
  }
  let current = connection
  const result = { affiliates: 0, products: 0, content: 0 }

  try {
    const affiliates = await fetchAmsAffiliatePages(current, shopId, extra, supabase)
    current = affiliates.connection
    saveListArchive({ month: monthKey, type: 'affiliate', orderType, list: affiliates.list })
    await saveListToDb(supabase, { month: monthKey, type: 'affiliate', orderType, list: affiliates.list })
    await upsertAffiliatePaidRows(supabase, monthStart, affiliates.list)
    result.affiliates = affiliates.list.length
  } catch (error) {
    if (!/invalid time range|invalid period|error_rate_limit|too many/i.test(error.message || '')) throw error
  }
  await sleep(400)

  if (!options.shopOnly) {
    try {
      const products = await fetchAmsListPages(current, shopId, AMS_PRODUCT_PATH, extra, supabase, 200)
      current = products.connection
      saveListArchive({ month: monthKey, type: 'product', orderType, list: products.list })
      await saveListToDb(supabase, { month: monthKey, type: 'product', orderType, list: products.list })
      result.products = products.list.length
    } catch (error) {
      if (!/invalid time range|invalid period|error_rate_limit|too many/i.test(error.message || '')) throw error
    }
    await sleep(400)

    for (const channel of ['ShopeeVideo', 'LiveStreaming']) {
      try {
        const content = await fetchAmsListPages(
          current,
          shopId,
          AMS_CONTENT_PATH,
          { ...extra, channel },
          supabase,
          200,
        )
        current = content.connection
        saveListArchive({
          month: monthKey,
          type: 'content',
          channel,
          orderType,
          list: content.list,
        })
        await saveListToDb(supabase, {
          month: monthKey,
          type: 'content',
          channel,
          orderType,
          list: content.list,
        })
        result.content += content.list.length
      } catch (error) {
        if (!/invalid time range|invalid period|error_rate_limit|too many/i.test(error.message || '')) throw error
      }
      await sleep(400)
    }
  }

  return { connection: current, result }
}

function paidRowToAmsAffiliate(row) {
  return {
    affiliate_name: row.nama_partner,
    affiliate_username: row.nama_partner,
    sales: row.gmv,
    est_commission: row.komisi_shopee || row.cost,
    orders: row.conv_rate,
    items_sold: row.items_sold,
    clicks: row.impresi,
    roi: row.roi,
    total_buyers: row.reach,
    new_buyers: row.sample_shopee,
  }
}

async function loadArchivedShopRange(supabase, start, end) {
  const { data: paid, error } = await supabase
    .from('affiliate_paid')
    .select('tanggal,gmv,cost,komisi_shopee,items_sold,conv_rate,impresi,reach,sample_shopee')
    .eq('platform', 'shopee')
    .eq('nama_partner', AMS_SHOP_PARTNER)
    .gte('tanggal', start)
    .lte('tanggal', end)
    .order('tanggal', { ascending: true })
  if (error) throw new Error(`Failed to load AMS archive: ${error.message}`)

  const byDate = new Map()
  for (const row of paid || []) byDate.set(row.tanggal, row)

  const missing = eachIsoDateInclusive(start, end).filter((day) => !byDate.has(day))
  if (missing.length) {
    const { data: harian, error: harianError } = await supabase
      .from('penjualan_harian')
      .select('tanggal,omzet_affiliate,biaya_affiliate,pesanan_affiliate')
      .eq('channel', 'Shopee')
      .eq('source', 'shopee_api')
      .gte('tanggal', start)
      .lte('tanggal', end)
    if (harianError) throw new Error(`Failed to load penjualan affiliate archive: ${harianError.message}`)
    for (const row of harian || []) {
      if (byDate.has(row.tanggal)) continue
      if (!(Number(row.omzet_affiliate) > 0)) continue
      byDate.set(row.tanggal, {
        tanggal: row.tanggal,
        gmv: row.omzet_affiliate,
        cost: row.biaya_affiliate,
        komisi_shopee: row.biaya_affiliate,
        conv_rate: row.pesanan_affiliate,
        items_sold: 0,
        impresi: 0,
        reach: 0,
        sample_shopee: 0,
      })
    }
  }

  const rows = [...byDate.values()]
  return {
    metrics: snapshotsToMetrics(rows),
    daily: eachIsoDateInclusive(start, end).map((tanggal) => amsDailyPoint(tanggal, byDate.get(tanggal))),
    hasData: rows.some((row) => Number(row.gmv) > 0),
  }
}

async function listShopArchiveMonths(supabase) {
  const months = new Set(listArchiveMonths())
  for (const month of await listDbArchiveMonths(supabase).catch(() => [])) months.add(month)
  const { data: paid } = await supabase
    .from('affiliate_paid')
    .select('tanggal')
    .eq('platform', 'shopee')
    .eq('nama_partner', AMS_SHOP_PARTNER)
    .order('tanggal', { ascending: true })
  for (const row of paid || []) months.add(archiveMonthKey(row.tanggal))

  const { data: partners } = await supabase
    .from('affiliate_paid')
    .select('tanggal')
    .eq('platform', 'shopee')
    .neq('nama_partner', AMS_SHOP_PARTNER)
    .gte('tanggal', '2026-01-01')
  for (const row of partners || []) months.add(archiveMonthKey(row.tanggal))

  const { data: harian } = await supabase
    .from('penjualan_harian')
    .select('tanggal,omzet_affiliate')
    .eq('channel', 'Shopee')
    .eq('source', 'shopee_api')
    .gt('omzet_affiliate', 0)
  for (const row of harian || []) months.add(archiveMonthKey(row.tanggal))

  return [...months].filter(Boolean).sort()
}

async function loadArchivedAffiliateList(supabase, monthStart) {
  const fromDb = await loadListFromDb(supabase, {
    month: monthStart,
    type: 'affiliate',
    channel: 'AllChannel',
    orderType: 'ConfirmedOrder',
  }).catch(() => [])
  if (fromDb.length) return fromDb
  const file = loadListArchive({ month: monthStart, type: 'affiliate' })
  if (file?.list?.length) return file.list
  const { data, error } = await supabase
    .from('affiliate_paid')
    .select('nama_partner,gmv,cost,komisi_shopee,conv_rate,items_sold,impresi,roi,reach,sample_shopee')
    .eq('platform', 'shopee')
    .eq('tanggal', monthStart)
    .neq('nama_partner', AMS_SHOP_PARTNER)
    .order('gmv', { ascending: false })
  if (error) throw new Error(`Failed to load affiliate archive: ${error.message}`)
  return (data || []).map(paidRowToAmsAffiliate)
}

async function loadArchivedTypedList({ supabase, type, monthStart, channel, orderType }) {
  const fromDb = await loadListFromDb(supabase, {
    month: monthStart,
    type,
    channel: type === 'content' ? channel : 'AllChannel',
    orderType,
  }).catch(() => [])
  if (fromDb.length) return fromDb
  if (type === 'affiliate') return loadArchivedAffiliateList(supabase, monthStart)
  const file = loadListArchive({
    month: monthStart,
    type,
    channel: type === 'content' ? channel : 'AllChannel',
    orderType,
  })
  return file?.list || []
}

async function loadArchivedComposition(supabase, monthStart, orderType) {
  const fromDb = await loadListFromDb(supabase, {
    month: monthStart,
    type: 'composition',
    orderType,
  }).catch(() => [])
  if (fromDb.length) return { composition: fromDb }
  return loadCompositionArchive(monthStart, orderType)
}

function paginateArchivedList(list, page, search, allPages) {
  let rows = list || []
  const q = String(search || '').trim().toLowerCase()
  if (q) rows = rows.filter((row) => JSON.stringify(row).toLowerCase().includes(q))
  const total = rows.length
  if (allPages) return { list: rows, total, hasMore: false }
  const start = (Math.max(1, Number(page) || 1) - 1) * 20
  return {
    list: rows.slice(start, start + 20),
    total,
    hasMore: start + 20 < total,
  }
}

export async function syncAffiliate(params = {}) {
  if (!hasAmsPartnerCreds()) {
    throw new Error('App Affiliate belum dikonfigurasi. Isi SHOPEE_AMS_PARTNER_ID dan Partner Key.')
  }
  AMS_LIST_RANGE_CACHE.clear()

  const supabase = getSupabaseAdmin()
  let connection = await loadAmsConnection(supabase, params.connectionId)
  if (!connection) {
    throw new Error('App Affiliate belum di-authorize. Buka /shopee-ams-auth lalu login akun Seller Centre.')
  }

  connection = await ensureShopToken(supabase, connection)
  const shopId = realShopId(connection)

  const marker = await amsGet(connection, shopId, AMS_MARKER_PATH, { marker_type: 'AmsMarker' }, supabase)
  connection = marker.connection
  const lastReport = String(marker.data?.response?.last_report_date || wibTodayIso()).slice(0, 10)
  const requestedEnd = params.dateEnd && params.dateEnd < lastReport ? params.dateEnd : lastReport
  const earliestDay = amsApiEarliestStart(lastReport)
  const requestedStart = params.dateStart && params.dateStart > earliestDay ? params.dateStart : earliestDay
  const dateStart = requestedStart > requestedEnd ? requestedEnd : requestedStart

  const dayDates = eachIsoDateInclusive(dateStart, requestedEnd)
  let dailyOk = 0
  let dailySkip = 0

  if (!params.skipDaily) {
    const queue = dayDates.slice()
    const workers = Array.from({ length: Math.min(3, queue.length) }, async () => {
      while (queue.length) {
        const tanggal = queue.shift()
        try {
          const fetched = await amsGet(connection, shopId, AMS_SHOP_PATH, {
            period_type: 'Day',
            start_date: isoToAmsDate(tanggal),
            end_date: isoToAmsDate(tanggal),
            order_type: 'ConfirmedOrder',
            channel: 'AllChannel',
          }, supabase)
          connection = fetched.connection
          const metrics = mapAmsShopMetrics(fetched.data?.response)
          await applyAmsToPenjualanHarian(supabase, tanggal, metrics)
          await upsertAmsDailySnapshot(supabase, tanggal, metrics)
          dailyOk += 1
        } catch (error) {
          const message = error?.message || ''
          if (/invalid time range|invalid period/i.test(message)) {
            dailySkip += 1
            continue
          }
          if (/error_rate_limit|too many/i.test(message)) {
            await sleep(4000)
            dailySkip += 1
            continue
          }
          throw error
        }
      }
    })
    await Promise.all(workers)
  }

  const monthKeys = [...new Set(dayDates.map((d) => d.slice(0, 7)))]
  const apiEarliestMonth = earliestDay.slice(0, 7)
  if (params.includeHistory !== false) {
    const lastMonth = lastReport.slice(0, 7)
    let cursor = apiEarliestMonth
    while (cursor <= lastMonth) {
      if (!monthKeys.includes(cursor)) monthKeys.push(cursor)
      const [year, month] = cursor.split('-').map(Number)
      const next = new Date(Date.UTC(year, month, 1))
      cursor = next.toISOString().slice(0, 7)
    }
  }
  const uniqueMonths = [...new Set(monthKeys)].filter((monthKey) => monthKey >= apiEarliestMonth).sort()

  let monthlyOk = 0
  let archivedLists = 0
  for (const monthKey of uniqueMonths) {
    const monthStart = `${monthKey}-01`
    let monthEnd = lastDayOfIsoMonth(monthKey)
    if (monthKey === lastReport.slice(0, 7) && lastReport < monthEnd) monthEnd = lastReport
    try {
      const fetched = await amsGet(connection, shopId, AMS_SHOP_PATH, {
        period_type: 'Month',
        start_date: isoToAmsDate(monthStart),
        end_date: isoToAmsDate(monthEnd),
        order_type: 'ConfirmedOrder',
        channel: 'AllChannel',
      }, supabase)
      connection = fetched.connection
      await upsertAmsMonthly(supabase, monthStart, mapAmsShopMetrics(fetched.data?.response))
      monthlyOk += 1

      if (!params.shopOnly) {
        const composition = await Promise.all(['LiveStreaming', 'ShopeeVideo', 'SocialMedia'].map(async (channel) => {
          const label = channel === 'LiveStreaming' ? 'Shopee Live' : channel === 'ShopeeVideo' ? 'Shopee Video' : 'Media Sosial'
          try {
            const channelFetched = await fetchAmsShopMetrics(connection, shopId, supabase, {
              periodType: 'Month',
              start: monthStart,
              end: monthEnd,
              channel,
              orderType: 'ConfirmedOrder',
            })
            return { id: channel, label, sales: channelFetched.metrics.sales }
          } catch {
            return { id: channel, label, sales: 0 }
          }
        }))
        saveCompositionArchive(monthKey, composition)
        await saveListToDb(supabase, {
          month: monthKey,
          type: 'composition',
          orderType: 'ConfirmedOrder',
          composition,
        })
      }

      if (!params.metricsOnly && !params.shopOnly) {
        const archived = await archiveAmsMonthLists(
          connection,
          shopId,
          supabase,
          monthStart,
          monthEnd,
        )
        connection = archived.connection
        archivedLists += archived.result.affiliates
      }
    } catch (error) {
      const message = error?.message || ''
      if (/invalid time range|invalid period|error_api_permission/i.test(message)) continue
      if (/error_rate_limit|too many/i.test(message)) {
        await sleep(8000)
        continue
      }
      throw error
    }
    await sleep(200)
  }

  const lastSyncAt = new Date().toISOString()
  await markConnectionSuccess(supabase, connection.id, lastSyncAt)

  console.log('AMS SYNC COMPLETE', {
    dateStart,
    dateEnd: requestedEnd,
    lastReport,
    dailyOk,
    monthlyOk,
    archivedLists,
  })

  return {
    success: true,
    shop_id: shopId,
    last_report_date: lastReport,
    dateStart,
    dateEnd: requestedEnd,
    daily_synced: dailyOk,
    daily_skipped: dailySkip,
    monthly_synced: monthlyOk,
    archived_affiliates: archivedLists,
    last_sync_at: lastSyncAt,
  }
}

function emptyAmsMetrics() {
  return {
    sales: 0,
    commission: 0,
    orders: 0,
    items: 0,
    clicks: 0,
    buyers: 0,
    newBuyers: 0,
    roi: 0,
  }
}

function addAmsMetrics(left, right) {
  const next = {
    sales: (left.sales || 0) + (right.sales || 0),
    commission: (left.commission || 0) + (right.commission || 0),
    orders: (left.orders || 0) + (right.orders || 0),
    items: (left.items || 0) + (right.items || 0),
    clicks: (left.clicks || 0) + (right.clicks || 0),
    buyers: (left.buyers || 0) + (right.buyers || 0),
    newBuyers: (left.newBuyers || 0) + (right.newBuyers || 0),
    roi: 0,
  }
  next.roi = next.commission > 0 ? Number((next.sales / next.commission).toFixed(2)) : 0
  return next
}

function amsDailyPoint(tanggal, row) {
  const sales = Number(row?.gmv) || 0
  const commission = Number(row?.cost) || Number(row?.komisi_shopee) || 0
  return {
    tanggal,
    sales,
    items: Number(row?.items_sold) || 0,
    orders: Number(row?.conv_rate) || 0,
    clicks: Number(row?.impresi) || 0,
    commission,
    buyers: Number(row?.reach) || 0,
    newBuyers: Number(row?.sample_shopee) || 0,
    roi: commission > 0 ? Number((sales / commission).toFixed(2)) : (Number(row?.roi) || 0),
  }
}

function snapshotsToMetrics(rows) {
  return addAmsMetrics(emptyAmsMetrics(), {
    sales: (rows || []).reduce((a, r) => a + (Number(r.gmv) || 0), 0),
    commission: (rows || []).reduce((a, r) => a + (Number(r.cost) || Number(r.komisi_shopee) || 0), 0),
    orders: (rows || []).reduce((a, r) => a + (Number(r.conv_rate) || 0), 0),
    items: (rows || []).reduce((a, r) => a + (Number(r.items_sold) || 0), 0),
    clicks: (rows || []).reduce((a, r) => a + (Number(r.impresi) || 0), 0),
    buyers: (rows || []).reduce((a, r) => a + (Number(r.reach) || 0), 0),
    newBuyers: (rows || []).reduce((a, r) => a + (Number(r.sample_shopee) || 0), 0),
  })
}

function clampAmsIso(iso, lastReport) {
  if (!iso) return lastReport
  return iso > lastReport ? lastReport : iso
}

function resolveAmsDashboardRange({ period, dateStart, dateEnd, lastReport }) {
  const latest = lastReport
  const customEnd = dateEnd && dateEnd < latest ? dateEnd : latest

  if (period === 'today' || period === 'day') {
    const day = clampAmsIso(wibTodayIso(), latest)
    return { start: day, end: day, periodType: 'Day', label: 'Hari Ini' }
  }
  if (period === 'yesterday') {
    const today = clampAmsIso(wibTodayIso(), latest)
    const day = addIsoDays(today, -1)
    return { start: day, end: day, periodType: 'Day', label: 'Kemarin' }
  }
  if (period === '14d') {
    return { start: addIsoDays(latest, -13), end: latest, periodType: 'DayRange', label: '14 Hari Terakhir' }
  }
  if (period === 'month') {
    const monthKey = (dateStart && dateStart.length >= 7 ? dateStart : latest).slice(0, 7)
    let start = `${monthKey}-01`
    let end = lastDayOfIsoMonth(monthKey)
    if (start > latest) {
      start = `${latest.slice(0, 7)}-01`
      end = latest
    } else if (end > latest) {
      end = latest
    }
    return { start, end, periodType: 'Month', label: 'Per Bulan' }
  }
  if (period === 'custom' && dateStart) {
    const start = dateStart > customEnd ? customEnd : dateStart
    if (start === customEnd) {
      return { start, end: customEnd, periodType: 'Day', label: 'Custom' }
    }
    return { start, end: customEnd, periodType: 'DayRange', label: 'Custom' }
  }
  if (period === '30d') {
    return { start: addIsoDays(latest, -29), end: latest, periodType: 'Last30d', label: '30 Hari Terakhir' }
  }
  return { start: addIsoDays(latest, -6), end: latest, periodType: 'Last7d', label: '7 Hari Terakhir' }
}

async function fetchAmsShopMetrics(connection, shopId, supabase, params) {
  try {
    const fetched = await amsGet(connection, shopId, AMS_SHOP_PATH, {
      period_type: params.periodType,
      start_date: isoToAmsDate(params.start),
      end_date: isoToAmsDate(params.end),
      order_type: params.orderType,
      channel: params.channel,
    }, supabase)
    return {
      connection: fetched.connection,
      metrics: mapAmsShopMetrics(fetched.data?.response),
    }
  } catch (error) {
    if (isAmsMetaAdsChannel(params.channel) && isAmsInvalidChannelError(error)) {
      return { connection, metrics: emptyAmsMetrics(), unsupported: true }
    }
    throw error
  }
}

async function fetchAmsRangeMetrics(connection, shopId, supabase, range, channel, orderType, options = {}) {
  const allowDaySum = options.allowDaySum !== false
  const tryPeriod = range.periodType === 'DayRange' ? null : range.periodType
  if (tryPeriod === 'Last7d' || tryPeriod === 'Last30d' || tryPeriod === 'Day') {
    try {
      return await fetchAmsShopMetrics(connection, shopId, supabase, {
        periodType: tryPeriod,
        start: range.start,
        end: range.end,
        channel,
        orderType,
      })
    } catch (error) {
      if (!/invalid time range|invalid period/i.test(error.message || '')) throw error
    }
  }
  if (tryPeriod === 'Month') {
    try {
      return await fetchAmsShopMetrics(connection, shopId, supabase, {
        periodType: 'Month',
        start: range.start,
        end: range.end,
        channel,
        orderType,
      })
    } catch (error) {
      if (!/invalid time range|invalid period/i.test(error.message || '')) throw error
    }
  }

  if (!allowDaySum) {
    return { connection, metrics: emptyAmsMetrics() }
  }

  const dates = eachIsoDateInclusive(range.start, range.end)
  let current = connection
  let acc = emptyAmsMetrics()
  for (const tanggal of dates) {
    try {
      const fetched = await fetchAmsShopMetrics(current, shopId, supabase, {
        periodType: 'Day',
        start: tanggal,
        end: tanggal,
        channel,
        orderType,
      })
      current = fetched.connection
      if (fetched.unsupported) {
        return { connection: current, metrics: emptyAmsMetrics(), unsupported: true }
      }
      acc = addAmsMetrics(acc, fetched.metrics)
    } catch (error) {
      if (/invalid time range|invalid period/i.test(error.message || '')) continue
      throw error
    }
    await sleep(80)
  }
  return { connection: current, metrics: acc }
}

async function fetchAmsDailySales(connection, shopId, supabase, range, channel, orderType) {
  const dates = eachIsoDateInclusive(range.start, range.end)
  let current = connection
  const daily = []
  for (const tanggal of dates) {
    try {
      const fetched = await fetchAmsShopMetrics(current, shopId, supabase, {
        periodType: 'Day',
        start: tanggal,
        end: tanggal,
        channel,
        orderType,
      })
      current = fetched.connection
      daily.push({ tanggal, ...fetched.metrics })
    } catch (error) {
      if (/invalid time range|invalid period/i.test(error.message || '')) {
        daily.push({ tanggal, ...emptyAmsMetrics() })
        continue
      }
      throw error
    }
    await sleep(80)
  }
  return { connection: current, daily }
}

export async function getAmsOverview(params = {}) {
  if (!hasAmsPartnerCreds()) {
    throw new Error('App Affiliate belum dikonfigurasi.')
  }

  const supabase = getSupabaseAdmin()
  let connection = await loadAmsConnection(supabase, params.connectionId)
  if (!connection) {
    throw new Error('App Affiliate belum di-authorize. Buka /shopee-ams-auth lalu login akun Seller Centre.')
  }

  connection = await ensureShopToken(supabase, connection)
  const shopId = realShopId(connection)

  const marker = await amsGet(connection, shopId, AMS_MARKER_PATH, { marker_type: 'AmsMarker' }, supabase)
  connection = marker.connection
  const lastReport = String(marker.data?.response?.last_report_date || wibTodayIso()).slice(0, 10)
  const apiEarliest = amsApiEarliestStart(lastReport)
  const channel = normalizeAmsDashboardChannel(params.channel)
  const orderType = params.orderType === 'PlacedOrder' ? 'PlacedOrder' : 'ConfirmedOrder'
  const range = resolveAmsDashboardRange({
    period: params.period || '7d',
    dateStart: params.dateStart,
    dateEnd: params.dateEnd,
    lastReport,
  })
  const dayCount = eachIsoDateInclusive(range.start, range.end).length
  const prev = {
    start: addIsoDays(range.start, -dayCount),
    end: addIsoDays(range.start, -1),
    periodType: 'DayRange',
  }
  const useDbChart = channel === 'AllChannel' && orderType === 'ConfirmedOrder'
  const canCallApi = range.start >= apiEarliest
  const archiveMonths = await listShopArchiveMonths(supabase)

  let metrics = emptyAmsMetrics()
  let previous = emptyAmsMetrics()
  let daily = []
  let source = 'api'
  let channelSupported = true
  let composition = [
    { id: 'LiveStreaming', label: 'Shopee Live', sales: 0 },
    { id: 'ShopeeVideo', label: 'Shopee Video', sales: 0 },
    { id: 'SocialMedia', label: 'Media Sosial', sales: 0 },
  ]

  if (!canCallApi) {
    const archived = await loadArchivedShopRange(supabase, range.start, range.end)
    const prevArchived = await loadArchivedShopRange(supabase, prev.start, prev.end)
    metrics = archived.metrics
    previous = prevArchived.metrics
    daily = archived.daily
    source = archived.hasData ? 'archive' : 'archive-empty'
    const saved = range.periodType === 'Month'
      ? await loadArchivedComposition(supabase, range.start, orderType)
      : null
    if (saved?.composition?.length) composition = saved.composition
  } else {
    const currentFetched = await fetchAmsRangeMetrics(connection, shopId, supabase, range, channel, orderType)
    connection = currentFetched.connection
    metrics = currentFetched.metrics
    channelSupported = currentFetched.unsupported !== true

    if (!channelSupported) {
      previous = emptyAmsMetrics()
      daily = []
      source = 'api'
    } else if (useDbChart) {
      const archived = await loadArchivedShopRange(supabase, range.start, range.end)
      const prevArchived = await loadArchivedShopRange(supabase, prev.start, prev.end)
      previous = prevArchived.metrics
      daily = archived.daily
      if (!(Number(metrics.sales) > 0) && archived.hasData) metrics = archived.metrics
      source = 'api+db'
    } else {
      if (range.periodType === 'Day') {
        const prevDay = {
          start: prev.end,
          end: prev.end,
          periodType: 'Day',
        }
        const prevFetched = await fetchAmsRangeMetrics(connection, shopId, supabase, prevDay, channel, orderType, { allowDaySum: false })
        connection = prevFetched.connection
        previous = prevFetched.metrics
      } else if (dayCount <= 14) {
        const prevFetched = await fetchAmsRangeMetrics(connection, shopId, supabase, prev, channel, orderType)
        connection = prevFetched.connection
        previous = prevFetched.metrics
      }
      if (range.periodType === 'Day') {
        daily = [{ tanggal: range.start, ...metrics }]
      } else if (dayCount <= 31) {
        const dailyFetched = await fetchAmsDailySales(connection, shopId, supabase, range, channel, orderType)
        connection = dailyFetched.connection
        daily = dailyFetched.daily
      }
    }

    const canCompose = channel === 'AllChannel' && (range.periodType !== 'DayRange' || dayCount <= 14)
    if (canCompose) {
      composition = await Promise.all([
        { id: 'LiveStreaming', label: 'Shopee Live' },
        { id: 'ShopeeVideo', label: 'Shopee Video' },
        { id: 'SocialMedia', label: 'Media Sosial' },
      ].map(async (item) => {
        try {
          const fetched = await fetchAmsRangeMetrics(connection, shopId, supabase, range, item.id, orderType, { allowDaySum: false })
          return { id: item.id, label: item.label, ...fetched.metrics }
        } catch {
          return { id: item.id, label: item.label, ...emptyAmsMetrics() }
        }
      }))
    }
  }

  const compositionTotal = composition.reduce((a, r) => a + (Number(r.sales) || 0), 0)
  const compositionWithShare = composition.map((row) => ({
    ...row,
    share: compositionTotal > 0 ? row.sales / compositionTotal : 0,
  }))

  return {
    success: true,
    shop_id: shopId,
    last_report_date: lastReport,
    last_sync_at: connection.last_sync_at || null,
    dateStart: range.start,
    dateEnd: range.end,
    period: params.period || '7d',
    periodLabel: range.label,
    channel,
    channel_supported: channelSupported,
    orderType,
    source,
    api_earliest: apiEarliest,
    archive_earliest: archiveMonths[0] || null,
    archive_months: archiveMonths,
    metrics,
    previous,
    daily,
    composition: compositionWithShare,
  }
}

const AMS_LIST_CUSTOM_MAX_DAYS = 31
const AMS_LIST_RANGE_CACHE = new Map()
const AMS_LIST_SUM_KEYS = [
  'sales', 'gross_item_sold', 'items_sold', 'orders', 'clicks',
  'est_commission', 'views', 'likes', 'comments', 'products',
]
const AMS_LIST_UNIQUE_KEYS = ['total_buyers', 'new_buyers']

function isoUtcWeekday(iso) {
  const [year, month, day] = String(iso).split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay()
}

function alignAmsListRange(range, lastReport) {
  if (range.periodType !== 'DayRange') return range
  const label = range.label || 'Custom'
  if (range.start === range.end) return { ...range, periodType: 'Day', label }
  if (lastReport && range.end === lastReport && range.start === addIsoDays(lastReport, -6)) {
    return { ...range, periodType: 'Last7d', label }
  }
  if (lastReport && range.end === lastReport && range.start === addIsoDays(lastReport, -29)) {
    return { ...range, periodType: 'Last30d', label }
  }
  if (range.start.endsWith('-01') && range.start.slice(0, 7) === range.end.slice(0, 7)) {
    return { ...range, periodType: 'Month', label }
  }
  if (isoUtcWeekday(range.start) === 1 && isoUtcWeekday(range.end) === 0
    && range.start === addIsoDays(range.end, -6)) {
    return { ...range, periodType: 'Week', label }
  }
  return { ...range, periodType: 'DayRange', label }
}

function amsListRowKey(type, row) {
  if (type === 'product') return String(row.item_id || '')
  if (type === 'affiliate') return String(row.affiliate_id || '')
  if (type === 'content') return String(row.content_id || '')
  return ''
}

function mergeAmsListRows(type, rows) {
  const map = new Map()
  for (const row of rows || []) {
    const key = amsListRowKey(type, row)
    if (!key) continue
    const prev = map.get(key)
    if (!prev) {
      map.set(key, { ...row })
      continue
    }
    const merged = { ...prev, ...row }
    for (const field of AMS_LIST_SUM_KEYS) {
      if (prev[field] != null || row[field] != null) {
        merged[field] = parseAmsNumber(prev[field]) + parseAmsNumber(row[field])
      }
    }
    for (const field of AMS_LIST_UNIQUE_KEYS) {
      if (prev[field] != null || row[field] != null) merged[field] = '--'
    }
    const commission = parseAmsNumber(merged.est_commission)
    merged.roi = commission > 0 ? parseAmsNumber(merged.sales) / commission : '--'
    map.set(key, merged)
  }
  return [...map.values()].sort((a, b) => parseAmsNumber(b.sales) - parseAmsNumber(a.sales))
}

function readAmsListRangeCache(key) {
  const hit = AMS_LIST_RANGE_CACHE.get(key)
  if (hit && Date.now() - hit.at < 90_000) return hit.list
  if (hit) AMS_LIST_RANGE_CACHE.delete(key)
  return null
}

function writeAmsListRangeCache(key, list) {
  AMS_LIST_RANGE_CACHE.set(key, { at: Date.now(), list })
  if (AMS_LIST_RANGE_CACHE.size > 24) {
    const oldest = AMS_LIST_RANGE_CACHE.keys().next().value
    AMS_LIST_RANGE_CACHE.delete(oldest)
  }
}

async function fetchAmsListDayRange(connection, shopId, path, extra, supabase, dates, stampDate = false) {
  let current = connection
  const list = []
  for (const tanggal of dates) {
    try {
      const pages = await fetchAmsListPages(current, shopId, path, {
        ...extra,
        period_type: 'Day',
        start_date: isoToAmsDate(tanggal),
        end_date: isoToAmsDate(tanggal),
        page_no: 1,
        page_size: 20,
      }, supabase, 20)
      current = pages.connection
      list.push(...(stampDate ? pages.list.map((row) => ({ ...row, tanggal })) : pages.list))
    } catch (error) {
      if (/invalid time range|invalid period/i.test(error.message || '')) continue
      throw error
    }
    await sleep(80)
  }
  return { connection: current, list }
}

function amsListPath(type) {
  if (type === 'product') return AMS_PRODUCT_PATH
  if (type === 'affiliate') return AMS_AFFILIATE_PATH
  if (type === 'content') return AMS_CONTENT_PATH
  if (type === 'commission') return AMS_CONVERSION_PATH
  throw new Error('Tipe laporan AMS tidak dikenal.')
}

export async function getAmsList(params = {}) {
  const type = params.type || 'product'
  if (!hasAmsPartnerCreds()) {
    throw new Error('App Affiliate belum dikonfigurasi.')
  }

  const supabase = getSupabaseAdmin()
  let connection = await loadAmsConnection(supabase, params.connectionId)
  if (!connection) {
    throw new Error('App Affiliate belum di-authorize. Buka /shopee-ams-auth lalu login akun Seller Centre.')
  }

  connection = await ensureShopToken(supabase, connection)
  const shopId = realShopId(connection)
  const marker = await amsGet(connection, shopId, AMS_MARKER_PATH, { marker_type: 'AmsMarker' }, supabase)
  connection = marker.connection
  const lastReport = String(marker.data?.response?.last_report_date || wibTodayIso()).slice(0, 10)
  const apiEarliest = amsApiEarliestStart(lastReport)
  const archiveMonths = await listShopArchiveMonths(supabase)
  const range = resolveAmsDashboardRange({
    period: params.period || '7d',
    dateStart: params.dateStart,
    dateEnd: params.dateEnd,
    lastReport,
  })
  const listRange = alignAmsListRange(range, lastReport)
  const orderType = params.orderType === 'PlacedOrder' ? 'PlacedOrder' : 'ConfirmedOrder'
  const channel = normalizeAmsDashboardChannel(params.channel)
  const page = Math.max(1, Number(params.page) || 1)
  const search = String(params.search || '').trim()
  const extra = {}
  const listChannel = type === 'content'
    ? (channel === 'LiveStreaming' ? 'LiveStreaming' : 'ShopeeVideo')
    : channel

  const archiveMeta = {
    api_earliest: apiEarliest,
    archive_earliest: archiveMonths[0] || null,
    archive_months: archiveMonths,
  }

  if (type === 'affiliate' && (params.period || '') === 'month') {
    const stored = await loadListFromDb(supabase, {
      month: listRange.start,
      type: 'affiliate',
      orderType,
    }).catch(() => [])
    if ((stored || []).some((row) => row?.source === 'import')) {
      const paged = paginateArchivedList(stored, page, search, params.allPages)
      return {
        success: true,
        type,
        last_report_date: lastReport,
        dateStart: listRange.start,
        dateEnd: listRange.end,
        period: params.period || '7d',
        periodLabel: listRange.label,
        channel: listChannel,
        orderType,
        page,
        search,
        total_count: paged.total,
        has_more: paged.hasMore,
        fetched_date_range: `${isoToAmsDate(listRange.start)}-${isoToAmsDate(listRange.end)}`,
        list: paged.list,
        source: 'archive',
        ...archiveMeta,
      }
    }
  }

  if (type !== 'commission' && listRange.start < apiEarliest) {
    const archived = await loadArchivedTypedList({
      supabase,
      type,
      monthStart: `${listRange.start.slice(0, 7)}-01`,
      channel: listChannel,
      orderType,
    })
    const paged = paginateArchivedList(archived, page, search, params.allPages)
    return {
      success: true,
      type,
      last_report_date: lastReport,
      dateStart: listRange.start,
      dateEnd: listRange.end,
      period: params.period || '7d',
      periodLabel: listRange.label,
      channel: listChannel,
      orderType,
      page,
      search,
      total_count: paged.total,
      has_more: paged.hasMore,
      fetched_date_range: `${isoToAmsDate(listRange.start)}-${isoToAmsDate(listRange.end)}`,
      list: type === 'content'
        ? paged.list.map((row) => ({ ...row, watch_url: shopeeVideoWatchUrl(row) }))
        : paged.list,
      source: paged.total ? 'archive' : 'archive-empty',
      ...archiveMeta,
    }
  }

  if (type === 'commission') {
    const startBound = wibDayBounds(range.start, 'dateStart')
    const endBound = wibDayBounds(range.end, 'dateEnd')
    extra.page_no = page
    extra.page_size = Math.min(50, Number(params.pageSize) || 20)
    extra.place_order_time_start = startBound.start
    extra.place_order_time_end = endBound.end
    if (search) {
      if (/^[A-Za-z0-9]{8,20}$/.test(search) && /[A-Za-z]/.test(search)) extra.order_sn = search
      else if (/^\d+$/.test(search)) extra.item_id = search
      else extra.item_name = search
    }
    if (params.verifiedStatus) extra.verified_status = params.verifiedStatus
    if (params.orderStatus) extra.order_status = params.orderStatus
  } else {
    extra.start_date = isoToAmsDate(listRange.start)
    extra.end_date = isoToAmsDate(listRange.end)
    extra.page_no = page
    extra.page_size = 20
    extra.order_type = orderType
    extra.channel = type === 'content'
      ? (channel === 'LiveStreaming' ? 'LiveStreaming' : 'ShopeeVideo')
      : channel
    if (listRange.periodType !== 'DayRange') extra.period_type = listRange.periodType
    if (/^\d+$/.test(search)) {
      if (type === 'product') extra.item_id = search
      if (type === 'affiliate') extra.affiliate_id = search
      if (type === 'content') extra.affiliate_id = search
    }
  }

  const textSearch = Boolean(search && type !== 'commission' && !/^\d+$/.test(search))
  let pages
  let list
  let totalCount
  let hasMore
  const dailyDates = params.dailyRows && type !== 'commission'
    ? eachIsoDateInclusive(listRange.start, listRange.end)
    : []
  if (dailyDates.length >= 1) {
    if (dailyDates.length > AMS_LIST_CUSTOM_MAX_DAYS) {
      throw new Error(`Ekspor per hari maksimal ${AMS_LIST_CUSTOM_MAX_DAYS} hari.`)
    }
    const fetched = await fetchAmsListDayRange(
      connection,
      shopId,
      amsListPath(type),
      extra,
      supabase,
      dailyDates,
      true,
    )
    connection = fetched.connection
    let rows = fetched.list
    if (textSearch) {
      const q = search.toLowerCase()
      rows = rows.filter((row) => JSON.stringify(row).toLowerCase().includes(q))
    }
    rows.sort((a, b) => (
      String(a.tanggal).localeCompare(String(b.tanggal))
      || parseAmsNumber(b.sales) - parseAmsNumber(a.sales)
    ))
    pages = {
      list: rows,
      total: rows.length,
      hasMore: false,
      fetchedRange: `${isoToAmsDate(listRange.start)}-${isoToAmsDate(listRange.end)}`,
      source: 'api-daily',
    }
    list = rows
    totalCount = rows.length
    hasMore = false
  } else if (type !== 'commission' && listRange.periodType === 'DayRange') {
    const dates = eachIsoDateInclusive(listRange.start, listRange.end)
    if (dates.length > AMS_LIST_CUSTOM_MAX_DAYS) {
      throw new Error(`Periode custom maksimal ${AMS_LIST_CUSTOM_MAX_DAYS} hari.`)
    }
    const cacheKey = [
      type,
      extra.channel,
      orderType,
      listRange.start,
      listRange.end,
      search,
    ].join(':')
    let merged = readAmsListRangeCache(cacheKey)
    if (!merged) {
      const fetched = await fetchAmsListDayRange(
        connection,
        shopId,
        amsListPath(type),
        extra,
        supabase,
        dates,
      )
      connection = fetched.connection
      merged = mergeAmsListRows(type, fetched.list)
      if (textSearch) {
        const q = search.toLowerCase()
        merged = merged.filter((row) => JSON.stringify(row).toLowerCase().includes(q))
      }
      writeAmsListRangeCache(cacheKey, merged)
    }
    const start = (page - 1) * 20
    totalCount = merged.length
    hasMore = start + 20 < merged.length
    list = params.allPages ? merged : merged.slice(start, start + 20)
    pages = {
      list,
      total: totalCount,
      hasMore: params.allPages ? false : hasMore,
      fetchedRange: `${isoToAmsDate(listRange.start)}-${isoToAmsDate(listRange.end)}`,
    }
  } else {
    let usedDayFallback = false
    try {
      pages = await fetchAmsListPages(
        connection,
        shopId,
        amsListPath(type),
        extra,
        supabase,
        params.allPages ? 400 : (textSearch ? 12 : 1),
      )
    } catch (error) {
      if (isAmsMetaAdsChannel(extra.channel) && isAmsInvalidChannelError(error)) {
        pages = { list: [], total: 0, hasMore: false, fetchedRange: '' }
      } else if (type === 'commission' || !/invalid time range|invalid period/i.test(error.message || '')) {
        throw error
      } else {
      const archived = await loadArchivedTypedList({
        supabase,
        type,
        monthStart: `${listRange.start.slice(0, 7)}-01`,
        channel: extra.channel || listChannel,
        orderType,
      })
      if (archived.length) {
        const paged = paginateArchivedList(archived, page, search, params.allPages)
        pages = {
          list: paged.list,
          total: paged.total,
          hasMore: paged.hasMore,
          fetchedRange: `${isoToAmsDate(listRange.start)}-${isoToAmsDate(listRange.end)}`,
          source: 'archive',
        }
      } else {
      const dates = eachIsoDateInclusive(listRange.start, listRange.end)
      if (dates.length > AMS_LIST_CUSTOM_MAX_DAYS) {
        throw new Error(`Periode custom maksimal ${AMS_LIST_CUSTOM_MAX_DAYS} hari.`)
      }
      const fetched = await fetchAmsListDayRange(
        connection,
        shopId,
        amsListPath(type),
        extra,
        supabase,
        dates,
      )
      connection = fetched.connection
      let merged = mergeAmsListRows(type, fetched.list)
      if (textSearch) {
        const q = search.toLowerCase()
        merged = merged.filter((row) => JSON.stringify(row).toLowerCase().includes(q))
      }
      const start = (page - 1) * 20
      usedDayFallback = true
      pages = {
        list: merged.slice(start, start + 20),
        total: merged.length,
        hasMore: start + 20 < merged.length,
        fetchedRange: `${isoToAmsDate(listRange.start)}-${isoToAmsDate(listRange.end)}`,
      }
      }
      }
    }
    list = pages.list
    totalCount = pages.total
    hasMore = pages.hasMore
    if (textSearch && !usedDayFallback) {
      const q = search.toLowerCase()
      const filtered = list.filter((row) => JSON.stringify(row).toLowerCase().includes(q))
      const start = (page - 1) * 20
      totalCount = filtered.length
      hasMore = start + 20 < filtered.length
      list = filtered.slice(start, start + 20)
    }
  }

  if (type === 'product') {
    list = await attachProductImages(supabase, list)
  }
  if (type === 'content') {
    list = list.map((row) => ({
      ...row,
      watch_url: shopeeVideoWatchUrl(row),
    }))
  }

  const shownRange = type === 'commission' ? range : listRange
  return {
    success: true,
    type,
    last_report_date: lastReport,
    dateStart: shownRange.start,
    dateEnd: shownRange.end,
    period: params.period || '7d',
    periodLabel: shownRange.label,
    channel: extra.channel || channel,
    orderType,
    page,
    search,
    total_count: totalCount,
    has_more: hasMore,
    fetched_date_range: pages.fetchedRange || `${isoToAmsDate(shownRange.start)}-${isoToAmsDate(shownRange.end)}`,
    list,
    source: pages.source || 'api',
    ...archiveMeta,
  }
}

function pickItemImage(item) {
  const urls = item?.image?.image_url_list || item?.image_url_list || item?.image_info?.image_url
  if (Array.isArray(urls) && urls[0]) return String(urls[0])
  if (typeof urls === 'string' && urls) return urls
  const imageId = item?.image?.image_id_list?.[0] || item?.image_id_list?.[0]
  if (imageId) return `https://down-id.img.susercontent.com/file/${imageId}`
  return ''
}

async function fetchItemImageMap(connection, itemIds) {
  const map = {}
  if (!connection?.access_token || !itemIds.length) return map
  const shopId = realShopId(connection)
  for (let i = 0; i < itemIds.length; i += 50) {
    const chunk = itemIds.slice(i, i + 50)
    try {
      const data = await shopeeShopGet(
        ITEM_BASE_PATH,
        connection.access_token,
        shopId,
        { item_id_list: chunk.join(',') },
        { partnerCreds: credsForConnection(connection) },
      )
      const items = data?.response?.item_list || []
      for (const item of items) {
        const url = pickItemImage(item)
        if (item?.item_id && url) map[String(item.item_id)] = url
      }
    } catch {
      // Product API may be missing on this app; fall back below.
    }
  }
  return map
}

async function imagesFromRecentOrders(supabase, itemIds) {
  const wanted = new Set(itemIds.map(String))
  const map = {}
  if (!wanted.size) return map
  const { data, error } = await supabase
    .from('shopee_orders')
    .select('raw')
    .order('create_time', { ascending: false })
    .limit(400)
  if (error || !Array.isArray(data)) return map
  for (const row of data) {
    const items = row?.raw?.item_list || []
    for (const item of items) {
      const id = String(item?.item_id || '')
      if (!id || !wanted.has(id) || map[id]) continue
      const url = pickItemImage(item)
      if (url) map[id] = url
    }
    if (Object.keys(map).length >= wanted.size) break
  }
  return map
}

async function attachProductImages(supabase, rows) {
  const itemIds = [...new Set(rows.map((row) => row.item_id).filter(Boolean).map(String))]
  if (!itemIds.length) return rows
  let map = {}
  try {
    let shopConn = await loadActiveConnection(supabase)
    shopConn = await ensureShopToken(supabase, shopConn)
    map = await fetchItemImageMap(shopConn, itemIds)
  } catch {
    map = {}
  }
  const missing = itemIds.filter((id) => !map[id])
  if (missing.length) {
    const fromOrders = await imagesFromRecentOrders(supabase, missing)
    map = { ...fromOrders, ...map }
  }
  return rows.map((row) => ({
    ...row,
    image_url: map[String(row.item_id)] || '',
  }))
}

async function fetchAmsListPages(connection, shopId, path, extra, supabase, maxPages = 1) {
  let current = connection
  const list = []
  let total = 0
  let hasMore = false
  let fetchedRange = ''
  const startPage = Number(extra.page_no) || 1
  const lastPage = maxPages <= 1 ? startPage : maxPages
  for (let pageNo = maxPages <= 1 ? startPage : 1; pageNo <= lastPage; pageNo += 1) {
    const fetched = await amsGet(current, shopId, path, { ...extra, page_no: pageNo }, supabase)
    current = fetched.connection
    if (fetched.data?.error) {
      throw new Error(fetched.data.message || fetched.data.error)
    }
    const body = fetched.data?.response || {}
    const chunk = Array.isArray(body.list) ? body.list : []
    list.push(...chunk)
    total = Number(body.total_count) || list.length
    hasMore = Boolean(body.has_more)
    fetchedRange = body.fetched_date_range || fetchedRange
    if (!hasMore) break
    if (pageNo < lastPage) await sleep(120)
  }
  return { connection: current, list, total, hasMore, fetchedRange }
}

function unixSeconds(value) {
  const n = Number(value)
  if (!Number.isFinite(n) || n <= 0) return 0
  return n > 1e12 ? Math.floor(n / 1000) : Math.floor(n)
}

function shopeeLiveShift(unix) {
  const sec = unixSeconds(unix)
  const hour = Number(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    hour12: false,
  }).formatToParts(new Date(sec * 1000)).find((part) => part.type === 'hour')?.value || 0)
  if (hour >= 6 && hour < 12) return 'SHOPEE | Shift 1 (06.00 - 12.00)'
  if (hour >= 12 && hour < 18) return 'SHOPEE | Shift 2 (12.00 - 18.00)'
  if (hour >= 18) return 'SHOPEE | Shift 3 (18.00 - 00.00)'
  return 'SHOPEE | Shift 4 (00.00 - 06.00)'
}

function liveUserSign(path, accessToken, userId) {
  const { partnerId, partnerKey } = getLivePartnerCreds()
  const timestamp = Math.floor(Date.now() / 1000)
  const sign = crypto.createHmac('sha256', partnerKey)
    .update(`${partnerId}${path}${timestamp}${accessToken}${userId}`)
    .digest('hex')
  return { partnerId, timestamp, sign }
}

async function liveUserGet(path, accessToken, userId, extraParams = {}) {
  const { partnerId, timestamp, sign } = liveUserSign(path, accessToken, userId)
  const qs = new URLSearchParams({
    partner_id: String(partnerId),
    timestamp: String(timestamp),
    access_token: accessToken,
    user_id: String(userId),
    sign,
    ...Object.fromEntries(Object.entries(extraParams).map(([key, value]) => [key, String(value)])),
  })
  const res = await fetch(`${SHOPEE_HOST}${path}?${qs}`)
  let data
  try {
    data = await res.json()
  } catch {
    throw new Error(`Shopee API returned non-JSON for ${path}.`)
  }
  return { http: res.status, data }
}

function collectSessionIdsFromPayload(payload, into, depth = 0) {
  if (!payload || typeof payload !== 'object' || depth > 6) return
  const direct = payload.session_id || payload.latest_session_id || payload.sid
  if (direct && /^\d{4,}$/.test(String(direct))) into.add(String(direct))
  if (Array.isArray(payload)) {
    for (const item of payload) collectSessionIdsFromPayload(item, into, depth + 1)
    return
  }
  const lists = [payload.list, payload.item_list, payload.session_list, payload.sessions, payload.data]
  for (const list of lists) {
    if (list == null) continue
    collectSessionIdsFromPayload(list, into, depth + 1)
  }
}

function sessionIdFromShareUrl(value) {
  let text = String(value || '')
  try {
    text = decodeURIComponent(text)
  } catch {
    /* keep raw */
  }
  const match = text.match(/(?:session|sid)=(\d{4,})/i) || text.match(/\/session\/(\d{4,})/i)
  return match?.[1] || null
}

function collectExplicitSessionIds(params = {}) {
  const ids = new Set()
  const values = [
    params.sessionId,
    params.session_id,
    params.shareUrl,
    params.share_url,
    params.url,
    ...(Array.isArray(params.sessionIds) ? params.sessionIds : []),
  ]
  for (const value of values) {
    if (value == null || value === '') continue
    const text = String(value).trim()
    const fromUrl = sessionIdFromShareUrl(text)
    if (fromUrl) ids.add(fromUrl)
    else if (/^\d{4,}$/.test(text)) ids.add(text)
  }
  return ids
}

function normalizeAvgViewSeconds(value, durationSec) {
  const n = Number(value)
  if (!Number.isFinite(n) || n <= 0) return 0
  if (durationSec > 0 && n > durationSec * 2) return Number((n / 1000).toFixed(1))
  if (n > 86400) return Number((n / 1000).toFixed(1))
  return n
}

async function collectStoredLiveSessionIds(supabase, dateStart) {
  const ids = new Set()
  let from = 0
  while (true) {
    let query = supabase
      .from('livestream')
      .select('bukti_screenshot')
      .eq('platform', 'Shopee')
      .ilike('bukti_screenshot', '%live.shopee%')
      .gt('durasi_jam', 0)
    if (dateStart) query = query.gte('tanggal', dateStart)
    const { data, error } = await query.range(from, from + 999)
    if (error) break
    const rows = data || []
    for (const row of rows) {
      const id = sessionIdFromShareUrl(row.bukti_screenshot)
      if (id) ids.add(id)
    }
    if (rows.length < 1000) break
    from += 1000
  }
  return ids
}

async function collectPublicShopLiveSessionIds(shopId, userId) {
  const ids = new Set()
  const headers = { 'User-Agent': 'okhttp/4.9.3', Accept: 'application/json' }
  const urls = [
    `https://shopee.co.id/api/v4/shop/get_shop_base?shopid=${shopId}`,
    `https://live.shopee.co.id/api/v1/session/get_session_by_uid?uid=${userId}`,
    `https://live.shopee.co.id/api/v1/session/get_latest_session_by_uid?uid=${userId}`,
    `https://live.shopee.co.id/api/v1/session/get_living?uid=${userId}`,
    `https://live.shopee.co.id/api/v1/session/get_living_session?uid=${userId}&shopid=${shopId}`,
    `https://live.shopee.co.id/share?from=shop&shopid=${shopId}`,
    `https://live.shopee.co.id/web/@kilappremium`,
  ]
  for (const url of urls) {
    try {
      const res = await fetch(url, { headers, redirect: 'follow' })
      const location = res.url || ''
      const fromUrl = sessionIdFromShareUrl(location)
      if (fromUrl) ids.add(fromUrl)
      const text = await res.text()
      const fromBody = sessionIdFromShareUrl(text)
      if (fromBody) ids.add(fromBody)
      try {
        collectSessionIdsFromPayload(JSON.parse(text), ids)
      } catch {
        /* HTML or non-JSON */
      }
    } catch {
      /* public probe is best-effort */
    }
  }
  return ids
}

async function collectRecentItemSessionIds(accessToken, userId) {
  const ids = new Set()
  let offset = 0
  for (let page = 0; page < 8; page += 1) {
    const recent = await liveUserGet(
      '/api/v2/livestream/get_recent_item_list',
      accessToken,
      userId,
      { offset, page_size: 20 },
    )
    collectSessionIdsFromPayload(recent.data?.response, ids)
    const more = recent.data?.response?.more
    const next = Number(recent.data?.response?.next_offset)
    if (!more) break
    offset = Number.isFinite(next) ? next : offset + 20
  }
  return ids
}

async function collectAmsLiveSessionIds(supabase, params) {
  const empty = { ids: [], dateStart: null, dateEnd: null, periodLabel: 'API Live' }
  if (!hasAmsPartnerCreds()) return empty
  let connection = await loadAmsConnection(supabase)
  if (!connection) return empty
  connection = await ensureShopToken(supabase, connection)
  const shopId = realShopId(connection)
  const marker = await amsGet(connection, shopId, AMS_MARKER_PATH, { marker_type: 'AmsMarker' }, supabase)
  connection = marker.connection
  const lastReport = String(marker.data?.response?.last_report_date || wibTodayIso()).slice(0, 10)
  const range = resolveAmsDashboardRange({
    period: params.period || '30d',
    dateStart: params.dateStart,
    dateEnd: params.dateEnd,
    lastReport,
  })
  const listRange = alignAmsListRange(range, lastReport)
  const extra = {
    start_date: isoToAmsDate(listRange.start),
    end_date: isoToAmsDate(listRange.end),
    page_no: 1,
    page_size: 20,
    order_type: 'ConfirmedOrder',
    channel: 'LiveStreaming',
  }
  let pages
  if (listRange.periodType === 'DayRange') {
    const dates = eachIsoDateInclusive(listRange.start, listRange.end)
    const fetched = await fetchAmsListDayRange(
      connection,
      shopId,
      AMS_CONTENT_PATH,
      extra,
      supabase,
      dates,
    )
    pages = { list: mergeAmsListRows('content', fetched.list) }
  } else {
    extra.period_type = listRange.periodType
    pages = await fetchAmsListPages(connection, shopId, AMS_CONTENT_PATH, extra, supabase, 20)
  }
  const ids = [...new Set((pages.list || []).map((row) => String(row.content_id || '').trim()).filter(Boolean))]
  return {
    ids,
    dateStart: listRange.start,
    dateEnd: listRange.end,
    periodLabel: listRange.label,
  }
}

export async function syncLivestream(params = {}) {
  if (!hasLivePartnerCreds()) {
    throw new Error('App Live belum dikonfigurasi. Isi Partner ID/Key Livestream di server.')
  }

  const supabase = getSupabaseAdmin()
  let liveConn = await loadLiveConnection(supabase, params.connectionId)
  if (!liveConn?.access_token) {
    throw new Error('App Live belum di-authorize. Buka /shopee-live-auth lalu Login Seller.')
  }
  liveConn = await ensureShopToken(supabase, liveConn)
  const userId = String(liveConn.client_id || '').trim()
  if (!userId) {
    throw new Error('Sesi host butuh authorize Seller. Buka /shopee-live-auth, lalu Login Seller & Authorize App Live (bukan Shop OAuth).')
  }

  const sessionIds = collectExplicitSessionIds(params)
  const recent = await liveUserGet(
    '/api/v2/livestream/get_recent_item_list',
    liveConn.access_token,
    userId,
    { offset: 0, page_size: 20 },
  )
  const authError = `${recent.data?.error || ''} ${recent.data?.message || ''}`
  if (/invalid_acc|error_auth|user_no_linked|Invalid access_token/i.test(authError)) {
    throw new Error('Token Live belum tipe Seller/User. Authorize ulang via Login Seller di /shopee-live-auth.')
  }
  collectSessionIdsFromPayload(recent.data?.response, sessionIds)
  try {
    const recentIds = await collectRecentItemSessionIds(liveConn.access_token, userId)
    for (const id of recentIds) sessionIds.add(id)
  } catch (error) {
    console.warn('LIVE session-id recent items skipped', error.message)
  }

  let dateStart = params.dateStart || null
  let dateEnd = params.dateEnd || null
  let periodLabel = 'API Live'
  // AMS LiveStreaming content_id = live affiliate, bukan sesi toko Creator Center.
  try {
    const storedFrom = params.dateStart || addIsoDays(wibTodayIso(), -6)
    const storedIds = await collectStoredLiveSessionIds(supabase, storedFrom)
    for (const id of storedIds) sessionIds.add(id)
  } catch (error) {
    console.warn('LIVE session-id stored collect skipped', error.message)
  }
  try {
    const publicIds = await collectPublicShopLiveSessionIds(realShopId(liveConn), userId)
    for (const id of publicIds) sessionIds.add(id)
  } catch (error) {
    console.warn('LIVE session-id public collect skipped', error.message)
  }

  let checked = 0
  let owned = 0
  let inserted = 0
  let updated = 0
  let skippedOther = 0

  for (const sessionId of sessionIds) {
    checked += 1
    const detailRes = await liveUserGet(
      '/api/v2/livestream/get_session_detail',
      liveConn.access_token,
      userId,
      { session_id: sessionId },
    )
    if (detailRes.data?.error) {
      skippedOther += 1
      continue
    }
    const detail = detailRes.data?.response || {}
    if (!detail.session_id && !detail.start_time && !detail.title) {
      skippedOther += 1
      continue
    }
    owned += 1
    const start = unixSeconds(detail.start_time || detail.create_time)
    const end = unixSeconds(detail.end_time || detail.update_time)
    const nowSec = Math.floor(Date.now() / 1000)
    const durationSec = end > start ? end - start : (start ? Math.max(0, nowSec - start) : 0)
    const durasiJam = durationSec > 0 ? Number((durationSec / 3600).toFixed(2)) : 0.01
    const shareUrl = String(detail.share_url || '').trim()
      || `https://live.shopee.co.id/share?from=live&session=${sessionId}`
    const metricRes = await liveUserGet(
      '/api/v2/livestream/get_session_metric',
      liveConn.access_token,
      userId,
      { session_id: sessionId },
    )
    const metrics = (!metricRes.data?.error && metricRes.data?.response)
      ? metricRes.data.response
      : null
    const views = metrics?.views != null ? Number(metrics.views) || 0 : null
    const gmv = metrics?.gmv != null ? Number(metrics.gmv) || 0 : null
    const payload = {
      tanggal: toDateStr(start) || dateEnd || wibTodayIso(),
      nama_host: detail.title || `Shopee Live ${sessionId}`,
      platform: 'Shopee',
      brand: 'Kilap Premium',
      jadwal_sesi: shopeeLiveShift(start || nowSec),
      durasi_jam: durasiJam,
      durasi_menit: durationSec > 0 ? Math.round(durationSec / 60) : 0,
      bukti_screenshot: shareUrl,
    }
    if (gmv != null) payload.gmv = gmv
    if (metrics?.orders != null) payload.pesanan = Number(metrics.orders) || 0
    if (views != null) {
      payload.penonton = views
      payload.total_penonton = views
    }
    if (metrics?.peak_ccu != null) payload.penonton_puncak = Number(metrics.peak_ccu) || 0
    if (metrics?.avg_viewing_duration != null) {
      payload.durasi_ditonton = normalizeAvgViewSeconds(metrics.avg_viewing_duration, durationSec)
    }
    if (gmv && views) payload.gpm_tayangan = Number(((gmv / views) * 1000).toFixed(0))

    const { data: existing, error: findError } = await supabase
      .from('livestream')
      .select('id')
      .eq('bukti_screenshot', shareUrl)
      .limit(1)
    if (findError) throw new Error(`Gagal mencocokkan sesi Live: ${findError.message}`)

    if (existing?.[0]?.id) {
      const { error } = await supabase.from('livestream').update(payload).eq('id', existing[0].id)
      if (error) throw new Error(`Gagal memperbarui sesi Live: ${error.message}`)
      updated += 1
    } else {
      const { error } = await supabase.from('livestream').insert(payload)
      if (error) throw new Error(`Gagal menambah sesi Live: ${error.message}`)
      inserted += 1
    }
    await sleep(80)
  }

  if (!dateStart || !dateEnd) {
    dateEnd = dateEnd || wibTodayIso()
    dateStart = dateStart || addIsoDays(dateEnd, -29)
    periodLabel = periodLabel || 'API Live'
  }

  await markConnectionSuccess(supabase, liveConn.id, new Date().toISOString())

  return {
    success: true,
    dateStart,
    dateEnd,
    periodLabel,
    sessions: owned,
    inserted,
    updated,
    checked,
    skippedOther,
    candidates: sessionIds.size,
  }
}

function shopeeFileUrl(value) {
  const text = String(value || '').trim()
  if (!text) return ''
  if (/^https?:\/\//i.test(text)) return text
  return `https://cf.shopee.co.id/file/${text}`
}

async function fetchPublicShopeeSession(sessionId) {
  const id = String(sessionId || '').trim()
  if (!/^\d{4,}$/.test(id)) return null
  try {
    const res = await fetch(`https://live.shopee.co.id/api/v1/session/${id}`, {
      headers: { 'User-Agent': 'okhttp/4.9.3', Accept: 'application/json' },
      cache: 'no-store',
    })
    const json = await res.json().catch(() => ({}))
    return json?.data?.session || null
  } catch {
    return null
  }
}

function isShopeeSessionLive(session, detail) {
  const status = Number(detail?.status ?? session?.status)
  if (status === 1) return true
  if (status === 2 || session?.is_terminate) return false
  const end = unixSeconds(detail?.end_time ?? session?.end_time)
  const start = unixSeconds(detail?.start_time ?? session?.start_time)
  return start > 0 && end === 0
}

async function collectTodayStoredLiveSessionIds(supabase) {
  const ids = new Set()
  const since = addIsoDays(wibTodayIso(), -7)
  const { data, error } = await supabase
    .from('livestream')
    .select('bukti_screenshot')
    .eq('platform', 'Shopee')
    .ilike('bukti_screenshot', '%live.shopee%')
    .gte('tanggal', since)
    .limit(40)
  if (error || !data) return ids
  for (const row of data) {
    const id = sessionIdFromShareUrl(row.bukti_screenshot)
    if (id) ids.add(id)
  }
  return ids
}

function serializeShopeeLiveNow({ session, detail, metrics, playUrl }) {
  const sessionId = String(detail?.session_id || session?.session_id || '')
  const startTime = unixSeconds(detail?.start_time || session?.start_time)
  const username = String(session?.username || '').trim()
  const host = String(session?.nickname || detail?.title || username || 'Shopee Live').trim()
  const shareUrl = String(detail?.share_url || '').trim()
    || `https://live.shopee.co.id/share?from=live&session=${sessionId}`
  const flv = String(
    playUrl
    || detail?.stream_url_list?.play_url
    || session?.play_url
    || '',
  ).trim()
  const gmv = metrics?.gmv != null ? Number(metrics.gmv) || 0 : 0
  const orders = metrics?.orders != null ? Number(metrics.orders) || 0 : 0
  const nowSec = Math.floor(Date.now() / 1000)
  return {
    platform: 'Shopee',
    marker: `shopee:${sessionId}`,
    sessionId,
    account: 'Shopee',
    username: username || `shopee-${sessionId}`,
    host,
    title: String(detail?.title || session?.title || '').trim(),
    shift: shopeeLiveShift(startTime || nowSec),
    startTime,
    durationSeconds: startTime ? Math.max(0, nowSec - startTime) : 0,
    gmv,
    orders,
    viewers: Number(session?.member_cnt || metrics?.views || 0) || 0,
    likes: Number(session?.like_cnt || 0) || 0,
    watchUrl: shareUrl,
    workbenchUrl: '',
    cover: shopeeFileUrl(detail?.cover_image_url || session?.cover_pic),
    flv,
    hls: '',
    preferFlv: Boolean(flv),
  }
}

let shopeeLiveNowCache = null
let shopeeLiveNowPending = null
let lastShopeeLiveIds = new Set()

export function fetchShopeeLiveNow(params = {}) {
  const fresh = params.fresh === true
  if (!fresh && shopeeLiveNowCache && Date.now() - shopeeLiveNowCache.at < 20_000) {
    return Promise.resolve(shopeeLiveNowCache.data)
  }
  if (!fresh && shopeeLiveNowPending) return shopeeLiveNowPending
  shopeeLiveNowPending = loadShopeeLiveNow(params)
    .then((data) => {
      shopeeLiveNowCache = { at: Date.now(), data }
      return data
    })
    .finally(() => {
      shopeeLiveNowPending = null
    })
  return shopeeLiveNowPending
}

async function loadShopeeLiveNow(params = {}) {
  const supabase = getSupabaseAdmin()
  const ids = collectExplicitSessionIds(params)
  for (const id of lastShopeeLiveIds) ids.add(id)
  try {
    const stored = await collectTodayStoredLiveSessionIds(supabase)
    for (const id of stored) ids.add(id)
  } catch {
    /* stored ids are a hint only */
  }

  let liveConn = null
  try {
    if (hasLivePartnerCreds()) {
      liveConn = await loadLiveConnection(supabase, params.connectionId)
      if (liveConn?.access_token) {
        liveConn = await ensureShopToken(supabase, liveConn)
        const userId = String(liveConn.client_id || '').trim()
        if (userId) {
          try {
            const recentIds = await collectRecentItemSessionIds(liveConn.access_token, userId)
            for (const id of recentIds) ids.add(id)
          } catch {
            /* recent list is optional */
          }
        }
      }
    }
  } catch {
    liveConn = null
  }

  const wanted = [...ids].slice(0, 24)
  const probed = await Promise.all(wanted.map(async (id) => ({
    id,
    session: await fetchPublicShopeeSession(id),
  })))
  const candidates = probed.filter((row) => {
    if (row.session) return isShopeeSessionLive(row.session, null)
    return lastShopeeLiveIds.has(row.id) || collectExplicitSessionIds(params).has(row.id)
  })

  const lives = []
  const errors = []
  const nextLiveIds = new Set()
  const userId = String(liveConn?.client_id || '').trim()
  for (const row of candidates) {
    let detail = null
    let metrics = null
    if (liveConn?.access_token && userId) {
      try {
        const detailRes = await liveUserGet(
          '/api/v2/livestream/get_session_detail',
          liveConn.access_token,
          userId,
          { session_id: row.id },
        )
        if (!detailRes.data?.error) detail = detailRes.data?.response || null
        const metricRes = await liveUserGet(
          '/api/v2/livestream/get_session_metric',
          liveConn.access_token,
          userId,
          { session_id: row.id },
        )
        if (!metricRes.data?.error) metrics = metricRes.data?.response || null
      } catch (error) {
        errors.push(`${row.id}: ${error.message}`)
      }
    }
    if (!isShopeeSessionLive(row.session, detail)) continue
    lives.push(serializeShopeeLiveNow({
      session: row.session,
      detail,
      metrics,
      playUrl: detail?.stream_url_list?.play_url || row.session?.play_url,
    }))
    nextLiveIds.add(row.id)
    await sleep(60)
  }
  lastShopeeLiveIds = nextLiveIds

  const gmv = lives.reduce((sum, live) => sum + (Number(live.gmv) || 0), 0)
  return {
    success: true,
    mode: 'live',
    platform: 'Shopee',
    dateStart: wibTodayIso(),
    dateEnd: wibTodayIso(),
    liveNow: lives.length,
    lives,
    errors,
    updatedAt: new Date().toISOString(),
    message: lives.length
      ? `${lives.length} Shopee Live sedang berjalan`
      : 'Tidak ada Shopee Live yang sedang berjalan.',
    gmv: Math.round(gmv),
  }
}
