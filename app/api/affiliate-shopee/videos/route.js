import { actorOf, requireAffiliateUser } from '../../../../lib/affiliate-shopee/access'
import { parseVideoPaste } from '../../../../lib/affiliate-shopee/parse'
import {
  applyVideoStatusRange,
  countVideoPerf,
  listVideoPerf,
  listVideos,
  setVideoPerfSnapshot,
  setVideoStatus,
  upsertVideoPerf,
} from '../../../../lib/affiliate-shopee/store'

export const dynamic = 'force-dynamic'

function jsonError(err) {
  return Response.json({ error: err.message || 'Terjadi kesalahan.' }, { status: err.status || 500 })
}

export async function GET(request) {
  try {
    const { isAdmin } = await requireAffiliateUser()
    const { searchParams } = request.nextUrl
    const from = searchParams.get('from') || undefined
    const to = searchParams.get('to') || undefined
    if (searchParams.get('master') === '1') {
      const rows = await listVideos({ status: searchParams.get('status') || undefined })
      return Response.json({ rows, canClassify: isAdmin }, { headers: { 'Cache-Control': 'no-store' } })
    }
    const [rows, counts] = await Promise.all([
      listVideoPerf({
        from,
        to,
        status: searchParams.get('status') || undefined,
      }),
      countVideoPerf({ from, to }),
    ])
    return Response.json({ rows, counts, canClassify: isAdmin }, { headers: { 'Cache-Control': 'no-store' } })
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
    const classify = body.classify === 'baru' || body.classify === 'lama' ? body.classify : ''
    const items = Array.isArray(body.rows) ? body.rows : [body]
    const saved = []
    for (const row of items) {
      const result = await upsertVideoPerf(row, { user: actorOf(user), source: body.source || 'form' })
      const perf = result.row
      if (classify && perf?.id) {
        if (isAdmin && perf.video?.id && row.tanggal) {
          await applyVideoStatusRange({
            videoId: perf.video.id,
            status: classify,
            from: row.tanggal,
            to: row.tanggal,
            user: actorOf(user),
          })
        } else {
          await setVideoPerfSnapshot(perf.id, classify)
        }
      }
      saved.push(result)
    }
    return Response.json({ ok: true, saved })
  } catch (err) {
    return jsonError(err)
  }
}
