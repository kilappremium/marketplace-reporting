import { TIKTOK_SHOP_ACCOUNTS } from './tiktokShopLiveRoster'

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const CACHE_MS = 12_000
const ALLOWED = new Set(TIKTOK_SHOP_ACCOUNTS.map((account) => account.key.toLowerCase()))

let cache = { at: 0, streams: null, pending: null }

export function allowedLiveUsernames() {
  return TIKTOK_SHOP_ACCOUNTS.map((account) => account.key)
}

export function isAllowedLiveUsername(username) {
  return ALLOWED.has(String(username || '').trim().replace(/^@/, '').toLowerCase())
}

function pickPull(streamData) {
  let parsed = streamData
  if (typeof streamData === 'string') {
    try { parsed = JSON.parse(streamData) } catch { parsed = {} }
  }
  const data = parsed?.data || {}
  const order = ['hd', 'sd', 'ld', 'origin']
  let hls = ''
  let flv = ''
  for (const key of order) {
    const main = data?.[key]?.main || {}
    if (!hls && main.hls) hls = String(main.hls)
    if (!flv && main.flv) flv = String(main.flv)
  }
  for (const value of Object.values(data)) {
    const main = value?.main || {}
    if (!hls && main.hls) hls = String(main.hls)
    if (!flv && main.flv) flv = String(main.flv)
  }
  const preferFlv = Boolean(flv) && (!hls || /\/stage\/|_or4(?:\/|\?|$)/.test(hls))
  return { hls, flv, preferFlv }
}

async function fetchRoom(username) {
  const url = `https://www.tiktok.com/api-live/user/room/?aid=1988&sourceType=54&uniqueId=${encodeURIComponent(username)}`
  const res = await fetch(url, {
    headers: {
      Accept: 'application/json',
      'Accept-Language': 'id-ID,id;q=0.9,en;q=0.8',
      Referer: 'https://www.tiktok.com/',
      'User-Agent': UA,
    },
    cache: 'no-store',
  })
  if (!res.ok) throw new Error(`Live ${username} HTTP ${res.status}`)
  const payload = await res.json()
  const data = payload?.data || {}
  const user = data.user || {}
  const room = data.liveRoom || {}
  const pull = room.streamData?.pull_data || {}
  const { hls, flv, preferFlv } = pickPull(pull.stream_data)
  const parsed = (() => {
    try { return JSON.parse(pull.stream_data || '{}') } catch { return {} }
  })()
  const live = Number(room.status) === 2 || Number(user.status) === 2
  return {
    username: String(username || '').toLowerCase(),
    live: live && Boolean(hls || flv),
    title: String(room.title || '').trim(),
    cover: String(room.squareCoverImg || room.coverUrl || user.avatarLarger || '').trim(),
    hls: live ? hls : '',
    flv: live ? flv : '',
    preferFlv: live ? preferFlv : false,
    roomId: String(parsed?.common?.room_id || room.streamId || '').trim(),
    streamId: String(room.streamId || '').trim(),
    viewers: Number(room.liveRoomStats?.userCount || data.stats?.enterCount || 0) || 0,
  }
}

export async function fetchShopLiveStreams(username = '') {
  const wanted = String(username || '').trim().replace(/^@/, '')
  if (wanted && !isAllowedLiveUsername(wanted)) {
    throw new Error('Akun live tidak dikenali.')
  }
  const keys = wanted ? [wanted] : allowedLiveUsernames()
  const fresh = Date.now() - cache.at < CACHE_MS && cache.streams
  if (fresh) {
    const streams = keys.map((key) => cache.streams.find((row) => row.username === key)).filter(Boolean)
    return { streams, cached: true }
  }
  if (cache.pending) {
    const streams = await cache.pending
    return {
      streams: keys.map((key) => streams.find((row) => row.username === key)).filter(Boolean),
      cached: true,
    }
  }
  cache.pending = Promise.all(allowedLiveUsernames().map(async (key) => {
    try {
      return await fetchRoom(key)
    } catch (error) {
      return {
        username: key,
        live: false,
        title: '',
        cover: '',
        hls: '',
        flv: '',
        preferFlv: false,
        roomId: '',
        streamId: '',
        viewers: 0,
        error: error.message,
      }
    }
  }))
  try {
    const streams = await cache.pending
    cache = { at: Date.now(), streams, pending: null }
    return {
      streams: keys.map((key) => streams.find((row) => row.username === key)).filter(Boolean),
      cached: false,
    }
  } catch (error) {
    cache.pending = null
    throw error
  }
}
