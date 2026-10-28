import { getProvider } from '../../../../lib/marketplace/service.js'

export async function GET(request) {

  console.log("=== CALLBACK MASUK ===")

  const { searchParams } = new URL(request.url)

  console.log(searchParams.toString())

  let providerName = searchParams.get('provider')
  const hasTiktokCode = Boolean(searchParams.get('code') || searchParams.get('auth_code'))
  if (!providerName && hasTiktokCode && !searchParams.get('shop_id')) {
    providerName = 'tiktok'
  }

  if (!providerName) {
    return Response.json(
      { error: 'Query parameter "provider" is required.' },
      { status: 400 }
    )
  }

  try {
    const provider = getProvider(providerName)
    const result = await provider.callback({ searchParams })
    if (result?.redirect) {
      return Response.redirect(result.redirect, 302)
    }
    return Response.json(result)
  } catch (err) {
    return Response.json({ error: err.message }, { status: 400 })
  }
}