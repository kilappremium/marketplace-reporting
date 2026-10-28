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

export async function tiktokApi({
  method = 'GET',
  path,
  accessToken,
  shopCipher,
  query = {},
  body,
}) {
  const { appKey, appSecret } = getTiktokShopCreds()
  const timestamp = String(Math.floor(Date.now() / 1000))
  const params = {
    app_key: appKey,
    timestamp,
    ...query,
  }
  if (shopCipher) params.shop_cipher = shopCipher
  const payload = body === undefined ? undefined : JSON.stringify(body)
  params.sign = tiktokSign(path, params, payload || '', appSecret)
  const qs = new URLSearchParams(
    Object.fromEntries(Object.entries(params).map(([key, value]) => [key, String(value)]))
  )
  const res = await fetch(`${API_HOST}${path}?${qs}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      'x-tts-access-token': accessToken,
    },
    body: method === 'GET' ? undefined : payload,
  })
  let data
  try {
    data = await res.json()
  } catch {
    throw new Error(`TikTok API non-JSON untuk ${path}`)
  }
  if (Number(data.code) !== 0 && data.code !== '0' && data.code) {
    throw new Error(data.message || data.msg || `TikTok ${path} error (${data.code})`)
  }
  return data.data || data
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

export function isTiktokCancelled(status) {
  return CANCELLED_STATUSES.has(String(status || '').toUpperCase())
}

export function isTiktokUnpaid(status) {
  return UNPAID_STATUSES.has(String(status || '').toUpperCase())
}

export function tiktokOrderAmount(order) {
  if (isTiktokCancelled(order.status) || isTiktokUnpaid(order.status)) return 0
  const payment = order.payment || {}
  const raw = payment.total_amount ?? payment.original_total_product_price ?? order.total_amount ?? 0
  return Number(raw) || 0
}

export function tiktokItemCount(order) {
  const items = order.line_items || order.item_list || []
  if (!Array.isArray(items) || items.length === 0) return 0
  return items.reduce((sum, item) => sum + (Number(item.quantity || item.sku_count) || 0), 0)
}

export function wibDateFromUnix(unix) {
  const n = Number(unix)
  if (!Number.isFinite(n) || n <= 0) return null
  const ms = n > 1e12 ? n : n * 1000
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date(ms))
}

export async function tiktokSearchOrders({ accessToken, shopCipher, createTimeGe, createTimeLt, pageToken = '' }) {
  const body = {
    page_size: 100,
    create_time_ge: Number(createTimeGe),
    create_time_lt: Number(createTimeLt),
  }
  if (pageToken) body.page_token = pageToken
  return tiktokApi({
    method: 'POST',
    path: '/order/202309/orders/search',
    accessToken,
    shopCipher,
    body,
  })
}

export async function tiktokGetOrderDetails({ accessToken, shopCipher, ids }) {
  if (!ids?.length) return []
  const data = await tiktokApi({
    method: 'POST',
    path: '/order/202309/orders/detail/query',
    accessToken,
    shopCipher,
    body: { ids },
  })
  return data.orders || data.list || []
}

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}
