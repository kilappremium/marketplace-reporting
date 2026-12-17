import { requireAffiliateUser } from '../../../../lib/affiliate-shopee/access'
import { equalLengthPrev, periodRange } from '../../../../lib/affiliate-shopee/period'
import { overview } from '../../../../lib/affiliate-shopee/store'

export const dynamic = 'force-dynamic'

export async function GET(request) {
  try {
    await requireAffiliateUser()
    const { searchParams } = request.nextUrl
    const kind = searchParams.get('period') || 'this_month'
    const customFrom = searchParams.get('from')
    const customTo = searchParams.get('to')
    const range = customFrom && customTo
      ? { from: customFrom, to: customTo, ...equalLengthPrev(customFrom, customTo) }
      : periodRange(kind)
    const data = await overview(range)
    return Response.json(data, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    return Response.json({ error: err.message || 'Terjadi kesalahan.' }, { status: err.status || 500 })
  }
}
