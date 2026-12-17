import { requireAffiliateUser } from '../../../../lib/affiliate-shopee/access'
import { equalLengthPrev, rangeFromPreset } from '../../../../lib/affiliate-shopee/period'
import { todayWib } from '../../../../lib/affiliate-shopee/parse'
import { amsGrowth } from '../../../../lib/affiliate-shopee/store'

export const dynamic = 'force-dynamic'

export async function GET(request) {
  try {
    await requireAffiliateUser()
    const params = request.nextUrl.searchParams
    const grain = ['day', 'week', 'month'].includes(params.get('grain')) ? params.get('grain') : 'day'
    const preset = params.get('period') || '7d'
    const today = todayWib()
    let from = params.get('from') || params.get('dateStart')
    let to = params.get('to') || params.get('dateEnd')
    if (!from || !to) {
      const range = rangeFromPreset(preset)
      from = range.from
      to = range.to
    }
    if (to > today) to = today
    let prevFrom = params.get('compareStart') || params.get('prevFrom')
    let prevTo = params.get('compareEnd') || params.get('prevTo')
    if (!prevFrom || !prevTo) {
      const prev = equalLengthPrev(from, to)
      prevFrom = prev.prevFrom
      prevTo = prev.prevTo
    }
    const data = await amsGrowth({ from, to, prevFrom, prevTo, grain })
    return Response.json({
      ...data,
      period: preset,
      channel: params.get('channel') || 'AllChannel',
    }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    return Response.json({ error: err.message || 'Terjadi kesalahan.' }, { status: err.status || 500 })
  }
}
