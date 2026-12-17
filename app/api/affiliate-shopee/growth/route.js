import { requireAffiliateUser } from '../../../../lib/affiliate-shopee/access'
import { addDays, startOfMonth, startOfWeekMonday } from '../../../../lib/affiliate-shopee/period'
import { todayWib } from '../../../../lib/affiliate-shopee/parse'
import { growthSeries } from '../../../../lib/affiliate-shopee/store'
import { growthPct } from '../../../../lib/affiliate-shopee/metrics'

export const dynamic = 'force-dynamic'

const METRICS = ['gmv', 'komisi', 'roi', 'net_profit', 'social_view', 'social_gmv', 'video_baru_gmv', 'video_lama_gmv', 'reach', 'dealing', 'done_post', 'biaya']

export async function GET(request) {
  try {
    await requireAffiliateUser()
    const params = request.nextUrl.searchParams
    const grain = params.get('mode') === 'month' || params.get('grain') === 'month' ? 'month' : 'week'
    const range = Math.max(1, Number(params.get('range')) || (grain === 'month' ? 6 : 8))
    const metric = METRICS.includes(params.get('metric')) ? params.get('metric') : 'gmv'
    const today = todayWib()
    const from = grain === 'month'
      ? startOfMonth(addDays(startOfMonth(today), -30 * (range - 1)))
      : startOfWeekMonday(addDays(today, -7 * (range - 1)))
    const rows = await growthSeries({ grain, from, to: today })
    const withGrowth = rows.map((row, index) => {
      const prev = rows[index - 1]
      const next = { ...row, partial: false }
      for (const key of METRICS) {
        next[`${key}_growth`] = prev ? growthPct(row[key], prev[key]) : null
      }
      return next
    })
    if (withGrowth.length) {
      const last = withGrowth[withGrowth.length - 1]
      const start = String(last.periode).slice(0, 10)
      last.partial = start < today
      last.partial_until = today
    }
    return Response.json({
      grain,
      metric,
      range,
      from,
      to: today,
      rows: withGrowth,
    }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    return Response.json({ error: err.message || 'Terjadi kesalahan.' }, { status: err.status || 500 })
  }
}
