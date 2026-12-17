import { requireAffiliateUser } from '../../../../lib/affiliate-shopee/access'
import { listPartners } from '../../../../lib/affiliate-shopee/store'

export const dynamic = 'force-dynamic'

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
    return Response.json({ error: err.message || 'Terjadi kesalahan.' }, { status: err.status || 500 })
  }
}
