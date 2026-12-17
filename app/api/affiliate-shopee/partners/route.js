import { actorOf, requireAffiliateUser } from '../../../../lib/affiliate-shopee/access'
import { listPartners, upsertPartner } from '../../../../lib/affiliate-shopee/store'

export const dynamic = 'force-dynamic'

function jsonError(err) {
  return Response.json({ error: err.message || 'Terjadi kesalahan.' }, { status: err.status || 500 })
}

export async function GET() {
  try {
    const { isAdmin } = await requireAffiliateUser()
    const rows = await listPartners({ isAdmin })
    return Response.json({
      rows,
      totals: {
        mcn: rows.filter((row) => row.tipe === 'mcn').length,
        clipper: rows.filter((row) => row.tipe === 'clipper').length,
      },
    }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    return jsonError(err)
  }
}

export async function POST(request) {
  try {
    const { user, isAdmin } = await requireAffiliateUser()
    const body = await request.json()
    if (!String(body.nama || '').trim()) {
      return Response.json({ error: 'Nama partner wajib diisi.' }, { status: 400 })
    }
    const row = await upsertPartner({
      tipe: body.tipe === 'clipper' ? 'clipper' : 'mcn',
      nama: body.nama,
      progress: body.progress,
      platform: body.platform,
      pic: body.pic,
      notes: body.notes,
      kontak: body.kontak,
    }, { user: actorOf(user), source: 'form', isAdmin })
    return Response.json({ ok: true, row })
  } catch (err) {
    return jsonError(err)
  }
}
