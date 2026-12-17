import { requireAffiliateUser } from '../../../../lib/affiliate-shopee/access'
import { affMany } from '../../../../lib/affiliate-shopee/db'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    await requireAffiliateUser()
    const rows = await affMany(
      `SELECT id, source, issue, value, resolved FROM aff_migration_issue
       WHERE deleted_at IS NULL ORDER BY id`,
    )
    return Response.json({ rows }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    return Response.json({ error: err.message || 'Terjadi kesalahan.' }, { status: err.status || 500 })
  }
}
