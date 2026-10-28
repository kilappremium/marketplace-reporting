import { runAuthorizedLivestreamFormSync } from '../../../../lib/marketplace/cronSync.js'

export const dynamic = 'force-dynamic'

export async function GET(request) {
  return runAuthorizedLivestreamFormSync(request)
}

export async function POST(request) {
  return runAuthorizedLivestreamFormSync(request)
}
