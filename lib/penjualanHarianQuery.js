import { supabase } from './supabase'
import { cachedQuery, invalidateQueries, peekQuery } from './clientQueryCache'

function todayWib() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' })
}

const RANGE_START = '2026-01-01'

function cacheKey() {
  return `penjualan_harian:${RANGE_START}`
}

export function peekPenjualanHarian() {
  return peekQuery(cacheKey())
}

export function invalidatePenjualanHarian() {
  invalidateQueries('penjualan_harian:')
}

export async function fetchPenjualanHarian({ force = false } = {}) {
  return cachedQuery(cacheKey(), async () => {
    const { data, error } = await supabase
      .from('penjualan_harian')
      .select('*')
      .or('source.eq.shopee_api,source.eq.shopee_api_dibayar,source.is.null,channel.neq.Shopee')
      .neq('channel', 'Shopify')
      .gte('tanggal', RANGE_START)
      .lte('tanggal', todayWib())
      .order('tanggal', { ascending: false })
    if (error) throw error
    return data || []
  }, { ttl: 90_000, force })
}
