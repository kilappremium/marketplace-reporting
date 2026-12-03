/**
 * Archive Shopee AMS lists for months still inside the 3-calendar-month API window.
 *
 *   node --env-file=.env --env-file=.env.production scripts/archive-ams-window.mjs
 */
import crypto from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import {
  amsApiEarliestStart,
  loadListArchive,
  saveListArchive,
} from '../lib/ams/archive.js'
import { saveListToDb, upsertAffiliatePaidRows } from '../lib/ams/archiveDb.js'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
)

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function realShopId(shopId) {
  return String(shopId || '').replace(/^ams:/, '')
}

function lastDayOfMonth(monthKey) {
  const [year, month] = monthKey.split('-').map(Number)
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10)
}

function sign(path, accessToken, shopId, partnerId, partnerKey) {
  const timestamp = Math.floor(Date.now() / 1000)
  const base = `${partnerId}${path}${timestamp}${accessToken}${shopId}`
  return {
    timestamp,
    sign: crypto.createHmac('sha256', partnerKey).update(base).digest('hex'),
  }
}

async function amsGet(connection, path, params = {}) {
  const partnerId = process.env.SHOPEE_AMS_PARTNER_ID
  const partnerKey = process.env.SHOPEE_AMS_PARTNER_KEY
  const shopId = realShopId(connection.shop_id)
  const { timestamp, sign: signature } = sign(path, connection.access_token, shopId, partnerId, partnerKey)
  const qs = new URLSearchParams({
    partner_id: String(partnerId),
    timestamp: String(timestamp),
    access_token: connection.access_token,
    shop_id: String(shopId),
    sign: signature,
    ...Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)])),
  })
  const res = await fetch(`https://partner.shopeemobile.com${path}?${qs}`)
  const data = await res.json()
  if (data.error) {
    const err = new Error(data.message || data.error)
    err.code = data.error
    throw err
  }
  return data.response || {}
}

async function amsGetRetry(connection, path, params, tries = 4) {
  let last
  for (let i = 1; i <= tries; i += 1) {
    try {
      return await amsGet(connection, path, params)
    } catch (error) {
      last = error
      if (/invalid time range|invalid period/i.test(error.message || '')) throw error
      if (!/rate_limit|too many|freq_limit|timeout/i.test(error.message || '') || i === tries) throw error
      await sleep(8000 * i)
    }
  }
  throw last
}

async function fetchPages(connection, path, extra) {
  const list = []
  for (let page = 1; page <= 250; page += 1) {
    const body = await amsGetRetry(connection, path, { ...extra, page_no: page, page_size: 20 })
    const chunk = Array.isArray(body.list) ? body.list : []
    list.push(...chunk)
    if (!body.has_more) break
    await sleep(320)
  }
  return list
}

const { data: connections, error } = await supabase
  .from('marketplace_connections')
  .select('shop_id,access_token')
  .eq('marketplace', 'shopee')
  .eq('status', 'active')
  .like('shop_id', 'ams:%')
  .limit(1)
if (error) throw new Error(error.message)
const connection = connections?.[0]
if (!connection) throw new Error('No AMS connection')

const marker = await amsGetRetry(connection, '/api/v2/ams/get_performance_data_update_time', { marker_type: 'AmsMarker' })
const lastReport = String(marker.last_report_date || '').slice(0, 10)
const earliest = amsApiEarliestStart(lastReport)
console.log(JSON.stringify({ lastReport, earliest }))

const months = []
let cursor = earliest.slice(0, 7)
const lastMonth = lastReport.slice(0, 7)
while (cursor <= lastMonth) {
  months.push(cursor)
  const [year, month] = cursor.split('-').map(Number)
  cursor = new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 7)
}

const skipAffiliates = process.argv.includes('--skip-affiliates')
const refreshLatest = process.argv.includes('--refresh-latest') || process.argv.includes('--cron')
const summary = []
for (const monthKey of months) {
  const start = `${monthKey}-01`
  let end = lastDayOfMonth(monthKey)
  if (monthKey === lastMonth && lastReport < end) end = lastReport
  const extra = {
    period_type: 'Month',
    start_date: start.replace(/-/g, ''),
    end_date: end.replace(/-/g, ''),
    order_type: 'ConfirmedOrder',
    channel: 'AllChannel',
  }
  const row = { month: monthKey, affiliates: 0, products: 0, content: 0, errors: [] }
  const isLatest = monthKey === lastMonth
  const refreshThis = refreshLatest && isLatest
  const existingAff = loadListArchive({ month: monthKey, type: 'affiliate' })
  row.affiliates = existingAff?.count || 0

  async function capture(label, fn) {
    try {
      await fn()
    } catch (error) {
      row.errors.push(`${label}: ${error.message}`)
      if (/rate_limit|too many/i.test(error.message || '')) await sleep(12000)
    }
  }

  if (!skipAffiliates && (refreshThis || !(existingAff?.count > 0))) {
    await capture('affiliates', async () => {
      const affiliates = await fetchPages(connection, '/api/v2/ams/get_affiliate_performance', extra)
      saveListArchive({ month: monthKey, type: 'affiliate', list: affiliates })
      await saveListToDb(supabase, { month: monthKey, type: 'affiliate', list: affiliates })
      await upsertAffiliatePaidRows(supabase, monthKey, affiliates)
      row.affiliates = affiliates.length
    })
    await sleep(800)
  } else if (existingAff?.list?.length) {
    await saveListToDb(supabase, { month: monthKey, type: 'affiliate', list: existingAff.list }).catch(() => {})
    await upsertAffiliatePaidRows(supabase, monthKey, existingAff.list).catch(() => {})
  }

  const existingProducts = loadListArchive({ month: monthKey, type: 'product' })
  if (refreshThis || !(existingProducts?.count > 0)) {
    await capture('products', async () => {
      const products = await fetchPages(connection, '/api/v2/ams/get_product_performance', extra)
      saveListArchive({ month: monthKey, type: 'product', list: products })
      await saveListToDb(supabase, { month: monthKey, type: 'product', list: products })
      row.products = products.length
    })
    await sleep(1500)
  } else {
    row.products = existingProducts.count
    if (existingProducts?.list) {
      await saveListToDb(supabase, { month: monthKey, type: 'product', list: existingProducts.list }).catch(() => {})
    }
  }

  let contentCount = 0
  for (const channel of ['ShopeeVideo', 'LiveStreaming']) {
    const existing = loadListArchive({ month: monthKey, type: 'content', channel })
    if (!refreshThis && existing?.count > 0) {
      contentCount += existing.count
      if (existing.list) {
        await saveListToDb(supabase, { month: monthKey, type: 'content', channel, list: existing.list }).catch(() => {})
      }
      continue
    }
    await capture(`content:${channel}`, async () => {
      const content = await fetchPages(connection, '/api/v2/ams/get_content_performance', { ...extra, channel })
      saveListArchive({ month: monthKey, type: 'content', channel, list: content })
      await saveListToDb(supabase, { month: monthKey, type: 'content', channel, list: content })
      contentCount += content.length
    })
    await sleep(1500)
  }
  row.content = contentCount
  summary.push(row)
  console.log(JSON.stringify(row))
  await sleep(2000)
}

console.log(JSON.stringify({ ok: true, summary }, null, 2))
