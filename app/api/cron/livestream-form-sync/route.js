import { runAuthorizedLivestreamFormSync } from '../../../../lib/marketplace/cronSync.js'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

export async function GET(request) {
  return runAuthorizedLivestreamFormSync(request)
}

export async function POST(request) {
  return runAuthorizedLivestreamFormSync(request)
}
