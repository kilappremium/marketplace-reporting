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
import { liveTimeRange, parseTiktokShopLiveMarker } from '../lib/tiktokShopLiveRoster.js'

const REFRESH_DAYS = 3
const MAX_CONSECUTIVE_ERRORS = 3

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false } },
)

async function tiktokLivesOn(day) {
  const { data, error } = await supabase
    .from('livestream')
    .select('tanggal,jadwal_sesi,durasi_jam,bukti_screenshot')
    .eq('platform', 'TikTok Shop')
    .eq('tanggal', day)
  if (error) throw new Error(`read livestream: ${error.message}`)
  const lives = new Map()
  for (const row of data || []) {
    const marker = parseTiktokShopLiveMarker(row.bukti_screenshot)
    if (marker.id && !lives.has(marker.id)) {
      lives.set(marker.id, { id: marker.id, end: marker.end || liveTimeRange(row).end || 0 })
    }
  }
  return [...lives.values()]
}

const tiktok = () => getProvider('tiktok')

// Current-state lists (not per day): stored once per run under today's date.
const CURRENT_SOURCES = {
  tiktok_affiliate_samples: () => ({ params: {}, run: () => tiktok().listSampleApplications({}) }),
  tiktok_affiliate_conversations: () => ({ params: {}, run: () => tiktok().listCreatorConversations({}) }),
}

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
  tiktok_affiliate_collab: (d) => ({
    params: {},
    run: () => tiktok().getAffiliateCollabBreakdown({ dateStart: d, dateEnd: d }),
  }),
  tiktok_affiliate_creator_extras: (d) => ({
    params: {},
    run: () => tiktok().getAffiliateCreatorExtras({ dateStart: d, dateEnd: d }),
  }),
  tiktok_affiliate_creator_profiles: (d) => ({
    params: {},
    run: () => tiktok().getAffiliateCreatorProfiles({ dateStart: d, dateEnd: d }),
  }),
  tiktok_affiliate_content_counts: (d) => ({
    params: {},
    run: () => tiktok().getAffiliateContentCounts({ dateStart: d, dateEnd: d }),
  }),
  tiktok_shop_live_minutes: (d) => ({
    params: {},
    run: async () => {
      const lives = await tiktokLivesOn(d)
      return { lives, series: lives.length ? await tiktok().fetchTiktokShopLiveMinutes({ lives }) : {} }
    },
  }),
}

async function save(source, day, job) {
  const payload = await job.run()
  const { error } = await supabase.from('api_snapshots').upsert({
    source, snapshot_date: day, params: job.params, payload, fetched_at: new Date().toISOString(),
  })
  if (error) throw new Error(`save: ${error.message}`)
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

const backfill = Math.max(Number(arg('backfill')) || 0, REFRESH_DAYS)
const allSources = { ...SOURCES, ...CURRENT_SOURCES }
const sources = arg('sources') ? arg('sources').split(',') : Object.keys(allSources)
const unknown = sources.filter((s) => !allSources[s])
if (unknown.length) {
  console.error(`unknown source(s): ${unknown.join(', ')}`)
  process.exit(2)
}

let saved = 0
let failed = 0
function report(source, day, err) {
  failed += 1
  console.error(`${source} ${day} failed: ${String(err?.message || err).slice(0, 200)}`)
}

for (const source of sources.filter((s) => CURRENT_SOURCES[s])) {
  const today = jakartaDaysAgo(0)
  try {
    await save(source, today, CURRENT_SOURCES[source]())
    saved += 1
  } catch (err) {
    report(source, today, err)
  }
}

for (const source of sources.filter((s) => SOURCES[s])) {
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
    try {
      await save(source, day, SOURCES[source](day))
      saved += 1
      streak = 0
    } catch (err) {
      report(source, day, err)
      streak += 1
      if (streak >= MAX_CONSECUTIVE_ERRORS) {
        console.error(`${source}: ${streak} failures in a row, stopping this source at ${day}`)
        break
      }
    }
  }
}

console.log(`${new Date().toISOString()} api snapshots saved=${saved} failed=${failed}`)
process.exit(failed && !saved ? 1 : 0)
