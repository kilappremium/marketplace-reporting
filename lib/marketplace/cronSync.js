import { getProvider } from './service.js'
import { syncGoogleFormSessions } from '../livestreamGoogleForm.js'
import { syncMetaAds } from '../metaAdsSync.js'

function authorizeCron(request) {
  const expected = process.env.CRON_SECRET
  const auth = request.headers.get('authorization') || ''
  return Boolean(expected) && auth === `Bearer ${expected}`
}

export async function runAuthorizedShopeeSync(request) {
  if (!authorizeCron(request)) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const result = await getProvider('shopee').sync({})
    return Response.json(result)
  } catch (err) {
    return Response.json({ error: err.message }, { status: 400 })
  }
}

export async function runAuthorizedShopifySync(request) {
  if (!authorizeCron(request)) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const url = new URL(request.url)
    const dateStart = url.searchParams.get('dateStart') || undefined
    const dateEnd = url.searchParams.get('dateEnd') || undefined
    const result = await getProvider('shopify').sync({ dateStart, dateEnd })
    return Response.json(result)
  } catch (err) {
    return Response.json({ error: err.message }, { status: 400 })
  }
}

export async function runAuthorizedShopeeAdsSync(request) {
  if (!authorizeCron(request)) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const url = new URL(request.url)
    const dateStart = url.searchParams.get('dateStart') || undefined
    const dateEnd = url.searchParams.get('dateEnd') || undefined
    const result = await getProvider('shopee').syncAds({ dateStart, dateEnd })
    return Response.json(result)
  } catch (err) {
    return Response.json({ error: err.message }, { status: 400 })
  }
}

export async function runAuthorizedShopeeAmsSync(request) {
  if (!authorizeCron(request)) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const url = new URL(request.url)
    const dateStart = url.searchParams.get('dateStart') || undefined
    const dateEnd = url.searchParams.get('dateEnd') || undefined
    const shopOnly = url.searchParams.get('shopOnly') === '1' || url.searchParams.get('shopOnly') === 'true'
    const includeHistory = url.searchParams.get('includeHistory') === '1'
    const result = await getProvider('shopee').syncAffiliate({
      dateStart,
      dateEnd,
      shopOnly,
      includeHistory,
    })
    return Response.json(result)
  } catch (err) {
    return Response.json({ error: err.message }, { status: 400 })
  }
}

export async function runAuthorizedTiktokShopSync(request) {
  if (!authorizeCron(request)) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const url = new URL(request.url)
    const dateStart = url.searchParams.get('dateStart') || undefined
    const dateEnd = url.searchParams.get('dateEnd') || undefined
    const skipAffiliate = url.searchParams.get('skipAffiliate') === '1'
    const skipBuyerIndex = url.searchParams.get('skipBuyerIndex') === '1'
    const affiliateStart = url.searchParams.get('affiliateStart') || undefined
    const affiliateEnd = url.searchParams.get('affiliateEnd') || undefined
    const result = await getProvider('tiktok').sync({
      dateStart,
      dateEnd,
      skipAffiliate,
      skipBuyerIndex,
      affiliateStart,
      affiliateEnd,
    })
    return Response.json(result)
  } catch (err) {
    return Response.json({ error: err.message }, { status: 400 })
  }
}

export async function runAuthorizedTiktokAffiliateSync(request) {
  if (!authorizeCron(request)) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const url = new URL(request.url)
    const dateStart = url.searchParams.get('dateStart') || undefined
    const dateEnd = url.searchParams.get('dateEnd') || undefined
    const live = url.searchParams.get('live') === '1'
    if (url.searchParams.get('compass') === '1') {
      const step = await getProvider('tiktok').downloadNextMissingCompassFile({
        dateEnd: dateEnd,
      })
      let cards = null
      let creators = 0
      if (step.ok && step.range) {
        const overview = await getProvider('tiktok').getAffiliateOverview({
          dateStart: step.range.dateStart,
          dateEnd: step.range.dateEnd,
          snapshotOnly: true,
        })
        cards = overview.cards || null
        creators = overview.creatorCount || 0
      }
      return Response.json({ step, cards, creators })
    }
    const result = live
      ? await getProvider('tiktok').refreshAffiliateCenterLive({
        dateStart,
        dateEnd,
        allowCreate: true,
        skipCompassFile: url.searchParams.get('skipCompass') === '1',
        force: url.searchParams.get('force') === '1',
      })
      : await getProvider('tiktok').syncAffiliate({
        dateStart,
        dateEnd,
        lite: url.searchParams.get('lite') === '1',
      })
    return Response.json(result)
  } catch (err) {
    return Response.json({ error: err.message }, { status: 400 })
  }
}

export async function runAuthorizedTiktokShopLiveSync(request) {
  if (!authorizeCron(request)) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const url = new URL(request.url)
    const dateStart = url.searchParams.get('dateStart') || undefined
    const dateEnd = url.searchParams.get('dateEnd') || undefined
    const result = await getProvider('tiktok').syncLivestream({ dateStart, dateEnd })
    return Response.json(result)
  } catch (err) {
    return Response.json({ error: err.message }, { status: 400 })
  }
}

export async function runAuthorizedMetaAdsSync(request) {
  if (!authorizeCron(request)) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const url = new URL(request.url)
    const result = await syncMetaAds({
      dateStart: url.searchParams.get('dateStart') || undefined,
      dateEnd: url.searchParams.get('dateEnd') || undefined,
    })
    return Response.json(result)
  } catch (err) {
    return Response.json({ error: err.message }, { status: 400 })
  }
}

export async function runAuthorizedShopeeLiveSync(request) {
  if (!authorizeCron(request)) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const url = new URL(request.url)
    const result = await getProvider('shopee').syncLivestream({
      dateStart: url.searchParams.get('dateStart') || undefined,
      dateEnd: url.searchParams.get('dateEnd') || undefined,
      period: url.searchParams.get('period') || '30d',
    })
    return Response.json(result)
  } catch (err) {
    return Response.json({ error: err.message }, { status: 400 })
  }
}

export async function runAuthorizedLivestreamFormSync(request) {
  if (!authorizeCron(request)) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const result = await syncGoogleFormSessions()
    return Response.json(result)
  } catch (err) {
    return Response.json({ error: err.message }, { status: 400 })
  }
}
