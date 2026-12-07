import { searchMengantarOrders, getMengantarConfig } from '../../../../lib/mengantar/client.js'
import { importOrders, listStoredOrders } from '../../../../lib/mengantar/store.js'

export const dynamic = 'force-dynamic'

/**
 * POST /api/mengantar/import
 * Body: {
 *   orders?: array,          // raw or already-fetched orders
 *   auto?: boolean,          // fetch latest from Mengantar then import
 *   tracking_id?: string,
 *   order_id?: string,
 *   keyword?: string,
 *   writePenjualan?: boolean // default true — automatic order input
 * }
 */
export async function POST(request) {
  let body = {}
  try {
    body = await request.json()
  } catch {
    body = {}
  }

  const writePenjualan = body.writePenjualan !== false
  let rawOrders = Array.isArray(body.orders) ? body.orders : []
  let fetchMeta = null

  const shouldFetch =
    body.auto ||
    body.tracking_id ||
    body.order_id ||
    body.keyword ||
    rawOrders.length === 0

  if (shouldFetch && rawOrders.length === 0) {
    const result = await searchMengantarOrders({
      tracking_id: body.tracking_id || '',
      order_id: body.order_id || '',
      keyword: body.keyword || '',
      courier: body.courier || '',
      status: body.status || '',
      size: body.size || 50,
    })
    rawOrders = result.data
    fetchMeta = {
      source: result.source,
      live_error: result.live_error,
      fetched: rawOrders.length,
    }
  }

  if (!rawOrders.length) {
    return Response.json(
      {
        error: 'Tidak ada pesanan untuk diimpor.',
        fetch: fetchMeta,
      },
      { status: 404 },
    )
  }

  const imported = await importOrders(rawOrders, { writePenjualan })
  const stored = await listStoredOrders()
  const config = getMengantarConfig()

  return Response.json({
    success: true,
    live_configured: config.configured,
    fetch: fetchMeta,
    imported: imported.imported,
    created: imported.created,
    updated: imported.updated,
    penjualan_inserted: imported.penjualan_inserted,
    store: imported.store,
    orders: stored.orders,
  })
}

export async function GET() {
  const stored = await listStoredOrders()
  const config = getMengantarConfig()
  return Response.json({
    success: true,
    live_configured: config.configured,
    store: stored.store,
    count: stored.orders.length,
    orders: stored.orders,
  })
}
