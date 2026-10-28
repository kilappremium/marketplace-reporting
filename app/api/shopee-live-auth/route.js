import crypto from 'crypto'
import {
  getLiveConnectionStatus,
  saveLiveShopConnection,
} from '../../../lib/marketplace/providers/shopee.js'
import { getLivePartnerCreds } from '../../../lib/marketplace/shopeePartner.js'

export const dynamic = 'force-dynamic'

function liveRedirectUri() {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL
  if (!appUrl) {
    throw new Error('NEXT_PUBLIC_APP_URL is not set.')
  }
  return `${appUrl.replace(/\/$/, '')}/shopee-live-auth`
}

function partnerSign(path, partnerId, partnerKey) {
  const timestamp = Math.floor(Date.now() / 1000)
  const sign = crypto.createHmac('sha256', partnerKey).update(`${partnerId}${path}${timestamp}`).digest('hex')
  return { timestamp, sign }
}

function liveShopAuthUrl() {
  const { partnerId, partnerKey } = getLivePartnerCreds()
  const redirectUri = liveRedirectUri()
  const path = '/api/v2/shop/auth_partner'
  const { timestamp, sign } = partnerSign(path, partnerId, partnerKey)
  return (
    `https://partner.shopeemobile.com${path}` +
    `?partner_id=${partnerId}` +
    `&timestamp=${timestamp}` +
    `&sign=${sign}` +
    `&redirect=${encodeURIComponent(redirectUri)}`
  )
}

function liveSellerAuthUrl() {
  const { partnerId } = getLivePartnerCreds()
  const redirectUri = liveRedirectUri()
  return (
    `https://open.shopee.com/auth` +
    `?partner_id=${encodeURIComponent(partnerId)}` +
    `&auth_type=seller` +
    `&response_type=code` +
    `&redirect_uri=${encodeURIComponent(redirectUri)}`
  )
}

async function shopeeSignedPost(path, body) {
  const { partnerId, partnerKey } = getLivePartnerCreds()
  const { timestamp, sign } = partnerSign(path, partnerId, partnerKey)
  const res = await fetch(
    `https://partner.shopeemobile.com${path}?partner_id=${partnerId}&timestamp=${timestamp}&sign=${sign}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }
  )
  return res.json()
}

function pickShopId(searchParams, tokenData) {
  const fromQuery = String(searchParams.get('shop_id') || searchParams.get('shopid') || '').trim()
  if (fromQuery) return fromQuery
  const list = tokenData?.shop_id_list || tokenData?.response?.shop_id_list
  if (Array.isArray(list) && list[0]) return String(list[0])
  const shopId = tokenData?.shop_id || tokenData?.response?.shop_id
  if (shopId) return String(shopId)
  return ''
}

function pickUserId(searchParams, tokenData) {
  const fromQuery = String(
    searchParams.get('user_id') || searchParams.get('main_account_id') || ''
  ).trim()
  if (fromQuery) return fromQuery
  const list = tokenData?.user_id_list || tokenData?.response?.user_id_list
  if (Array.isArray(list) && list[0]) return String(list[0])
  const userId = tokenData?.user_id || tokenData?.response?.user_id
  if (userId) return String(userId)
  const mainId = tokenData?.main_account_id || tokenData?.response?.main_account_id
  if (mainId) return String(mainId)
  return ''
}

export async function GET(request) {
  const { searchParams } = new URL(request.url)
  const action = searchParams.get('action')

  if (action === 'status') {
    const status = await getLiveConnectionStatus()
    let redirect_uri = null
    try {
      redirect_uri = liveRedirectUri()
    } catch {
      redirect_uri = null
    }
    return Response.json({
      ...status,
      redirect_uri,
    })
  }

  try {
    getLivePartnerCreds()
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 })
  }

  if (action === 'get_url') {
    return Response.json({
      auth_url: liveSellerAuthUrl(),
      shop_auth_url: liveShopAuthUrl(),
      partner_id: process.env.SHOPEE_LIVE_PARTNER_ID,
      redirect_uri: liveRedirectUri(),
    })
  }

  if (action === 'auth_url' || action === 'auth_url_live') {
    return Response.redirect(liveSellerAuthUrl(), 302)
  }

  if (action === 'shop_auth_url') {
    return Response.redirect(liveShopAuthUrl(), 302)
  }

  if (action === 'exchange_token') {
    const code = searchParams.get('code')
    const shopIdParam = searchParams.get('shop_id')
    const userIdParam = searchParams.get('user_id') || searchParams.get('main_account_id')
    if (!code) {
      return Response.json({ error: 'code wajib ada' }, { status: 400 })
    }

    const { partnerId } = getLivePartnerCreds()
    const publicBody = {
      code,
      partner_id: Number(partnerId),
    }
    if (shopIdParam) publicBody.shop_id = Number(shopIdParam)
    else if (userIdParam) publicBody.main_account_id = Number(userIdParam)

    let data = await shopeeSignedPost('/api/v2/public/get_access_token', publicBody)

    if ((data.error && data.error !== '') && shopIdParam) {
      data = await shopeeSignedPost('/api/v2/auth/token/get', {
        code,
        shop_id: Number(shopIdParam),
        partner_id: Number(partnerId),
      })
    }

    if (data.error && data.error !== '') {
      return Response.json({ error: data.message || data.error, detail: data }, { status: 400 })
    }

    const token = data.response && typeof data.response === 'object' ? { ...data, ...data.response } : data
    const user_id = pickUserId(searchParams, token)
    const shop_id = pickShopId(searchParams, token) || user_id
    if (!shop_id) {
      return Response.json({
        error: 'Shopee tidak mengirim shop_id atau user_id. Authorize ulang via Login Seller.',
        detail: data,
      }, { status: 400 })
    }

    try {
      const saved = await saveLiveShopConnection({
        shop_id,
        user_id,
        access_token: token.access_token,
        refresh_token: token.refresh_token,
        expire_in: token.expire_in,
      })
      return Response.json({
        connected: true,
        shop_id: saved.shop_id,
        user_id: user_id || null,
        partner_id: saved.partner_id,
        expire_in: token.expire_in,
      })
    } catch (err) {
      return Response.json({ error: err.message }, { status: 400 })
    }
  }

  return Response.json({
    status: 'Shopee Livestream Auth API aktif',
    partner_id: process.env.SHOPEE_LIVE_PARTNER_ID || null,
    partner_key_exists: Boolean(process.env.SHOPEE_LIVE_PARTNER_KEY),
  })
}
