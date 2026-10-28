import {
  callback,
  connect,
  getTiktokConnectionStatus,
} from '../../../lib/marketplace/providers/tiktok.js'
import {
  extractTiktokAuthCode,
  tiktokRedirectUri,
} from '../../../lib/marketplace/tiktokShop.js'

export const dynamic = 'force-dynamic'

function json(data, status = 200) {
  return Response.json(data, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  })
}

function successPayload(result) {
  return {
    success: true,
    connected: true,
    shop_id: result.shop_id,
    shop_name: result.shop_name,
    redirect_uri: tiktokRedirectUri(),
  }
}

export async function GET(request) {
  const { searchParams } = new URL(request.url)
  const action = searchParams.get('action') || ''
  const code = searchParams.get('code') || searchParams.get('auth_code') || ''

  console.log('TikTok Shop auth GET', {
    action: action || null,
    hasCode: Boolean(code),
    keys: Array.from(searchParams.keys()),
  })

  try {
    if (action === 'status') {
      const status = await getTiktokConnectionStatus()
      return json(status)
    }

    if (action === 'get_url') {
      const result = await connect()
      return json({
        auth_url: result.authUrl,
        redirect_uri: result.redirectUri,
      })
    }

    if (action === 'exchange_token' || (code && !action)) {
      const result = await callback({ searchParams })
      if (!action && result.redirect) {
        return Response.redirect(result.redirect, 302)
      }
      return json(successPayload(result))
    }

    return json({ status: 'TikTok Shop Auth API aktif', redirect_uri: tiktokRedirectUri() })
  } catch (err) {
    if (code && !action) {
      const appUrl = String(process.env.NEXT_PUBLIC_APP_URL || '').replace(/\/$/, '')
      const fail = `${appUrl}/tiktok-shop-auth?error=${encodeURIComponent(err.message)}`
      return Response.redirect(fail, 302)
    }
    return json({ error: err.message }, 400)
  }
}

export async function POST(request) {
  try {
    const body = await request.json().catch(() => ({}))
    const code = extractTiktokAuthCode(body.code || body.auth_code || body.url || '')
    if (!code) {
      return json({ error: 'Tempel authorization code atau URL yang berisi code=.' }, 400)
    }
    const searchParams = new URLSearchParams({ code })
    const result = await callback({ searchParams })
    return json(successPayload(result))
  } catch (err) {
    return json({ error: err.message }, 400)
  }
}
