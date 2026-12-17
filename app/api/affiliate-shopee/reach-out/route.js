import { actorOf, requireAffiliateUser } from '../../../../lib/affiliate-shopee/access'
import { parseUsernameList, todayWib } from '../../../../lib/affiliate-shopee/parse'
import { addReachOut, listReachOut, setReachStatus } from '../../../../lib/affiliate-shopee/store'

export const dynamic = 'force-dynamic'

function jsonError(err) {
  return Response.json({ error: err.message || 'Terjadi kesalahan.' }, { status: err.status || 500 })
}

export async function GET(request) {
  try {
    const { isAdmin, user } = await requireAffiliateUser()
    const { searchParams } = request.nextUrl
    const rows = await listReachOut({
      from: searchParams.get('from') || undefined,
      to: searchParams.get('to') || undefined,
      isAdmin,
      user: actorOf(user),
    })
    return Response.json({ rows }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    return jsonError(err)
  }
}

export async function POST(request) {
  try {
    const { user } = await requireAffiliateUser()
    const body = await request.json()
    if (body.preview && body.text != null) {
      return Response.json({ rows: parseUsernameList(body.text, body.tanggal || todayWib()) })
    }
    if (body.action === 'status') {
      const row = await setReachStatus({ id: body.id, status: body.status })
      return Response.json({ ok: true, row })
    }
    const items = Array.isArray(body.rows) ? body.rows : [body]
    const saved = []
    const warnings = []
    for (const row of items) {
      const result = await addReachOut({
        tanggal: row.tanggal || todayWib(),
        username: row.username,
        kategori: row.kategori,
        program: row.program || body.program,
        kontak: row.kontak,
        alamat: row.alamat,
        user: actorOf(user),
        source: body.source || 'form',
      })
      saved.push(result.row)
      if (result.blacklist) warnings.push(result.blacklist)
    }
    return Response.json({ ok: true, saved, warnings })
  } catch (err) {
    return jsonError(err)
  }
}
