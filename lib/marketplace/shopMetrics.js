import { createClient } from '@supabase/supabase-js'
import { getSellerCentreDate } from './providers/shopee.js'
import { readBuyerIndex, readTiktokDayOrders } from './buyerIndex.js'

const WAITING_LOGISTICS = new Set([
  '',
  'LOGISTICS_NOT_START',
  'LOGISTICS_NOT_STARTED',
  'LOGISTICS_REQUEST_CREATED',
  'LOGISTICS_READY',
  'LOGISTICS_PICKUP_RETRY',
  'LOGISTICS_PICKUP_FAILED',
  'LOGISTICS_PENDING_ARRANGE',
  'LOGISTICS_INVALID',
  'LOGISTICS_REQUEST_CANCELED',
  'LOGISTICS_PICKUP_PENDING',
])

const SHOPEE_WAITING_STATUS = new Set([
  'READY_TO_SHIP',
  'PROCESSED',
  'RETRY_SHIP',
])

const GALPICK_CUTOFF_HOUR = 16

const TIKTOK_BRAND = 'Kilap Premium'

function getSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !serviceKey) {
    throw new Error('NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is not set.')
  }
  return createClient(url, serviceKey)
}

function addIsoDays(iso, days) {
  const [year, month, day] = String(iso).split('-').map(Number)
  const date = new Date(year, month - 1, day + days)
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function eachDate(start, end) {
  const dates = []
  let cursor = start
  while (cursor && cursor <= end && dates.length < 400) {
    dates.push(cursor)
    cursor = addIsoDays(cursor, 1)
  }
  return dates
}

function unixOf(value) {
  const numeric = Number(value)
  if (Number.isFinite(numeric) && numeric > 1e9) {
    return numeric > 1e12 ? Math.floor(numeric / 1000) : Math.floor(numeric)
  }
  const parsed = Date.parse(String(value || ''))
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed / 1000) : 0
}

function wibDateOfUnix(sec) {
  const unix = Number(sec) || 0
  if (unix <= 0) return ''
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(unix * 1000))
}

function wibHourCutoffSec(isoDate, hour = GALPICK_CUTOFF_HOUR) {
  const day = String(isoDate || '').slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return 0
  const stamp = Date.parse(`${day}T${String(hour).padStart(2, '0')}:00:00+07:00`)
  return Number.isFinite(stamp) ? Math.floor(stamp / 1000) : 0
}

function galpickDeadlineSec(dayIso, eventUnix) {
  const sameDay = wibHourCutoffSec(dayIso)
  if (!sameDay) return 0
  if (!(eventUnix > 0) || eventUnix > sameDay) return wibHourCutoffSec(addIsoDays(dayIso, 1))
  return sameDay
}

function stillUnpickedPastDeadline(pickupUnix, deadlineSec, nowSec) {
  if (!deadlineSec || pickupUnix > 0) return false
  return nowSec >= deadlineSec
}

export function isShopeeGagalPickup(order, nowSec = Date.now() / 1000) {
  const status = String(order?.order_status || '').toUpperCase()
  if (order?.is_cancelled || !SHOPEE_WAITING_STATUS.has(status)) return false

  const eventUnix = unixOf(order?.pay_time ?? order?.raw?.pay_time)
    || unixOf(order?.create_time ?? order?.raw?.create_time)
  const day = String(order?.pay_date || order?.create_date || wibDateOfUnix(eventUnix) || '').slice(0, 10)
  const deadline = galpickDeadlineSec(day, eventUnix)
  if (!deadline) return false

  const pickup = unixOf(order?.pickup_done_time ?? order?.raw?.pickup_done_time)
  const logistics = String(
    order?.logistics_status || order?.raw?.package_list?.[0]?.logistics_status || '',
  ).toUpperCase()
  if (logistics && !WAITING_LOGISTICS.has(logistics)) return false
  return stillUnpickedPastDeadline(pickup, deadline, nowSec)
}

export function isTiktokGagalPickup(order, nowSec = Date.now() / 1000) {
  const status = String(order?.status || '').toUpperCase()
  if (status !== 'AWAITING_COLLECTION') return false

  const eventUnix = unixOf(order?.paidAt ?? order?.paid_time)
  const day = String(order?.paid || wibDateOfUnix(eventUnix) || '').slice(0, 10)
  const deadline = galpickDeadlineSec(day, eventUnix)
  if (!deadline) return false

  const pickup = unixOf(order?.col)
  return stillUnpickedPastDeadline(pickup, deadline, nowSec)
}

function emptyDaily(date) {
  return { date, gagalPickup: 0, newCustomers: 0, repeatCustomers: 0 }
}

function summarizeBuyers(buyers, firstOf, start) {
  let newCustomers = 0
  let repeatCustomers = 0
  let unknown = 0
  for (const buyerId of buyers) {
    const first = firstOf(buyerId)
    if (!first) {
      unknown += 1
      continue
    }
    if (first < start) repeatCustomers += 1
    else newCustomers += 1
  }
  const known = newCustomers + repeatCustomers
  return {
    newCustomers,
    repeatCustomers,
    repeatRate: known > 0 ? Number(((repeatCustomers / known) * 100).toFixed(2)) : 0,
    unknown,
  }
}

function resultFrom({ gagalPickup, summary, ready, daily }) {
  return {
    gagalPickup,
    newCustomers: ready ? summary.newCustomers : null,
    repeatCustomers: ready ? summary.repeatCustomers : null,
    repeatRate: ready ? summary.repeatRate : null,
    customersReady: ready,
    buyers: ready ? summary.newCustomers + summary.repeatCustomers : null,
    daily,
  }
}

async function loadShopeeOrders(supabase, dates) {
  const unique = new Map()
  const columns = [
    'order_sn',
    'order_status',
    'is_cancelled',
    'payment_method',
    'brand',
    'create_date',
    'pay_date',
    'create_time',
    'pay_time',
    'update_time',
    'buyer_user_id:raw->buyer_user_id',
    'pickup_done_time:raw->pickup_done_time',
    'raw_update:raw->update_time',
    'cod:raw->cod',
    'logistics_status:raw->package_list->0->>logistics_status',
  ].join(', ')

  for (const tanggal of dates) {
    for (const column of ['create_date', 'pay_date']) {
      let from = 0
      while (true) {
        const { data, error } = await supabase
          .from('shopee_orders')
          .select(columns)
          .eq(column, tanggal)
          .order('order_sn', { ascending: true })
          .range(from, from + 999)
        if (error) throw new Error(error.message)
        const rows = data || []
        for (const row of rows) {
          if (row.order_sn && !unique.has(row.order_sn)) unique.set(row.order_sn, row)
        }
        if (rows.length < 1000) break
        from += 1000
      }
    }
  }
  return [...unique.values()]
}

function shopeeView(row) {
  return {
    ...row,
    raw: {
      cod: row.cod === true,
      pickup_done_time: row.pickup_done_time,
      update_time: row.raw_update,
      buyer_user_id: row.buyer_user_id,
      package_list: row.logistics_status ? [{ logistics_status: row.logistics_status }] : [],
    },
  }
}

async function shopeeMetrics({ dateStart, dateEnd, filterId, brand }) {
  const supabase = getSupabase()
  const orders = await loadShopeeOrders(supabase, eachDate(dateStart, dateEnd))
  const index = readBuyerIndex('shopee')
  const firstKey = filterId === 'siap_dikirim' ? 'ship' : 'pay'
  const nowSec = Date.now() / 1000
  const periodBuyers = new Set()
  const dayBuyers = new Map()
  const daily = {}
  let gagalPickup = 0
  let missingBuyer = 0

  for (const rawRow of orders) {
    if (brand && rawRow.brand && rawRow.brand !== brand) continue
    const order = shopeeView(rawRow)
    const cohort = getSellerCentreDate(order, filterId)
    if (!cohort || cohort < dateStart || cohort > dateEnd) continue
    if (!daily[cohort]) daily[cohort] = emptyDaily(cohort)
    if (isShopeeGagalPickup(order, nowSec)) {
      gagalPickup += 1
      daily[cohort].gagalPickup += 1
    }
    const buyerId = String(rawRow.buyer_user_id || '').trim()
    if (!buyerId) {
      missingBuyer += 1
      continue
    }
    periodBuyers.add(buyerId)
    if (!dayBuyers.has(cohort)) dayBuyers.set(cohort, new Set())
    dayBuyers.get(cohort).add(buyerId)
  }

  const ready = Boolean(index.ready) && missingBuyer === 0
  const firstOf = (buyerId) => {
    const known = index.buyers?.[buyerId]?.[firstKey]
    if (known) return known
    return ready ? dateStart : ''
  }
  const summary = summarizeBuyers(periodBuyers, firstOf, dateStart)
  if (ready) {
    for (const [date, buyers] of dayBuyers) {
      const daySummary = summarizeBuyers(buyers, (buyerId) => index.buyers?.[buyerId]?.[firstKey] || date, date)
      daily[date].newCustomers = daySummary.newCustomers
      daily[date].repeatCustomers = daySummary.repeatCustomers
    }
  }
  return resultFrom({ gagalPickup, summary, ready, daily })
}

function tiktokMetrics({ dateStart, dateEnd, brand }) {
  if (brand && brand !== TIKTOK_BRAND) {
    return resultFrom({
      gagalPickup: 0,
      summary: { newCustomers: 0, repeatCustomers: 0, repeatRate: 0 },
      ready: true,
      daily: {},
    })
  }
  const index = readBuyerIndex('tiktok')
  const nowSec = Date.now() / 1000
  const periodBuyers = new Set()
  const dayBuyers = new Map()
  const seen = new Set()
  const daily = {}
  let gagalPickup = 0

  for (const date of eachDate(dateStart, dateEnd)) {
    for (const order of readTiktokDayOrders(date)) {
      const id = String(order?.id || '')
      if (!id || seen.has(id)) continue
      seen.add(id)
      const buyerId = String(order.user || '').trim()
      if (!daily[date]) daily[date] = emptyDaily(date)
      if (isTiktokGagalPickup({ ...order, paid: order.paid || date }, nowSec)) {
        gagalPickup += 1
        daily[date].gagalPickup += 1
      }
      if (!buyerId) continue
      periodBuyers.add(buyerId)
      if (!dayBuyers.has(date)) dayBuyers.set(date, new Set())
      dayBuyers.get(date).add(buyerId)
    }
  }

  const ready = Boolean(index.ready)
  const firstOf = (buyerId) => index.buyers?.[buyerId]?.paid || (ready ? dateStart : '')
  const summary = summarizeBuyers(periodBuyers, firstOf, dateStart)
  if (ready) {
    for (const [date, buyers] of dayBuyers) {
      const daySummary = summarizeBuyers(buyers, (buyerId) => index.buyers?.[buyerId]?.paid || date, date)
      daily[date].newCustomers = daySummary.newCustomers
      daily[date].repeatCustomers = daySummary.repeatCustomers
    }
  }
  return resultFrom({
    gagalPickup: ready || seen.size > 0 ? gagalPickup : null,
    summary,
    ready,
    daily,
  })
}

export async function getMarketplaceShopMetrics({
  channel,
  dateStart,
  dateEnd,
  filterId = 'siap_dibayar',
  brand = '',
} = {}) {
  if (!dateStart || !dateEnd || dateStart > dateEnd) {
    throw new Error('Periode metrik tidak valid.')
  }
  return channel === 'TikTok'
    ? tiktokMetrics({ dateStart, dateEnd, brand })
    : await shopeeMetrics({ dateStart, dateEnd, filterId, brand })
}
