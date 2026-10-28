import crypto from 'crypto'

export const dynamic = 'force-dynamic'
import {
  getAdsConnectionStatus,
  saveAdsShopConnection,
} from '../../../lib/marketplace/providers/shopee.js'
import { getAdsPartnerCreds } from '../../../lib/marketplace/shopeePartner.js'

function adsRedirectUri() {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL
  if (!appUrl) {
    throw new Error('NEXT_PUBLIC_APP_URL is not set.')
  }
  return `${appUrl.replace(/\/$/, '')}/shopee-auth`
}

function adsAuthUrl() {
  const { partnerId, partnerKey } = getAdsPartnerCreds()
  const redirectUri = adsRedirectUri()
  const timestamp = Math.floor(Date.now() / 1000)
  const path = '/api/v2/shop/auth_partner'
  const baseStr = `${partnerId}${path}${timestamp}`
  const sign = crypto.createHmac('sha256', partnerKey).update(baseStr).digest('hex')
  return (
    `https://partner.shopeemobile.com${path}` +
    `?partner_id=${partnerId}` +
    `&timestamp=${timestamp}` +
    `&sign=${sign}` +
    `&redirect=${encodeURIComponent(redirectUri)}`
  )
}

export async function GET(request) {
  const { searchParams } = new URL(request.url)
  const action = searchParams.get('action')

  if (action === 'status') {
    const status = await getAdsConnectionStatus()
    return Response.json({
      ...status,
      redirect_uri: process.env.NEXT_PUBLIC_APP_URL
        ? `${process.env.NEXT_PUBLIC_APP_URL.replace(/\/$/, '')}/shopee-auth`
        : null,
    })
  }

  try {
    getAdsPartnerCreds()
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 })
  }

  if (action === 'get_url') {
    return Response.json({
      auth_url: adsAuthUrl(),
      partner_id: process.env.SHOPEE_ADS_PARTNER_ID,
      redirect_uri: adsRedirectUri(),
    })
  }

  if (action === 'exchange_token') {
    const code = searchParams.get('code')
    const shop_id = searchParams.get('shop_id')

    if (!code || !shop_id) {
      return Response.json({ error: 'code dan shop_id wajib ada' }, { status: 400 })
    }

    const { partnerId, partnerKey } = getAdsPartnerCreds()
    const timestamp = Math.floor(Date.now() / 1000)
    const path = '/api/v2/auth/token/get'
    const baseStr = `${partnerId}${path}${timestamp}`
    const sign = crypto.createHmac('sha256', partnerKey).update(baseStr).digest('hex')

    const res = await fetch(
      `https://partner.shopeemobile.com${path}?partner_id=${partnerId}&timestamp=${timestamp}&sign=${sign}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code,
          shop_id: Number(shop_id),
          partner_id: Number(partnerId),
        }),
      }
    )
    const data = await res.json()

    if (data.error && data.error !== '') {
      return Response.json({ error: data.message || data.error, detail: data }, { status: 400 })
    }

    try {
      const saved = await saveAdsShopConnection({
        shop_id,
        access_token: data.access_token,
        refresh_token: data.refresh_token,
        expire_in: data.expire_in,
      })
      return Response.json({
        connected: true,
        shop_id: saved.shop_id,
        partner_id: saved.partner_id,
        expire_in: data.expire_in,
      })
    } catch (err) {
      return Response.json({ error: err.message }, { status: 400 })
    }
  }

  if (action === 'auth_url') {
    return Response.redirect(adsAuthUrl(), 302)
  }

  return Response.json({
    status: 'Shopee Ads Auth API aktif',
    partner_id: process.env.SHOPEE_ADS_PARTNER_ID || null,
    partner_key_exists: Boolean(process.env.SHOPEE_ADS_PARTNER_KEY),
  })
}
