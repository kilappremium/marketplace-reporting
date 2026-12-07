import { searchMengantarOrders, getMengantarConfig } from '../../../../lib/mengantar/client.js'
import { normalizeOrder } from '../../../../lib/mengantar/map.js'

export const dynamic = 'force-dynamic'

function filtersFrom(source) {
  return {
    tracking_id: source.get('tracking_id') || '',
    order_id: source.get('order_id') || '',
    keyword: source.get('keyword') || source.get('q') || '',
    courier: source.get('courier') || '',
    status: source.get('status') || '',
    cod: source.get('cod') || '',
    batch: source.get('batch') || '',
    size: source.get('size') || '50',
    page: source.get('page') || '',
    cursor: source.get('cursor') || '',
    startDate: source.get('startDate') || '',
    endDate: source.get('endDate') || '',
  }
}

async function runSearch(filters) {
  const config = getMengantarConfig()
  const result = await searchMengantarOrders(filters)
  return Response.json({
    success: true,
    source: result.source,
    live_configured: config.configured,
    live_error: result.live_error,
    tracking_search_url: config.trackingSearchUrl,
    docs_url: config.docsUrl,
    count: result.data.length,
    nextCursor: result.nextCursor || '',
    orders: result.data.map((row) => normalizeOrder(row)),
  })
}

export async function GET(request) {
  const filters = filtersFrom(request.nextUrl.searchParams)
  return runSearch(filters)
}

export async function POST(request) {
  let body = {}
  try {
    body = await request.json()
  } catch {
    return Response.json({ error: 'Invalid JSON body.' }, { status: 400 })
  }

  const filters = {
    tracking_id: body.tracking_id || '',
    order_id: body.order_id || '',
    keyword: body.keyword || body.q || '',
    courier: body.courier || '',
    status: body.status || '',
    cod: body.cod || '',
    batch: body.batch || '',
    size: body.size || 50,
    page: body.page || '',
    cursor: body.cursor || '',
    startDate: body.startDate || '',
    endDate: body.endDate || '',
  }
  return runSearch(filters)
}
