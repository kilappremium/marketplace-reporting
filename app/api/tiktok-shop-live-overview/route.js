import { getProvider } from '../../../lib/marketplace/service.js'

export const dynamic = 'force-dynamic'

export async function GET(request) {
  const url = new URL(request.url)
  try {
    const tiktok = getProvider('tiktok')
    const result = await tiktok.fetchTiktokShopLiveOverview({
      dateStart: url.searchParams.get('dateStart') || '',
      dateEnd: url.searchParams.get('dateEnd') || '',
    })
    return Response.json(result, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    return Response.json({ error: err.message }, { status: 400 })
  }
}
