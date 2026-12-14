import { getProvider } from '../../../lib/marketplace/service.js'

export const dynamic = 'force-dynamic'
export const maxDuration = 120

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url)
    const result = await getProvider('shopify').getWebsiteAnalytics({
      dateStart: searchParams.get('dateStart') || undefined,
      dateEnd: searchParams.get('dateEnd') || undefined,
      detail: searchParams.get('detail') === '1',
      products: searchParams.get('products') === '0' ? '0' : undefined,
      dailySources: searchParams.get('dailySources') === '1',
    })
    return Response.json(result, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    const needsScope = Boolean(err.needsScope)
    return Response.json(
      { error: err.message, needsScope },
      { status: needsScope ? 403 : 400 },
    )
  }
}
