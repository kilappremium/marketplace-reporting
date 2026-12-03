import fs from 'fs'
import path from 'path'
import { tiktokGetShopLiveMinutePerformance } from './marketplace/tiktokShop.js'

const CACHE_PATH = path.join(process.cwd(), 'data', 'tiktok-live-minutes.json')
const FRESH_MS = 15 * 60 * 1000

function readCache() {
  try {
    return JSON.parse(fs.readFileSync(CACHE_PATH, 'utf8'))
  } catch {
    return {}
  }
}

function writeCache(cache) {
  fs.mkdirSync(path.dirname(CACHE_PATH), { recursive: true })
  fs.writeFileSync(CACHE_PATH, JSON.stringify(cache))
}

function amount(value) {
  const number = Number(value?.amount ?? value)
  return Number.isFinite(number) ? number : 0
}

async function fetchIntervals(accessToken, shopCipher, liveId) {
  const intervals = []
  let pageToken = ''
  for (let page = 0; page < 80; page += 1) {
    const data = await tiktokGetShopLiveMinutePerformance({
      accessToken,
      shopCipher,
      liveId,
      pageToken,
    })
    const list = data.performance?.intervals || []
    for (const row of list) {
      const start = Number(row.start_time) || 0
      const end = Number(row.end_time) || (start > 0 ? start + 60 : 0)
      if (start <= 0 || end <= start) continue
      intervals.push([
        start,
        end,
        amount(row.sales?.gmv),
        amount(row.sales?.sku_orders),
        amount(row.traffic?.views || row.traffic?.viewers),
      ])
    }
    pageToken = data.next_page_token || ''
    if (!pageToken || !list.length) break
  }
  intervals.sort((a, b) => a[0] - b[0])
  return intervals
}

function cachedIntervals(entry, end) {
  if (!entry?.intervals?.length) return null
  const ongoing = Number(end) <= 0 || Number(end) > Date.now() / 1000 - 120
  if (!ongoing) return entry.intervals
  const sameEnd = Number(entry.end) === Number(end)
  if (sameEnd && Date.now() - Number(entry.fetchedAt || 0) < FRESH_MS) return entry.intervals
  return null
}

export async function liveMinuteSeries({ accessToken, shopCipher, lives }) {
  const wanted = []
  const seen = new Set()
  for (const live of lives || []) {
    const id = String(live?.id || '').trim()
    if (!id || seen.has(id)) continue
    seen.add(id)
    wanted.push({ id, end: Number(live?.end) || 0 })
  }
  const cache = readCache()
  const series = {}
  const missing = []
  for (const live of wanted) {
    const hit = cachedIntervals(cache[live.id], live.end)
    if (hit) {
      series[live.id] = hit
      continue
    }
    missing.push(live)
  }
  let changed = false
  const fetchCap = 6
  for (const live of missing.slice(0, fetchCap)) {
    try {
      const intervals = await fetchIntervals(accessToken, shopCipher, live.id)
      if (!intervals.length) continue
      cache[live.id] = { end: live.end, fetchedAt: Date.now(), intervals }
      series[live.id] = intervals
      changed = true
    } catch (error) {
      console.warn(`Menit live ${live.id} tidak tersedia: ${error.message}`)
      if (cache[live.id]?.intervals?.length) series[live.id] = cache[live.id].intervals
    }
  }
  for (const live of missing.slice(fetchCap)) {
    if (cache[live.id]?.intervals?.length) series[live.id] = cache[live.id].intervals
  }
  if (changed) writeCache(cache)
  return series
}
