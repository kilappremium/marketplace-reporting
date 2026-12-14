import { getProvider } from '../../../lib/marketplace/service.js'

export const dynamic = 'force-dynamic'
export const maxDuration = 120

function isLiveNowRequest(source) {
  const mode = String(source.mode || '').toLowerCase()
  return source.liveNow === true || source.live === true || mode === 'live'
}

async function runSync(source) {
  const shopee = getProvider('shopee')
  if (isLiveNowRequest(source)) {
    return shopee.fetchShopeeLiveNow({
      sessionId: source.sessionId || source.session_id,
      shareUrl: source.shareUrl || source.url || source.link,
    })
  }
  return shopee.syncLivestream({
    period: source.period || '30d',
    dateStart: source.tanggal_start || source.dateStart || undefined,
    dateEnd: source.tanggal_end || source.dateEnd || undefined,
    shareUrl: source.shareUrl || source.url || source.link || undefined,
    sessionId: source.sessionId || source.session_id || undefined,
  })
}

export async function POST(request) {
  try {
    const body = await request.json().catch(() => ({}))
    const result = await runSync(body)
    const owned = result.sessions || result.liveNow || 0
    const message = result.message || (owned
      ? `${owned} sesi toko dari API Live (${result.inserted || 0} baru, ${result.updated || 0} diperbarui)`
      : `API Live terhubung. ${result.checked || 0} kandidat dicek, 0 sesi milik toko. Tempel link share Live dari Seller Centre (session=...).`)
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
