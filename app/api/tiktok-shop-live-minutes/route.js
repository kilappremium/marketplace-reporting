import { getProvider } from '../../../lib/marketplace/service.js'

export const dynamic = 'force-dynamic'

export async function POST(request) {
  try {
    const body = await request.json()
    const tiktok = getProvider('tiktok')
    const series = await tiktok.fetchTiktokShopLiveMinutes({ lives: body?.lives || [] })
    return Response.json({ series }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    return Response.json({ error: err.message }, { status: 400 })
  }
}
