import { runAuthorizedMetaAdsSync } from '../../../../lib/marketplace/cronSync.js'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

export async function GET(request) {
  return runAuthorizedMetaAdsSync(request)
}
