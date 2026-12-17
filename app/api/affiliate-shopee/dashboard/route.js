import { actorOf, requireAffiliateUser } from '../../../../lib/affiliate-shopee/access'
import { parseDashboardPaste } from '../../../../lib/affiliate-shopee/parse'
import { listDashboard, missingDashboardDates, upsertDashboard } from '../../../../lib/affiliate-shopee/store'

export const dynamic = 'force-dynamic'

function jsonError(err) {
  return Response.json({ error: err.message || 'Terjadi kesalahan.' }, { status: err.status || 500 })
}

export async function GET(request) {
  try {
    await requireAffiliateUser()
    const { searchParams } = request.nextUrl
    const from = searchParams.get('from') || undefined
    const to = searchParams.get('to') || undefined
    const rows = await listDashboard({ from, to })
    const missing = await missingDashboardDates(from)
    return Response.json({ rows, missing }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    return jsonError(err)
  }
}

export async function POST(request) {
  try {
    const { user } = await requireAffiliateUser()
    const body = await request.json()
    if (body.preview && body.text != null) {
      return Response.json({ rows: parseDashboardPaste(body.text, body.tanggal) })
    }
    const items = Array.isArray(body.rows) ? body.rows : [body]
    const saved = []
    for (const row of items) {
      saved.push(await upsertDashboard(row, { user: actorOf(user), source: body.source || 'form' }))
    }
    return Response.json({ ok: true, saved })
  } catch (err) {
    return jsonError(err)
  }
}
