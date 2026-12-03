import { supabase } from './supabase'
import { cachedQuery, peekQuery } from './clientQueryCache'

export const ADS_TABLES_KEY = 'ads-tables'

export function peekAdsTables() {
  return peekQuery(ADS_TABLES_KEY)
}

export async function fetchAdsTables({ force = false } = {}) {
  return cachedQuery(ADS_TABLES_KEY, async () => {
    const [shopee, tiktok, meta] = await Promise.all([
      supabase.from('ads_shopee').select('*').gte('tanggal', '2026-01-01').order('tanggal', { ascending: false }),
      supabase.from('ads_tiktok').select('*').gte('tanggal', '2026-01-01').order('tanggal', { ascending: false }),
      supabase.from('ads_meta').select('*').gte('tanggal', '2026-01-01').order('tanggal', { ascending: false }),
    ])
    return {
      shopee: shopee.data || [],
      tiktok: tiktok.data || [],
      meta: meta.data || [],
    }
  }, { ttl: 90_000, force })
}

export function adsPlatformsForChannel(channel) {
  if (!channel) return ['shopee', 'tiktok', 'meta']
  if (channel === 'Shopee') return ['shopee']
  if (channel === 'TikTok') return ['tiktok']
  if (channel === 'Shopify') return ['meta']
  return []
}

export function adsRowsInRange(tables, platforms, start, end, bulanTampil = '') {
  const rows = []
  for (const platform of platforms) {
    for (const row of tables?.[platform] || []) {
      const day = String(row?.tanggal || '')
      if (!day) continue
      if (start && end) {
        if (day < start || day > end) continue
      } else if (bulanTampil && !day.startsWith(bulanTampil)) {
        continue
      }
      rows.push(row)
    }
  }
  return rows
}
