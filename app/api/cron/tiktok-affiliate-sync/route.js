import { runAuthorizedTiktokAffiliateSync } from '../../../../lib/marketplace/cronSync.js'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

export async function GET(request) {
  return runAuthorizedTiktokAffiliateSync(request)
}
