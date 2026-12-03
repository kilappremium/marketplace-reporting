import { getProvider } from '../../../lib/marketplace/service.js'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

export async function POST(request) {
  try {
    const body = await request.json().catch(() => ({}))
    const result = await getProvider('tiktok').sync({
      dateStart: body.dateStart || body.tanggal_start || undefined,
      dateEnd: body.dateEnd || body.tanggal_end || undefined,
      skipAffiliate: body.skipAffiliate === true,
      affiliateStart: body.affiliateStart || undefined,
      affiliateEnd: body.affiliateEnd || undefined,
    })
    const aff = result.affiliate || {}
    const affNote = aff.error
      ? ` · affiliate gagal: ${aff.error}`
      : aff.gmv != null
        ? ` · affiliate Rp ${Number(aff.gmv || 0).toLocaleString('id-ID')}`
        : ''
    return Response.json({
      ...result,
      message: `${result.orders || 0} pesanan TikTok Shop · ${result.days || 0} hari (${result.inserted || 0} baru, ${result.updated || 0} diperbarui)${affNote}`,
    }, {
      headers: { 'Cache-Control': 'no-store' },
    })
  } catch (err) {
    return Response.json({ error: err.message }, { status: 400 })
  }
}

export async function GET() {
  return Response.json({ status: 'TikTok Shop Sync API aktif' })
}
