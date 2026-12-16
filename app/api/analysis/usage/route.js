import { requireDashboardUser } from '../../../../lib/access/auth'
import { monthlyBudgetUsd, spendUsd, utcMonthStartIso } from '../../../../lib/ai/budget.js'
import { countByUserSince, usageByModelSince } from '../../../../lib/ai/store.js'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function shortId(id) {
  const value = String(id || '')
  return value.length > 8 ? value.slice(0, 8) : value || '—'
}

export async function GET() {
  let user
  try {
    ({ user } = await requireDashboardUser())
  } catch (err) {
    return Response.json({ error: err.message || 'Belum login' }, { status: err.status || 401 })
  }

  const monthStart = utcMonthStartIso()
  const budget = monthlyBudgetUsd()
  const spent = spendUsd(usageByModelSince(monthStart))
  const byUser = countByUserSince(monthStart)
  const remaining = Math.max(0, budget - spent)
  const month = monthStart.slice(0, 7)

  return Response.json({
    month,
    spent_usd: +spent.toFixed(4),
    budget_usd: budget,
    remaining_usd: +remaining.toFixed(4),
    analyses: byUser.reduce((sum, row) => sum + Number(row.n), 0),
    by_user: byUser.map((row) => ({
      label: row.user_id === user.id ? 'Anda' : `Anggota · ${shortId(row.user_id)}`,
      mine: row.user_id === user.id,
      count: Number(row.n) || 0,
    })),
  })
}
