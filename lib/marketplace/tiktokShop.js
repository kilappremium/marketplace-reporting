/**
 * TikTok Shop Partner API helpers (marketplace / orders only).
 * Do not log App Secret or access tokens.
 */
import crypto from 'crypto'

export const TIKTOK_CHANNEL = 'TikTok'
export const TIKTOK_SOURCE = 'tiktok_shop_api'

const AUTH_HOST = 'https://auth.tiktok-shops.com'
const PARTNER_AUTHORIZE = process.env.TIKTOK_SHOP_AUTHORIZE_URL
  || 'https://services.tiktokshop.com/open/authorize'
const API_HOST = process.env.TIKTOK_SHOP_API_HOST || 'https://open-api.tiktokglobalshop.com'

const CANCELLED_STATUSES = new Set([
  'CANCELLED',
  'CANCELLED_BY_BUYER',
  'CANCELLED_BY_SELLER',
  'CANCELED',
])

const UNPAID_STATUSES = new Set(['UNPAID'])

export function getTiktokShopCreds() {
  const appKey = String(process.env.TIKTOK_SHOP_APP_KEY || '').trim()
  const appSecret = String(process.env.TIKTOK_SHOP_APP_SECRET || '').trim()
  if (!appKey || !appSecret) {
    throw new Error('TIKTOK_SHOP_APP_KEY atau TIKTOK_SHOP_APP_SECRET belum diset.')
  }
  const serviceId = String(process.env.TIKTOK_SHOP_SERVICE_ID || appKey).trim()
  const appUrl = String(process.env.NEXT_PUBLIC_APP_URL || '').replace(/\/$/, '')
  return { appKey, appSecret, serviceId, appUrl }
}

export function hasTiktokShopCreds() {
  return Boolean(process.env.TIKTOK_SHOP_APP_KEY && process.env.TIKTOK_SHOP_APP_SECRET)
}

export function tiktokRedirectUri(appUrl) {
  const base = String(appUrl || process.env.NEXT_PUBLIC_APP_URL || '').replace(/\/$/, '')
  if (!base) throw new Error('NEXT_PUBLIC_APP_URL is not set.')
  return `${base}/tiktok-shop-auth`
}

export function extractTiktokAuthCode(raw) {
  const text = String(raw || '').trim()
  if (!text) return ''
  try {
    if (/^https?:\/\//i.test(text)) {
      const url = new URL(text)
      return String(url.searchParams.get('code') || url.searchParams.get('auth_code') || '').trim()
    }
    if (text.includes('code=') || text.includes('auth_code=')) {
      const qs = text.includes('?') ? text.slice(text.indexOf('?') + 1) : text
      const params = new URLSearchParams(qs)
      return String(params.get('code') || params.get('auth_code') || '').trim()
    }
  } catch {
    /* fall through */
  }
  return text
}

export function tiktokAuthorizeUrl(state = 'kilap') {
  const { serviceId } = getTiktokShopCreds()
  const qs = new URLSearchParams({
    service_id: serviceId,
    state,
  })
  return `${PARTNER_AUTHORIZE}?${qs}`
}

export function tiktokSign(path, query, body, appSecret) {
  const skip = new Set(['sign', 'access_token'])
  const keys = Object.keys(query || {})
    .filter((key) => query[key] != null && query[key] !== '' && !skip.has(key))
    .sort()
  let raw = String(appSecret) + path
  for (const key of keys) raw += key + String(query[key])
  if (body != null && body !== '') {
    raw += typeof body === 'string' ? body : JSON.stringify(body)
  }
  raw += String(appSecret)
  return crypto.createHmac('sha256', appSecret).update(raw).digest('hex')
}

function parseTokenExpireAt(value) {
  const n = Number(value)
  if (!Number.isFinite(n) || n <= 0) return null
  if (n > 1e12) return new Date(n).toISOString()
  if (n > 1e9) return new Date(n * 1000).toISOString()
  return new Date(Date.now() + n * 1000).toISOString()
}

export async function tiktokGetAccessToken(authCode) {
  const { appKey, appSecret } = getTiktokShopCreds()
  const qs = new URLSearchParams({
    app_key: appKey,
    app_secret: appSecret,
    auth_code: String(authCode),
    grant_type: 'authorized_code',
  })
  const res = await fetch(`${AUTH_HOST}/api/v2/token/get?${qs}`)
  const data = await res.json()
  if (Number(data.code) !== 0 && data.code !== '0' && data.code) {
    throw new Error(data.message || data.msg || `TikTok token gagal (${data.code})`)
  }
  const payload = data.data || data
  if (!payload.access_token) {
    throw new Error('TikTok response tidak berisi access_token.')
  }
  return {
    access_token: payload.access_token,
    refresh_token: payload.refresh_token,
    token_expired_at: parseTokenExpireAt(payload.access_token_expire_in),
    seller_name: payload.seller_name || payload.open_id || '',
    seller_base_region: payload.seller_base_region || '',
    open_id: payload.open_id || '',
    granted_scopes: payload.granted_scopes || [],
  }
}

export async function tiktokRefreshAccessToken(refreshToken) {
  const { appKey, appSecret } = getTiktokShopCreds()
  const qs = new URLSearchParams({
    app_key: appKey,
    app_secret: appSecret,
    refresh_token: String(refreshToken),
    grant_type: 'refresh_token',
  })
  const res = await fetch(`${AUTH_HOST}/api/v2/token/refresh?${qs}`)
  const data = await res.json()
  if (Number(data.code) !== 0 && data.code !== '0' && data.code) {
    throw new Error(data.message || data.msg || `TikTok refresh gagal (${data.code})`)
  }
  const payload = data.data || data
  if (!payload.access_token) {
    throw new Error('TikTok refresh tidak berisi access_token.')
  }
  return {
    access_token: payload.access_token,
    refresh_token: payload.refresh_token || refreshToken,
    token_expired_at: parseTokenExpireAt(payload.access_token_expire_in),
  }
}

function isRetryableTiktokError(error, status, code) {
  if ([429, 500, 502, 503, 504].includes(Number(status))) return true
  const message = String(error?.message || error || '')
  if (/non-JSON|HTTP 429|HTTP 5|rate|too many|timeout|busy|try again/i.test(message)) return true
  return [36009002, 36009003, 98001004].includes(Number(code))
}

export async function tiktokApi({
  method = 'GET',
  path,
  accessToken,
  shopCipher,
  query = {},
  body,
  retries = 6,
}) {
  const { appKey, appSecret } = getTiktokShopCreds()
  const payload = body === undefined ? undefined : JSON.stringify(body)
  let lastError
  const maxAttempts = Math.max(1, Number(retries) || 1)
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const timestamp = String(Math.floor(Date.now() / 1000))
    const params = {
      app_key: appKey,
      timestamp,
      ...query,
    }
    if (shopCipher) params.shop_cipher = shopCipher
    params.sign = tiktokSign(path, params, payload || '', appSecret)
    const qs = new URLSearchParams(
      Object.fromEntries(Object.entries(params).map(([key, value]) => [key, String(value)]))
    )
    try {
      const res = await fetch(`${API_HOST}${path}?${qs}`, {
        method,
        headers: {
          'Content-Type': 'application/json',
          'x-tts-access-token': accessToken,
        },
        body: method === 'GET' ? undefined : payload,
      })
      const text = await res.text()
      let data
      try {
        data = JSON.parse(text)
      } catch {
        const err = new Error(`TikTok API non-JSON untuk ${path}`)
        if (!isRetryableTiktokError(err, res.status) || attempt === maxAttempts) throw err
        lastError = err
      }
      if (data) {
        if (Number(data.code) !== 0 && data.code !== '0' && data.code) {
          const err = new Error(data.message || data.msg || `TikTok ${path} error (${data.code})`)
          if (!isRetryableTiktokError(err, res.status, data.code) || attempt === maxAttempts) throw err
          lastError = err
        } else {
          return data.data || data
        }
      }
    } catch (error) {
      lastError = error
      if (!isRetryableTiktokError(error) || attempt === maxAttempts) throw error
    }
    const wait = Math.min(30_000, 1_500 * (2 ** (attempt - 1)))
    console.warn(`TikTok retry ${attempt}/${maxAttempts} ${path} in ${wait}ms: ${lastError?.message || lastError}`)
    await sleep(wait)
  }
  throw lastError || new Error(`TikTok ${path} gagal`)
}

export async function tiktokGetAuthorizedShops(accessToken) {
  const data = await tiktokApi({
    method: 'GET',
    path: '/authorization/202309/shops',
    accessToken,
  })
  const shops = data.shops || data.shop_list || []
  return Array.isArray(shops) ? shops : []
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

function shopTodayIso() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date())
}

function addShopDays(iso, days) {
  const base = ISO_DATE.test(String(iso || '').slice(0, 10))
    ? String(iso).slice(0, 10)
    : shopTodayIso()
  const date = new Date(`${base}T12:00:00+07:00`)
  date.setTime(date.getTime() + Number(days || 0) * 86_400_000)
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(date)
}

export function normalizeTiktokAnalyticsRange(startDate, endDateExclusive, maxDays = 0) {
  const today = shopTodayIso()
  const maxExclusive = addShopDays(today, 1)
  let start = ISO_DATE.test(String(startDate || '').slice(0, 10))
    ? String(startDate).slice(0, 10)
    : addShopDays(today, -29)
  let endEx = ISO_DATE.test(String(endDateExclusive || '').slice(0, 10))
    ? String(endDateExclusive).slice(0, 10)
    : maxExclusive

  if (endEx > maxExclusive) endEx = maxExclusive
  if (start >= endEx) endEx = addShopDays(start, 1)
  if (endEx > maxExclusive) {
    endEx = maxExclusive
    if (start >= endEx) start = addShopDays(endEx, -1)
  }
  if (start >= endEx) {
    start = addShopDays(today, -1)
    endEx = today
  }
  if (start >= endEx) endEx = addShopDays(start, 1)
  const span = Number(maxDays) || 0
  if (span > 0) {
    const minStart = addShopDays(endEx, -span)
    if (start < minStart) start = minStart
  }
  if (start >= endEx) endEx = addShopDays(start, 1)
  return { startDate: start, endDateExclusive: endEx }
}

function analyticsDateQuery(startDate, endDateExclusive, maxDays = 0) {
  const range = normalizeTiktokAnalyticsRange(startDate, endDateExclusive, maxDays)
  return {
    start_date_ge: range.startDate,
    end_date_lt: range.endDateExclusive,
  }
}

export function isTiktokCancelled(status) {
  return CANCELLED_STATUSES.has(String(status || '').toUpperCase())
}

export function isTiktokUnpaid(status) {
  return UNPAID_STATUSES.has(String(status || '').toUpperCase())
}

export function tiktokCountsAsSale(order) {
  if (isTiktokUnpaid(order.status)) return false
  if (!order.paid_time) return false
  return true
}

function tiktokPaymentGmv(payment, { deductTax = true } = {}) {
  const p = payment || {}
  const hargaProduk = Number(p.original_total_product_price) || 0
  const ongkir = Number(p.original_shipping_fee) || 0
  const promoPenjual = (Number(p.seller_discount) || 0)
    + (Number(p.shipping_fee_seller_discount) || 0)
  const subsidiPlatform = (Number(p.platform_discount) || 0)
    + (Number(p.shipping_fee_platform_discount) || 0)
    + (Number(p.shipping_fee_cofunded_discount) || 0)
  const pajak = deductTax ? (Number(p.tax) || 0) : 0
  if (hargaProduk > 0 || ongkir > 0) {
    const gmv = hargaProduk + ongkir - promoPenjual - subsidiPlatform - pajak
    return gmv > 0 ? Math.round(gmv) : 0
  }
  const subtotal = Number(p.sub_total)
  if (Number.isFinite(subtotal) && subtotal > 0) {
    const gmv = subtotal + (Number(p.shipping_fee) || 0) - pajak
    return gmv > 0 ? Math.round(gmv) : 0
  }
  return Math.round(Number(p.total_amount || 0) || 0)
}

export function tiktokOrderAmount(order) {
  if (!tiktokCountsAsSale(order)) return 0
  return tiktokPaymentGmv(order.payment, { deductTax: true })
}

export function tiktokAffiliateGmv(order) {
  // Affiliate Center: Harga x produk + Ongkir - Promosi penjual - Subsidi platform.
  // Pembatalan / pengembalian dana tidak dipotong. Pajak tidak dikurangi.
  return tiktokPaymentGmv(order?.payment, { deductTax: false })
}

export function tiktokLineRefunded(item) {
  return /RETURN|REFUND/.test(String(item?.display_status || item?.package_status || ''))
}

export async function tiktokGetShopPerformance({
  accessToken,
  shopCipher,
  startDate,
  endDateExclusive,
  granularity = '1D',
}) {
  const query = {
    ...analyticsDateQuery(startDate, endDateExclusive, 170),
    granularity,
    currency: 'LOCAL',
  }
  try {
    return await tiktokApi({
      method: 'GET',
      path: '/analytics/202609/shop/performance',
      accessToken,
      shopCipher,
      query,
    })
  } catch (error) {
    if (!/not found|does not exist|not supported|invalid version|404|invalid parameter|lookback window/i.test(error.message || '')) {
      throw error
    }
    return tiktokApi({
      method: 'GET',
      path: '/analytics/202405/shop/performance',
      accessToken,
      shopCipher,
      query,
    })
  }
}

export function tiktokItemCount(order) {
  const items = order.line_items || order.item_list || []
  if (!Array.isArray(items) || items.length === 0) return 0
  return items.reduce((sum, item) => {
    const qty = Number(item.quantity ?? item.sku_count)
    return sum + (Number.isFinite(qty) && qty > 0 ? qty : 1)
  }, 0)
}

export function wibDateFromUnix(unix) {
  const n = Number(unix)
  if (!Number.isFinite(n) || n <= 0) return null
  const ms = n > 1e12 ? n : n * 1000
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date(ms))
}

export async function tiktokSearchOrders({
  accessToken,
  shopCipher,
  createTimeGe,
  createTimeLt,
  updateTimeGe,
  updateTimeLt,
  orderStatus,
  pageToken = '',
}) {
  const query = { page_size: 100 }
  if (pageToken) query.page_token = pageToken
  const body = {}
  if (updateTimeGe != null && updateTimeLt != null) {
    body.update_time_ge = Number(updateTimeGe)
    body.update_time_lt = Number(updateTimeLt)
  } else {
    body.create_time_ge = Number(createTimeGe)
    body.create_time_lt = Number(createTimeLt)
  }
  if (orderStatus) body.order_status = String(orderStatus)
  return tiktokApi({
    method: 'POST',
    path: '/order/202309/orders/search',
    accessToken,
    shopCipher,
    query,
    body,
  })
}

export async function tiktokSearchAffiliateOrders({
  accessToken,
  shopCipher,
  createTimeGe,
  createTimeLt,
  pageToken = '',
  pageSize = 100,
}) {
  const query = { page_size: pageSize }
  if (pageToken) query.page_token = pageToken
  const body = {}
  if (createTimeGe != null) body.create_time_ge = Number(createTimeGe)
  if (createTimeLt != null) body.create_time_lt = Number(createTimeLt)
  return tiktokApi({
    method: 'POST',
    path: '/affiliate_seller/202410/orders/search',
    accessToken,
    shopCipher,
    query,
    body,
  })
}

export async function tiktokGetOrderDetails({ accessToken, shopCipher, ids }) {
  if (!ids?.length) return []
  const data = await tiktokApi({
    method: 'GET',
    path: '/order/202309/orders',
    accessToken,
    shopCipher,
    query: { ids: ids.join(',') },
  })
  return data.orders || data.list || []
}

export async function tiktokGetShopProductsPerformance({
  accessToken,
  shopCipher,
  startDate,
  endDateExclusive,
  pageToken = '',
  pageSize = 100,
  sortField = 'gmv',
  productStatusFilter,
}) {
  const query = {
    ...analyticsDateQuery(startDate, endDateExclusive),
    page_size: pageSize,
    currency: 'LOCAL',
    sort_field: sortField,
    sort_order: 'DESC',
  }
  if (pageToken) query.page_token = pageToken
  if (productStatusFilter) query.product_status_filter = productStatusFilter
  return tiktokApi({
    method: 'GET',
    path: '/analytics/202605/shop_products/performance',
    accessToken,
    shopCipher,
    query,
  })
}

export async function tiktokGetShopVideosPerformance({
  accessToken,
  shopCipher,
  startDate,
  endDateExclusive,
  pageToken = '',
  pageSize = 100,
  accountType = 'AFFILIATE_ACCOUNTS',
  sortField = 'gmv',
}) {
  const query = {
    ...analyticsDateQuery(startDate, endDateExclusive, 30),
    page_size: pageSize,
    currency: 'LOCAL',
    account_type: accountType,
    sort_field: sortField,
    sort_order: 'DESC',
  }
  if (pageToken) query.page_token = pageToken
  return tiktokApi({
    method: 'GET',
    path: '/analytics/202605/shop_videos/performance',
    accessToken,
    shopCipher,
    query,
  })
}

export async function tiktokGetShopLivesPerformance({
  accessToken,
  shopCipher,
  startDate,
  endDateExclusive,
  pageToken = '',
  pageSize = 100,
  accountType = 'AFFILIATE_ACCOUNTS',
  apiVersion = '202509',
  retries,
}) {
  const query = {
    ...analyticsDateQuery(startDate, endDateExclusive, 30),
    page_size: pageSize,
    currency: 'LOCAL',
    account_type: accountType,
  }
  if (pageToken) query.page_token = pageToken
  const path = apiVersion === '202609'
    ? '/analytics/202609/shop_lives/performance'
    : '/analytics/202509/shop_lives/performance'
  return tiktokApi({
    method: 'GET',
    path,
    accessToken,
    shopCipher,
    query,
    retries: retries ?? (apiVersion === '202609' ? 1 : 6),
  })
}

function overviewPercent(value) {
  const text = String(value ?? '').trim()
  if (!text) return 0
  const number = Number(text.replace('%', '').replace(',', '.'))
  if (!Number.isFinite(number)) return 0
  if (text.includes('%')) return number
  return number <= 1 ? number * 100 : number
}

export async function tiktokGetShopLiveOverview({
  accessToken,
  shopCipher,
  startDate,
  endDateExclusive,
}) {
  const data = await tiktokApi({
    method: 'GET',
    path: '/analytics/202508/shop_lives/overview_performance',
    accessToken,
    shopCipher,
    query: {
      ...analyticsDateQuery(startDate, endDateExclusive),
      currency: 'LOCAL',
      granularity: 'ALL',
    },
    retries: 3,
  })
  const interval = data.performance?.intervals?.[0] || {}
  return {
    gmv: Number(interval.gmv?.amount || 0),
    skuOrders: Number(interval.sku_orders || 0),
    unitsSold: Number(interval.units_sold || 0),
    ctr: overviewPercent(interval.click_through_rate),
    ctor: overviewPercent(interval.click_to_order_rate),
    dateStart: interval.start_date || startDate,
    dateEndExclusive: interval.end_date || endDateExclusive,
  }
}

export async function tiktokGetShopLiveOverviewDays({
  accessToken,
  shopCipher,
  startDate,
  endDateExclusive,
}) {
  const data = await tiktokApi({
    method: 'GET',
    path: '/analytics/202508/shop_lives/overview_performance',
    accessToken,
    shopCipher,
    query: {
      ...analyticsDateQuery(startDate, endDateExclusive),
      currency: 'LOCAL',
      granularity: '1D',
    },
    retries: 3,
  })
  return (data.performance?.intervals || []).map((interval) => ({
    date: String(interval.start_date || '').slice(0, 10),
    gmv: Number(interval.gmv?.amount || 0),
    skuOrders: Number(interval.sku_orders || 0),
    unitsSold: Number(interval.units_sold || 0),
    ctr: overviewPercent(interval.click_through_rate),
    ctor: overviewPercent(interval.click_to_order_rate),
  })).filter((day) => day.date).sort((a, b) => a.date.localeCompare(b.date))
}

export async function tiktokGetShopLiveMinutePerformance({
  accessToken,
  shopCipher,
  liveId,
  pageToken = '',
}) {
  const id = String(liveId || '').trim()
  if (!id) throw new Error('live_id TikTok kosong.')
  const query = { currency: 'LOCAL' }
  if (pageToken) query.page_token = pageToken
  return tiktokApi({
    method: 'GET',
    path: `/analytics/202510/shop_lives/${encodeURIComponent(id)}/performance_per_minutes`,
    accessToken,
    shopCipher,
    query,
    retries: 4,
  })
}

export async function tiktokGetShopLiveProductsPerformance({
  accessToken,
  shopCipher,
  liveId,
  sortField = 'gmv',
}) {
  const id = String(liveId || '').trim()
  if (!id) throw new Error('live_id TikTok kosong.')
  return tiktokApi({
    method: 'GET',
    path: `/analytics/202512/shop/${encodeURIComponent(id)}/products_performance`,
    accessToken,
    shopCipher,
    query: {
      sort_field: sortField,
      sort_order: 'DESC',
      currency: 'LOCAL',
    },
  })
}

export async function tiktokGetShopSkusPerformance({
  accessToken,
  shopCipher,
  startDate,
  endDateExclusive,
  pageToken = '',
  pageSize = 100,
  sortField = 'gmv',
  productIds,
}) {
  const query = {
    ...analyticsDateQuery(startDate, endDateExclusive),
    page_size: pageSize,
    currency: 'LOCAL',
    sort_field: sortField,
    sort_order: 'DESC',
  }
  if (pageToken) query.page_token = pageToken
  if (productIds?.length) query.product_ids = productIds.join(',')
  return tiktokApi({
    method: 'GET',
    path: '/analytics/202509/shop_skus/performance',
    accessToken,
    shopCipher,
    query,
  })
}

export async function tiktokGetShopSkuPerformanceDetail({
  accessToken,
  shopCipher,
  skuId,
  startDate,
  endDateExclusive,
}) {
  const id = String(skuId || '').trim()
  if (!id) throw new Error('sku_id TikTok kosong.')
  return tiktokApi({
    method: 'GET',
    path: `/analytics/202509/shop_skus/${encodeURIComponent(id)}/performance`,
    accessToken,
    shopCipher,
    query: {
      ...analyticsDateQuery(startDate, endDateExclusive),
      granularity: 'ALL',
      currency: 'LOCAL',
    },
  })
}

export async function tiktokGetProducts({ accessToken, shopCipher, ids }) {
  if (!ids?.length) return []
  const data = await tiktokApi({
    method: 'GET',
    path: '/product/202309/products',
    accessToken,
    shopCipher,
    query: { ids: ids.map(String).join(',') },
  })
  return data.products || data.list || []
}

export async function tiktokGetProduct({
  accessToken,
  shopCipher,
  productId,
}) {
  const id = String(productId || '').trim()
  if (!id) throw new Error('product_id TikTok kosong.')
  return tiktokApi({
    method: 'GET',
    path: `/product/202309/products/${id}`,
    accessToken,
    shopCipher,
    query: {
      locale: 'id-ID',
      query_options: 'GET_PRODUCT_DETAIL_URL',
    },
  })
}

export async function tiktokSearchReturns({
  accessToken,
  shopCipher,
  createTimeGe,
  createTimeLt,
  pageToken = '',
  pageSize = 50,
}) {
  const query = { page_size: pageSize }
  if (pageToken) query.page_token = pageToken
  const body = {}
  if (createTimeGe != null) body.create_time_ge = Number(createTimeGe)
  if (createTimeLt != null) body.create_time_lt = Number(createTimeLt)
  return tiktokApi({
    method: 'POST',
    path: '/return_refund/202309/returns/search',
    accessToken,
    shopCipher,
    query,
    body,
  })
}

export async function tiktokCreateCompassTask({
  accessToken,
  shopCipher,
  moduleType,
  windowType,
  endDay,
  planType,
}) {
  const body = {
    module_type: moduleType,
    window_type: windowType,
    end_day: Number(String(endDay).replace(/-/g, '')),
  }
  if (moduleType !== 'BASE' && planType) body.plan_type = planType
  return tiktokApi({
    method: 'POST',
    path: '/affiliate_seller/202603/compass/offline_task',
    accessToken,
    shopCipher,
    body,
    retries: 2,
  })
}

export async function tiktokListCompassTasks({ accessToken, shopCipher, docType }) {
  return tiktokApi({
    method: 'GET',
    path: '/affiliate_seller/202603/compass/offline_tasks',
    accessToken,
    shopCipher,
    query: { doc_type: docType },
    retries: 2,
  })
}

export async function tiktokDownloadCompassFile({ accessToken, shopCipher, taskId }) {
  return tiktokApi({
    method: 'GET',
    path: `/affiliate_seller/202603/compass/offline_tasks/${taskId}/file`,
    accessToken,
    shopCipher,
    retries: 0,
  })
}

export async function tiktokSearchSampleApplications({
  accessToken,
  shopCipher,
  pageToken = '',
  pageSize = 50,
  status,
  createTimeGe,
  createTimeLt,
}) {
  const query = { page_size: pageSize }
  if (pageToken) query.page_token = pageToken
  const body = {}
  if (status) body.status = status
  if (createTimeGe != null) body.create_time_ge = Number(createTimeGe)
  if (createTimeLt != null) body.create_time_lt = Number(createTimeLt)
  return tiktokApi({
    method: 'POST',
    path: '/affiliate_seller/202508/sample_applications/search',
    accessToken,
    shopCipher,
    query,
    body,
    retries: 1,
  })
}

export async function tiktokGetMarketplaceCreator({
  accessToken,
  shopCipher,
  creatorUserId,
  dataGroups = 'BASIC_CREATOR_INFORMATION,CONTENT_PERFORMANCE,FOLLOWER_INFORMATION',
}) {
  return tiktokApi({
    method: 'GET',
    path: `/affiliate_seller/202608/marketplace_creators/${encodeURIComponent(creatorUserId)}`,
    accessToken,
    shopCipher,
    query: { data_groups: dataGroups },
  })
}

export async function tiktokListConversations({
  accessToken,
  shopCipher,
  pageToken = '',
  pageSize = 50,
  conversationStatus = 'ALL',
}) {
  const query = {
    page_size: pageSize,
    only_need_conversation_id: false,
    conversation_status: conversationStatus,
  }
  if (pageToken) query.page_token = pageToken
  return tiktokApi({
    method: 'GET',
    path: '/affiliate_seller/202412/conversations',
    accessToken,
    shopCipher,
    query,
  })
}

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}
