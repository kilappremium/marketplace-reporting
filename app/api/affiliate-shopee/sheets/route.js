import { actorOf, requireAffiliateUser } from '../../../../lib/affiliate-shopee/access'
import { sheetOf } from '../../../../lib/affiliate-shopee/sheets'

export const dynamic = 'force-dynamic'

function jsonError(err) {
  return Response.json({ error: err.message || 'Terjadi kesalahan.' }, { status: err.status || 500 })
}

export async function GET(request) {
  try {
    const { isAdmin } = await requireAffiliateUser()
    const id = request.nextUrl.searchParams.get('sheet')
    const sheet = sheetOf(id)
    if (!sheet) {
      return Response.json({ error: 'Sheet tidak dikenal.' }, { status: 400 })
    }
    const rows = await sheet.list({ isAdmin })
    return Response.json({
      title: sheet.title,
      hint: sheet.hint,
      columns: sheet.columns,
      canInsert: typeof sheet.insert === 'function',
      rows,
    }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    return jsonError(err)
  }
}

export async function POST(request) {
  try {
    const { user, isAdmin } = await requireAffiliateUser()
    const body = await request.json()
    const sheet = sheetOf(body.sheet)
    if (!sheet?.insert) {
      return Response.json({ error: 'Sheet ini tidak menerima input.' }, { status: 400 })
    }
    const row = await sheet.insert(body, { user: actorOf(user), source: body.source || 'form', isAdmin })
    return Response.json({ ok: true, row })
  } catch (err) {
    return jsonError(err)
  }
}
