import { requireDashboardUser } from '../../../../lib/access/auth'
import { listHistory } from '../../../../lib/ai/store.js'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET() {
  let user
  try {
    ({ user } = await requireDashboardUser())
  } catch (err) {
    return Response.json({ error: err.message || 'Belum login' }, { status: err.status || 401 })
  }

  const rows = listHistory(20).map((row) => ({
    id: row.id,
    kind: row.kind || 'weekly',
    role: row.role || 'website',
    curStart: row.cur_start,
    curEnd: row.cur_end,
    prevStart: row.prev_start,
    prevEnd: row.prev_end,
    model: row.model,
    createdAt: row.created_at,
    mine: row.user_id === user.id,
  }))

  return Response.json({ rows })
}
