/**
 * Store per-day payloads of the live-API reports in public.api_snapshots so they are part of the
 * nightly DB backup. Recent days are re-fetched every run because platform numbers keep settling.
 *
 *   node --env-file=.env --env-file=.env.production scripts/snapshot-api-reports.mjs
 *   ... --backfill 90            also fill missing days up to 90 days back
 *   ... --sources shopify_website,tiktok_shop_top_products
 */
import { createClient } from '@supabase/supabase-js'
import { getProvider } from '../lib/marketplace/service.js'

const REFRESH_DAYS = 3
const MAX_CONSECUTIVE_ERRORS = 3

const SOURCES = {
  shopify_website: (d) => ({
    params: { detail: true },
    run: () => getProvider('shopify').getWebsiteAnalytics({ dateStart: d, dateEnd: d, detail: true }),
  }),
  shopee_ams_overview: (d) => ({
    params: { channel: 'AllChannel', orderType: 'ConfirmedOrder' },
    run: () => getProvider('shopee').getAmsOverview({
      period: 'custom', channel: 'AllChannel', orderType: 'ConfirmedOrder', dateStart: d, dateEnd: d,
    }),
  }),
  tiktok_affiliate_overview: (d) => ({
    params: {},
    run: () => getProvider('tiktok').getAffiliateOverview({ dateStart: d, dateEnd: d }),
  }),
  tiktok_shop_live_overview: (d) => ({
    params: {},
    run: () => getProvider('tiktok').fetchTiktokShopLiveOverview({ dateStart: d, dateEnd: d }),
  }),
  tiktok_shop_top_products: (d) => ({
    params: {},
    run: () => getProvider('tiktok').fetchShopTopProducts({ dateStart: d, dateEnd: d }),
  }),
}

function arg(name) {
  const i = process.argv.indexOf(`--${name}`)
  return i === -1 ? null : process.argv[i + 1]
}

function jakartaDaysAgo(n) {
  const now = new Date(Date.now() + 7 * 3600 * 1000)
  now.setUTCDate(now.getUTCDate() - n)
  return now.toISOString().slice(0, 10)
}

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false } },
)

const backfill = Math.max(Number(arg('backfill')) || 0, REFRESH_DAYS)
const sources = arg('sources') ? arg('sources').split(',') : Object.keys(SOURCES)
const unknown = sources.filter((s) => !SOURCES[s])
if (unknown.length) {
  console.error(`unknown source(s): ${unknown.join(', ')}`)
  process.exit(2)
}

let saved = 0
let failed = 0
for (const source of sources) {
  const { data: existing, error } = await supabase
    .from('api_snapshots')
    .select('snapshot_date')
    .eq('source', source)
    .gte('snapshot_date', jakartaDaysAgo(backfill))
  if (error) throw new Error(`read api_snapshots: ${error.message}`)
  const have = new Set((existing || []).map((r) => r.snapshot_date))

  let streak = 0
  for (let n = 1; n <= backfill; n += 1) {
    const day = jakartaDaysAgo(n)
    if (n > REFRESH_DAYS && have.has(day)) continue
    const job = SOURCES[source](day)
    try {
      const payload = await job.run()
      const { error: upsertError } = await supabase.from('api_snapshots').upsert({
        source, snapshot_date: day, params: job.params, payload, fetched_at: new Date().toISOString(),
      })
      if (upsertError) throw new Error(`save: ${upsertError.message}`)
      saved += 1
      streak = 0
    } catch (err) {
      failed += 1
      streak += 1
      console.error(`${source} ${day} failed: ${String(err?.message || err).slice(0, 200)}`)
      if (streak >= MAX_CONSECUTIVE_ERRORS) {
        console.error(`${source}: ${streak} failures in a row, stopping this source at ${day}`)
        break
      }
    }
  }
}

console.log(`${new Date().toISOString()} api snapshots saved=${saved} failed=${failed}`)
process.exit(failed && !saved ? 1 : 0)
