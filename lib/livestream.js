import { supabase } from './supabase'
import { cachedQuery, invalidateQueries, peekQuery } from './clientQueryCache'
import { normalizeJadwalSesi } from './livestreamShared.js'
export {
  LIVESTREAM_PLATFORMS,
  LIVESTREAM_BRANDS,
  LIVESTREAM_JADWAL,
  normalizeJadwalSesi,
  uniqueSorted,
  isKilapHostSession,
  isShopeeApiLiveSession,
  isTiktokShopApiLiveSession,
  buktiScreenshotHref,
  shopeeShiftAt,
  dailyReportHost,
  isOfficerName,
} from './livestreamShared.js'

function livestreamCacheKey({ select = '*', gte, lte, platform } = {}) {
  return `livestream:${select}:${gte || ''}:${lte || ''}:${platform || 'all'}`
}

const PAGE_SIZE = 1000

export function invalidateLivestreamCache() {
  invalidateQueries('livestream:')
}

export function peekLivestreamRows(opts) {
  return peekQuery(livestreamCacheKey(opts))
}

export async function fetchLivestreamRows({
  select = '*',
  gte,
  lte,
  platform,
  force = false,
} = {}) {
  const key = livestreamCacheKey({ select, gte, lte, platform })
  return cachedQuery(key, async () => {
    const rows = []
    let from = 0

    while (true) {
      let query = supabase.from('livestream').select(select)
      if (gte) query = query.gte('tanggal', gte)
      if (lte) query = query.lte('tanggal', lte)
      if (platform) query = query.eq('platform', platform)
      const { data, error } = await query
        .order('tanggal', { ascending: false })
        .range(from, from + PAGE_SIZE - 1)

      if (error) throw error
      const batch = data || []
      rows.push(...batch)
      if (batch.length < PAGE_SIZE) break
      from += PAGE_SIZE
    }

    return rows.map((row) => ({
      ...row,
      jadwal_sesi: normalizeJadwalSesi(row.jadwal_sesi),
    }))
  }, { ttl: 90_000, force })
}
