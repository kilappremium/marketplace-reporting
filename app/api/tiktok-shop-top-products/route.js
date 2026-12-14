import { getProvider } from '../../../lib/marketplace/service.js'

export const dynamic = 'force-dynamic'
export const maxDuration = 120

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

/** Shop-wide best sellers for the TikTok Shop report. Read-only. */
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url)
    const dateStart = String(searchParams.get('dateStart') || '').slice(0, 10)
    const dateEnd = String(searchParams.get('dateEnd') || '').slice(0, 10)
    if (!ISO_DATE.test(dateStart) || !ISO_DATE.test(dateEnd) || dateStart > dateEnd) {
      return Response.json(
        { error: 'Rentang tanggal tidak valid.', products: [] },
        { status: 400 },
      )
    }
    const result = await getProvider('tiktok').fetchShopTopProducts({ dateStart, dateEnd })
    return Response.json(result, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    return Response.json(
      { error: error.message || 'Gagal memuat produk terlaris.', products: [] },
      { status: 400 },
    )
  }
}
