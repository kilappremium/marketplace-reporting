import { getProvider } from '../../../lib/marketplace/service.js'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

export async function POST(request) {
  try {
    const body = await request.json().catch(() => ({}))
    const dateStart = body.dateStart || body.tanggal_start || undefined
    const dateEnd = body.dateEnd || body.tanggal_end || undefined
    const liveOnly = body.mode !== 'full' && body.live !== false
    const withCompass = body.withCompass === true
    const result = liveOnly
      ? await getProvider('tiktok').refreshAffiliateCenterLive({
        dateStart,
        dateEnd,
        allowCreate: false,
        skipCompassFile: !withCompass,
        download: withCompass,
        withContent: body.withContent === true,
      })
      : await getProvider('tiktok').syncAffiliate({ dateStart, dateEnd })
    return Response.json({
      ...result,
      message: liveOnly
        ? `Live Affiliate Center · GMV Rp ${(result.gmv || 0).toLocaleString('id-ID')} · ${result.creatorCount || result.creators || 0} kreator`
        : `GMV Rp ${(result.gmv || 0).toLocaleString('id-ID')} · ${result.orders || 0} pesanan · ${result.creators || 0} kreator`,
    }, {
      headers: { 'Cache-Control': 'no-store' },
    })
  } catch (err) {
    return Response.json({ error: err.message }, { status: 400 })
  }
}

export async function GET() {
  return Response.json({ status: 'TikTok Affiliate Sync API aktif' })
}
