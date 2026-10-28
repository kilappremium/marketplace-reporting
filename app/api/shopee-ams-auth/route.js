import crypto from 'crypto'

export const dynamic = 'force-dynamic'
import {
  getAmsConnectionStatus,
  saveAmsShopConnection,
} from '../../../lib/marketplace/providers/shopee.js'
import { getAmsPartnerCreds } from '../../../lib/marketplace/shopeePartner.js'

function amsRedirectUri() {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL
  if (!appUrl) {
    throw new Error('NEXT_PUBLIC_APP_URL is not set.')
  }
  return `${appUrl.replace(/\/$/, '')}/shopee-ams-auth`
}

function amsAuthUrl() {
  const { partnerId, partnerKey } = getAmsPartnerCreds()
  const redirectUri = amsRedirectUri()
  const timestamp = Math.floor(Date.now() / 1000)
  const path = '/api/v2/shop/auth_partner'
  const sign = crypto.createHmac('sha256', partnerKey).update(`${partnerId}${path}${timestamp}`).digest('hex')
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
    const status = await getAmsConnectionStatus()
    return Response.json({
      ...status,
      redirect_uri: process.env.NEXT_PUBLIC_APP_URL
        ? `${process.env.NEXT_PUBLIC_APP_URL.replace(/\/$/, '')}/shopee-ams-auth`
        : null,
    })
  }

  try {
    getAmsPartnerCreds()
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 })
  }

  if (action === 'get_url') {
    return Response.json({
      auth_url: amsAuthUrl(),
      partner_id: process.env.SHOPEE_AMS_PARTNER_ID,
      redirect_uri: amsRedirectUri(),
    })
  }

  if (action === 'exchange_token') {
    const code = searchParams.get('code')
    const shop_id = searchParams.get('shop_id')

    if (!code || !shop_id) {
      return Response.json({ error: 'code dan shop_id wajib ada' }, { status: 400 })
    }

    const { partnerId, partnerKey } = getAmsPartnerCreds()
    const timestamp = Math.floor(Date.now() / 1000)
    const path = '/api/v2/auth/token/get'
    const sign = crypto.createHmac('sha256', partnerKey).update(`${partnerId}${path}${timestamp}`).digest('hex')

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
      const saved = await saveAmsShopConnection({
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
    return Response.redirect(amsAuthUrl(), 302)
  }

  return Response.json({
    status: 'Shopee Affiliate Auth API aktif',
    partner_id: process.env.SHOPEE_AMS_PARTNER_ID || null,
    partner_key_exists: Boolean(process.env.SHOPEE_AMS_PARTNER_KEY),
  })
}
