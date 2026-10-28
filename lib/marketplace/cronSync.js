import { getProvider } from './service.js'
import { syncGoogleFormSessions } from '../livestreamGoogleForm.js'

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
    const result = await getProvider('shopee').syncAffiliate({ dateStart, dateEnd })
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
