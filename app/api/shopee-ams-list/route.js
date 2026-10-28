import { getProvider } from '../../../lib/marketplace/service.js'

export const dynamic = 'force-dynamic'

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url)
    const result = await getProvider('shopee').getAmsList({
      type: searchParams.get('type') || 'product',
      period: searchParams.get('period') || '7d',
      channel: searchParams.get('channel') || 'AllChannel',
      orderType: searchParams.get('orderType') || 'ConfirmedOrder',
      dateStart: searchParams.get('dateStart') || undefined,
      dateEnd: searchParams.get('dateEnd') || undefined,
      page: searchParams.get('page') || 1,
      search: searchParams.get('search') || '',
      verifiedStatus: searchParams.get('verifiedStatus') || undefined,
      orderStatus: searchParams.get('orderStatus') || undefined,
    })
    return Response.json(result, {
      headers: { 'Cache-Control': 'no-store' },
    })
  } catch (err) {
    return Response.json({ error: err.message }, { status: 400 })
  }
}
