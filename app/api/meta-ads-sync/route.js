import { syncMetaAds } from '../../../lib/metaAdsSync.js'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

export async function POST(request) {
  try {
    const body = await request.json().catch(() => ({}))
    const result = await syncMetaAds({
      dateStart: body.tanggal_start || body.dateStart,
      dateEnd: body.tanggal_end || body.dateEnd,
    })
    return Response.json(result)
  } catch (err) {
    const status = err.full_response ? 400 : 500
    return Response.json({
      error: err.message,
      full_response: err.full_response || null,
    }, { status })
  }
}

export async function GET() {
  return Response.json({
    status: 'Meta Ads Sync API aktif',
    meta_token_exists: !!process.env.META_ACCESS_TOKEN,
    meta_account_id_exists: !!process.env.META_AD_ACCOUNT_ID,
  })
}
