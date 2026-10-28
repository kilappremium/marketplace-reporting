import { runAuthorizedShopeeAmsSync } from '../../../../lib/marketplace/cronSync.js'

export const dynamic = 'force-dynamic'

export async function GET(request) {
  return runAuthorizedShopeeAmsSync(request)
}
