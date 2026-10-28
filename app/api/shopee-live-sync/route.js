import { getProvider } from '../../../lib/marketplace/service.js'

export const dynamic = 'force-dynamic'

export async function POST(request) {
  try {
    const body = await request.json().catch(() => ({}))
    const result = await getProvider('shopee').syncLivestream({
      period: body.period || '30d',
      dateStart: body.tanggal_start || body.dateStart || undefined,
      dateEnd: body.tanggal_end || body.dateEnd || undefined,
      shareUrl: body.shareUrl || body.url || body.link || undefined,
      sessionId: body.sessionId || body.session_id || undefined,
    })
    const owned = result.sessions || 0
    const message = owned
      ? `${owned} sesi toko dari API Live (${result.inserted || 0} baru, ${result.updated || 0} diperbarui)`
      : `API Live terhubung. ${result.checked || 0} kandidat dicek, 0 sesi milik toko. Tempel link share Live dari Seller Centre (session=...).`
    return Response.json({
      ...result,
      message,
      periode: `${result.dateStart} s/d ${result.dateEnd}`,
    }, {
      headers: { 'Cache-Control': 'no-store' },
    })
  } catch (err) {
    return Response.json({ error: err.message }, { status: 400 })
  }
}

export async function GET() {
  return Response.json({ status: 'Shopee Live Sync API aktif' })
}
