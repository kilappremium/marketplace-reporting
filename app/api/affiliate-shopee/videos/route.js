import { actorOf, requireAffiliateUser } from '../../../../lib/affiliate-shopee/access'
import { parseVideoPaste } from '../../../../lib/affiliate-shopee/parse'
import { applyVideoStatusRange, listVideoPerf, setVideoStatus, upsertVideoPerf } from '../../../../lib/affiliate-shopee/store'

export const dynamic = 'force-dynamic'

function jsonError(err) {
  return Response.json({ error: err.message || 'Terjadi kesalahan.' }, { status: err.status || 500 })
}

export async function GET(request) {
  try {
    await requireAffiliateUser()
    const { searchParams } = request.nextUrl
    const rows = await listVideoPerf({
      from: searchParams.get('from') || undefined,
      to: searchParams.get('to') || undefined,
      status: searchParams.get('status') || undefined,
    })
    return Response.json({ rows }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    return jsonError(err)
  }
}

export async function POST(request) {
  try {
    const { user, isAdmin } = await requireAffiliateUser()
    const body = await request.json()
    if (body.preview && body.text != null) {
      return Response.json({ rows: parseVideoPaste(body.text, body.tanggal) })
    }
    if (body.action === 'status') {
      if (!isAdmin) {
        const err = new Error('Hanya admin yang boleh set status video.')
        err.status = 403
        throw err
      }
      if (body.from && body.to) {
        const row = await applyVideoStatusRange({
          videoId: body.video_id,
          status: body.status,
          from: body.from,
          to: body.to,
          user: actorOf(user),
        })
        return Response.json({ ok: true, row })
      }
      const row = await setVideoStatus({ videoId: body.video_id, status: body.status, user: actorOf(user) })
      return Response.json({ ok: true, row })
    }
    const items = Array.isArray(body.rows) ? body.rows : [body]
    const saved = []
    for (const row of items) {
      saved.push(await upsertVideoPerf(row, { user: actorOf(user), source: body.source || 'form' }))
    }
    return Response.json({ ok: true, saved })
  } catch (err) {
    return jsonError(err)
  }
}
