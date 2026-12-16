import { actorOf, requireAffiliateUser } from '../../../../lib/affiliate-shopee/access'
import { parseProductPaste } from '../../../../lib/affiliate-shopee/parse'
import { listProductPerf, listProducts, upsertProduct, upsertProductPerf } from '../../../../lib/affiliate-shopee/store'

export const dynamic = 'force-dynamic'

function jsonError(err) {
  return Response.json({ error: err.message || 'Terjadi kesalahan.' }, { status: err.status || 500 })
}

export async function GET(request) {
  try {
    await requireAffiliateUser()
    const { searchParams } = request.nextUrl
    if (searchParams.get('master') === '1') {
      const rows = await listProducts()
      return Response.json({ rows }, { headers: { 'Cache-Control': 'no-store' } })
    }
    const rows = await listProductPerf({
      from: searchParams.get('from') || undefined,
      to: searchParams.get('to') || undefined,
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
      return Response.json({ rows: parseProductPaste(body.text, body.tanggal) })
    }
    if (body.master) {
      if (!isAdmin && body.gross_margin_pct != null) {
        const err = new Error('Hanya admin yang boleh set gross margin.')
        err.status = 403
        throw err
      }
      const row = await upsertProduct(body, { user: actorOf(user), source: 'form' })
      return Response.json({ ok: true, row })
    }
    const items = Array.isArray(body.rows) ? body.rows : [body]
    const saved = []
    for (const row of items) {
      saved.push(await upsertProductPerf(row, { user: actorOf(user), source: body.source || 'form' }))
    }
    return Response.json({ ok: true, saved })
  } catch (err) {
    return jsonError(err)
  }
}
