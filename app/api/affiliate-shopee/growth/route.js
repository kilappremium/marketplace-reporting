import { requireAffiliateUser } from '../../../../lib/affiliate-shopee/access'
import { addDays, startOfMonth } from '../../../../lib/affiliate-shopee/period'
import { todayWib } from '../../../../lib/affiliate-shopee/parse'
import { growthSeries } from '../../../../lib/affiliate-shopee/store'
import { growthPct } from '../../../../lib/affiliate-shopee/metrics'

export const dynamic = 'force-dynamic'

export async function GET(request) {
  try {
    await requireAffiliateUser()
    const grain = request.nextUrl.searchParams.get('grain') === 'month' ? 'month' : 'week'
    const today = todayWib()
    const from = grain === 'month' ? addDays(startOfMonth(today), -365) : addDays(today, -84)
    const rows = await growthSeries({ grain, from, to: today })
    const withGrowth = rows.map((row, index) => ({
      ...row,
      gmv_growth: index ? growthPct(row.gmv, rows[index - 1].gmv) : null,
      pesanan_growth: index ? growthPct(row.pesanan, rows[index - 1].pesanan) : null,
      komisi_growth: index ? growthPct(row.komisi, rows[index - 1].komisi) : null,
    }))
    return Response.json({ grain, rows: withGrowth }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    return Response.json({ error: err.message || 'Terjadi kesalahan.' }, { status: err.status || 500 })
  }
}
