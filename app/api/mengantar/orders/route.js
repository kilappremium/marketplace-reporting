import { listStoredOrders } from '../../../../lib/mengantar/store.js'
import { getMengantarConfig } from '../../../../lib/mengantar/client.js'

export const dynamic = 'force-dynamic'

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
