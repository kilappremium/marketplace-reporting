import { runAuthorizedShopeeAdsSync } from '../../../../lib/marketplace/cronSync.js'

export const dynamic = 'force-dynamic'

export async function GET(request) {
  return runAuthorizedShopeeAdsSync(request)
}
