import { getProvider } from '../../../lib/marketplace/service.js'

export const dynamic = 'force-dynamic'

export async function POST(request) {
  try {
    const body = await request.json().catch(() => ({}))
    const dateStart = body.tanggal_start || body.dateStart || undefined
    const dateEnd = body.tanggal_end || body.dateEnd || undefined
    const shopOnly = Boolean(body.shopOnly || body.metricsOnly)
    const result = await getProvider('shopee').syncAffiliate({ dateStart, dateEnd, shopOnly })
    return Response.json({
      ...result,
      message: `${result.daily_synced} hari Affiliate berhasil disinkronkan`,
      periode: `${result.dateStart} s/d ${result.dateEnd}`,
    })
  } catch (err) {
    return Response.json({ error: err.message }, { status: 400 })
  }
}

export async function GET() {
  return Response.json({ status: 'Shopee Affiliate Sync API aktif' })
}
