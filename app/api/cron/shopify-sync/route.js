import { runAuthorizedShopifySync } from '../../../../lib/marketplace/cronSync.js'

export const dynamic = 'force-dynamic'

export async function GET(request) {
  return runAuthorizedShopifySync(request)
}
