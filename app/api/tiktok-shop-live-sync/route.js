import { getProvider } from '../../../lib/marketplace/service.js'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

function parseDates(source) {
  return {
    dateStart: source.dateStart || source.tanggal_start || undefined,
    dateEnd: source.dateEnd || source.tanggal_end || undefined,
    accountTypes: source.accountTypes || undefined,
  }
}

function isLiveNowRequest(source) {
  const mode = String(source.mode || '').toLowerCase()
  return source.liveNow === true || source.live === true || mode === 'live'
}

async function runSync(source) {
  const tiktok = getProvider('tiktok')
  if (isLiveNowRequest(source)) {
    return tiktok.fetchTiktokShopLiveNow({
      lookbackDays: source.lookbackDays,
    })
  }
  return tiktok.syncLivestream(parseDates(source))
}

export async function POST(request) {
  try {
    const body = await request.json().catch(() => ({}))
    const result = await runSync(body)
    return Response.json({
      ...result,
      periode: `${result.dateStart} s/d ${result.dateEnd}`,
    }, {
      headers: { 'Cache-Control': 'no-store' },
    })
  } catch (err) {
    return Response.json({ error: err.message }, { status: 400 })
  }
}

export async function GET(request) {
  const secret = process.env.CRON_SECRET
  const auth = request.headers.get('authorization') || ''
  const url = new URL(request.url)
  const token = url.searchParams.get('token') || ''
  const authorized = Boolean(secret) && (auth === `Bearer ${secret}` || token === secret)
  if (!authorized) {
    return Response.json({ status: 'TikTok Shop Live Sync API aktif' })
  }
  try {
    const result = await runSync({
      mode: url.searchParams.get('mode') || undefined,
      live: url.searchParams.get('live') === '1',
      dateStart: url.searchParams.get('dateStart') || undefined,
      dateEnd: url.searchParams.get('dateEnd') || undefined,
    })
    return Response.json({
      ...result,
      periode: `${result.dateStart} s/d ${result.dateEnd}`,
    }, {
      headers: { 'Cache-Control': 'no-store' },
    })
  } catch (err) {
    return Response.json({ error: err.message }, { status: 400 })
  }
}
