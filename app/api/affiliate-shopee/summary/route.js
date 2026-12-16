import { requireAffiliateUser } from '../../../../lib/affiliate-shopee/access'
import { periodRange } from '../../../../lib/affiliate-shopee/period'
import { summaryForAi } from '../../../../lib/affiliate-shopee/store'

export const dynamic = 'force-dynamic'

export async function GET(request) {
  try {
    await requireAffiliateUser()
    const kind = request.nextUrl.searchParams.get('period') || 'this_month'
    const range = periodRange(kind)
    const data = await summaryForAi(range)
    return Response.json(data, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    return Response.json({ error: err.message || 'Terjadi kesalahan.' }, { status: err.status || 500 })
  }
}
