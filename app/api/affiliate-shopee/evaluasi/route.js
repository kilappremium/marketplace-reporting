import { actorOf, requireAffiliateUser } from '../../../../lib/affiliate-shopee/access'
import { DEFAULT_PAID_SETTINGS, evaluatePaid } from '../../../../lib/affiliate-shopee/metrics'
import { listCreators, listPaidEvaluations, loadPaidSettings, upsertPaidEvaluation } from '../../../../lib/affiliate-shopee/store'

export const dynamic = 'force-dynamic'

function jsonError(err) {
  return Response.json({ error: err.message || 'Terjadi kesalahan.' }, { status: err.status || 500 })
}

export async function GET() {
  try {
    await requireAffiliateUser()
    const [{ settings, levels }, rows, creators] = await Promise.all([
      loadPaidSettings(),
      listPaidEvaluations(),
      listCreators({ isAdmin: false }),
    ])
    return Response.json({
      settings: { ...DEFAULT_PAID_SETTINGS, ...settings },
      levels,
      rows,
      creators: creators.map((row) => ({ id: row.id, username: row.username })),
    }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    return jsonError(err)
  }
}

export async function POST(request) {
  try {
    const { user } = await requireAffiliateUser()
    const body = await request.json()
    if (body.preview) {
      const { settings, levels } = await loadPaidSettings()
      return Response.json({
        computed: evaluatePaid({
          gmv1: body.gmv_bulan_1,
          gmv2: body.gmv_bulan_2,
          totalContent: body.total_content,
          driveSales: body.drive_sales,
          settings: { ...DEFAULT_PAID_SETTINGS, ...settings },
          levels,
        }),
      })
    }
    const saved = await upsertPaidEvaluation(body, { user: actorOf(user), source: body.source || 'form' })
    return Response.json({ ok: true, row: saved })
  } catch (err) {
    return jsonError(err)
  }
}
