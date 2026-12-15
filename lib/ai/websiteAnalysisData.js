import 'server-only'
import { getProvider } from '../marketplace/service.js'
import { growthPct, withGrowth } from './growth.js'

const TOP_CHANNELS = 12
const TOP_PRODUCTS = 10

const num = (value) => Number(value) || 0
const rate = (part, whole, digits = 2) => (whole > 0 ? +((part / whole) * 100).toFixed(digits) : null)

function channelKey(name) {
  return String(name || '').trim().toLowerCase()
}

function withFunnel(sales, funnel) {
  const sessions = num(funnel?.sessions)
  const atc = num(funnel?.addToCart)
  const checkout = num(funnel?.checkout)
  const purchase = num(sales?.purchase)
  const days = num(sales?.days) || 1
  return {
    ...sales,
    sessions,
    visitors: num(funnel?.visitors),
    organic_sessions: num(funnel?.organicSessions),
    ads_sessions: num(funnel?.adsSessions),
    social_sessions: num(funnel?.socialSessions),
    atc,
    checkout,
    atc_rate: rate(atc, sessions),
    co_rate: rate(checkout, sessions),
    cvr: rate(purchase, sessions),
    atc_to_checkout: rate(checkout, atc, 1),
    checkout_to_purchase: rate(purchase, checkout, 1),
    sessions_per_day: +(sessions / days).toFixed(1),
  }
}

function channelRows(analytics) {
  const rows = new Map()
  const ensure = (name, bucket = '') => {
    const key = channelKey(name)
    if (!rows.has(key)) rows.set(key, { kanal: name || '-', kelompok: bucket || '-', sesi: 0, pesanan: 0, omzet: 0 })
    return rows.get(key)
  }
  for (const row of analytics?.referrers || []) {
    const item = ensure(row.name, row.bucket)
    item.sesi += num(row.sessions)
    if (item.kelompok === '-' && row.bucket) item.kelompok = row.bucket
  }
  for (const row of analytics?.revenueByReferrer || []) {
    const item = ensure(row.name)
    item.pesanan += num(row.orders)
    item.omzet += Math.round(num(row.revenue))
  }
  return rows
}

function trafficBySource(current, previous) {
  const cur = channelRows(current)
  const prev = channelRows(previous)
  return [...cur.entries()]
    .map(([key, row]) => {
      const before = prev.get(key) || { sesi: 0, pesanan: 0, omzet: 0 }
      return {
        ...row,
        sesi_sebelumnya: before.sesi,
        pesanan_sebelumnya: before.pesanan,
        omzet_sebelumnya: before.omzet,
        growth_sesi_pct: growthPct(row.sesi, before.sesi),
        growth_omzet_pct: growthPct(row.omzet, before.omzet),
      }
    })
    .sort((a, b) => b.omzet - a.omzet || b.sesi - a.sesi)
    .slice(0, TOP_CHANNELS)
}

function topProducts(current, previous) {
  const prev = new Map((previous?.products || []).map((row) => [channelKey(row.title), row]))
  return [...(current?.products || [])]
    .sort((a, b) => num(b.net) - num(a.net))
    .slice(0, TOP_PRODUCTS)
    .map((row) => {
      const before = prev.get(channelKey(row.title))
      return {
        produk: row.title,
        qty: num(row.items),
        pesanan: num(row.orders),
        omzet: Math.round(num(row.net)),
        qty_sebelumnya: num(before?.items),
        omzet_sebelumnya: Math.round(num(before?.net)),
        growth_omzet_pct: growthPct(num(row.net), num(before?.net)),
      }
    })
}

/**
 * Aggregates only (no customer names, phones, emails or addresses).
 * @param {import('@supabase/supabase-js').SupabaseClient} supabase service-role client
 */
export async function buildWebsiteAnalysisPayload(supabase, { curStart, curEnd, prevStart, prevEnd }) {
  const shopify = getProvider('shopify')
  const analytics = (dateStart, dateEnd) => shopify
    .getWebsiteAnalytics({ dateStart, dateEnd, detail: true })
    .catch((err) => {
      throw new Error(`Data Shopify gagal dimuat: ${err.message}`)
    })
  const [summary, current, previous] = await Promise.all([
    supabase.rpc('get_analysis_summary', {
      cur_start: curStart, cur_end: curEnd, prev_start: prevStart, prev_end: prevEnd,
    }),
    analytics(curStart, curEnd),
    analytics(prevStart, prevEnd),
  ])
  if (summary.error) throw new Error(`Ringkasan penjualan gagal dimuat: ${summary.error.message}`)

  return {
    ringkasan: withGrowth({
      current: withFunnel(summary.data?.current, current?.funnel),
      previous: withFunnel(summary.data?.previous, previous?.funnel),
    }),
    per_kanal: trafficBySource(current, previous),
    top_produk: topProducts(current, previous),
  }
}
