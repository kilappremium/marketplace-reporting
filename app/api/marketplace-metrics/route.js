import { getMarketplaceShopMetrics } from '../../../lib/marketplace/shopMetrics.js'

export const dynamic = 'force-dynamic'
export const maxDuration = 120

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url)
    const channel = searchParams.get('channel') === 'TikTok' ? 'TikTok' : 'Shopee'
    const result = await getMarketplaceShopMetrics({
      channel,
      dateStart: searchParams.get('dateStart') || '',
      dateEnd: searchParams.get('dateEnd') || '',
      filterId: searchParams.get('filter') || 'siap_dibayar',
      brand: searchParams.get('brand') || '',
    })
    return Response.json(result, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    return Response.json(
      { error: error.message || 'Gagal menghitung metrik marketplace.' },
      { status: 400 },
    )
  }
}
