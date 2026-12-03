import { fetchShopLiveStreams } from '../../../lib/tiktokShopLiveStream'

export const dynamic = 'force-dynamic'

export async function GET(request) {
  const username = new URL(request.url).searchParams.get('username') || ''
  try {
    const result = await fetchShopLiveStreams(username)
    return Response.json({
      success: true,
      updatedAt: new Date().toISOString(),
      streams: result.streams,
    }, {
      headers: { 'Cache-Control': 'no-store' },
    })
  } catch (error) {
    return Response.json({ error: error.message }, { status: 400 })
  }
}
