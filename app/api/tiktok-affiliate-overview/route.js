import { getProvider } from '../../../lib/marketplace/service.js'

export const dynamic = 'force-dynamic'
export const maxDuration = 180

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url)
    const dateStart = searchParams.get('dateStart') || undefined
    const dateEnd = searchParams.get('dateEnd') || undefined
    if (searchParams.get('collab') === '1' && searchParams.get('lite') !== '0') {
      const result = await getProvider('tiktok').getAffiliateCollabBreakdown({ dateStart, dateEnd })
      return Response.json(result, { headers: { 'Cache-Control': 'no-store' } })
    }
    if (searchParams.get('creators') === '1' && searchParams.get('lite') !== '0') {
      const result = await getProvider('tiktok').getAffiliateCreatorExtras({ dateStart, dateEnd })
      return Response.json(result, { headers: { 'Cache-Control': 'no-store' } })
    }
    if (searchParams.get('profiles') === '1') {
      const result = await getProvider('tiktok').getAffiliateCreatorProfiles({ dateStart, dateEnd })
      return Response.json(result, { headers: { 'Cache-Control': 'no-store' } })
    }
    if (searchParams.get('creator')) {
      const result = await getProvider('tiktok').getAffiliateCreatorDetail({
        username: searchParams.get('creator'),
        dateStart,
        dateEnd,
      })
      return Response.json(result, { headers: { 'Cache-Control': 'no-store' } })
    }
    if (searchParams.get('sync') === '1') {
      const result = await getProvider('tiktok').getAffiliateCreatorListSync({ dateStart, dateEnd })
      return Response.json(result, { headers: { 'Cache-Control': 'no-store' } })
    }
    if (searchParams.get('counts') === '1') {
      const result = await getProvider('tiktok').getAffiliateContentCounts({ dateStart, dateEnd })
      return Response.json(result, { headers: { 'Cache-Control': 'no-store' } })
    }
    if (searchParams.get('catalog')) {
      const result = await getProvider('tiktok').getAffiliateCatalog({
        kind: searchParams.get('catalog'),
        dateStart,
        dateEnd,
        pageToken: searchParams.get('pageToken') || '',
      })
      return Response.json(result, { headers: { 'Cache-Control': 'no-store' } })
    }
    if (searchParams.get('compass') === '1') {
      const result = await getProvider('tiktok').getAffiliateCompassCreators({
        dateStart,
        dateEnd,
        allowCreate: searchParams.get('allowCreate') === '1',
        download: searchParams.get('download') !== '0',
      })
      return Response.json(result, { headers: { 'Cache-Control': 'no-store' } })
    }
    const snapshotOnly = searchParams.get('snapshot') === '1'
    const result = await getProvider('tiktok').getAffiliateOverview({
      dateStart,
      dateEnd,
      snapshotOnly,
      withContent: searchParams.get('content') === '1',
      withCollab: searchParams.get('collab') === '1',
      live: snapshotOnly ? false : searchParams.get('live') !== '0',
      force: searchParams.get('refresh') === '1',
    })
    return Response.json(result, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    return Response.json({ error: err.message }, { status: 400 })
  }
}
