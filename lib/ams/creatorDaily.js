export const MONTHLY_GMV_TARGET = 30_000_000

export function eachIsoDays(start, end) {
  const dates = []
  let cursor = String(start || '').slice(0, 10)
  const last = String(end || '').slice(0, 10)
  if (!cursor || !last || cursor > last) return dates
  while (cursor <= last) {
    dates.push(cursor)
    const [year, month, day] = cursor.split('-').map(Number)
    cursor = new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10)
  }
  return dates
}

export function daysInMonth(iso) {
  const [year, month] = String(iso || '').slice(0, 7).split('-').map(Number)
  if (!year || !month) return 0
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

export function dailyTargetForMonth(iso) {
  const days = daysInMonth(iso)
  return days ? MONTHLY_GMV_TARGET / days : 0
}

function num(value) {
  if (value == null || value === '' || value === '--') return 0
  const n = Number(String(value).replace(/,/g, ''))
  return Number.isFinite(n) ? n : 0
}

export function amsRowMetrics(row) {
  return {
    gmv: num(row?.sales),
    orders: num(row?.orders),
    items_sold: num(row?.items_sold || row?.gross_item_sold),
    clicks: num(row?.clicks),
    commission: num(row?.est_commission),
  }
}

export function pickCreatorRows(list, { username, affiliateId } = {}) {
  const id = String(affiliateId || '').trim()
  const user = String(username || '').trim().replace(/^@+/, '').toLowerCase()
  return (list || []).filter((row) => {
    if (id && String(row.affiliate_id || '').trim() === id) return true
    const names = [row.affiliate_username, row.affiliate_name, row.username]
      .map((value) => String(value || '').replace(/^@+/, '').toLowerCase())
    return user && names.includes(user)
  })
}

export function buildDailyTable(start, end, amsRows) {
  const byDate = new Map()
  for (const row of amsRows || []) {
    const tanggal = String(row.tanggal || '').slice(0, 10)
    if (!tanggal) continue
    const metrics = amsRowMetrics(row)
    const prev = byDate.get(tanggal) || { tanggal, gmv: 0, orders: 0, items_sold: 0, clicks: 0, commission: 0 }
    byDate.set(tanggal, {
      tanggal,
      gmv: prev.gmv + metrics.gmv,
      orders: prev.orders + metrics.orders,
      items_sold: prev.items_sold + metrics.items_sold,
      clicks: prev.clicks + metrics.clicks,
      commission: prev.commission + metrics.commission,
    })
  }
  const days = eachIsoDays(start, end)
  return days.map((tanggal, index) => {
    const row = byDate.get(tanggal) || { tanggal, gmv: 0, orders: 0, items_sold: 0, clicks: 0, commission: 0 }
    const prev = index > 0
      ? (byDate.get(days[index - 1]) || { gmv: 0 })
      : null
    let delta = null
    if (prev) {
      if (prev.gmv > 0) delta = (row.gmv - prev.gmv) / prev.gmv
      else delta = row.gmv > 0 ? 'baru' : 0
    }
    return {
      ...row,
      cvr: row.clicks > 0 ? row.orders / row.clicks : 0,
      delta,
      channel_split: null,
    }
  })
}

export function sumDaily(rows) {
  return (rows || []).reduce((acc, row) => ({
    gmv: acc.gmv + (Number(row.gmv) || 0),
    orders: acc.orders + (Number(row.orders) || 0),
    items_sold: acc.items_sold + (Number(row.items_sold) || 0),
    clicks: acc.clicks + (Number(row.clicks) || 0),
    commission: acc.commission + (Number(row.commission) || 0),
  }), { gmv: 0, orders: 0, items_sold: 0, clicks: 0, commission: 0 })
}

export function assertDailyMatchesPeriod(dailyRows, periodMetrics, epsilon = 1) {
  const sum = sumDaily(dailyRows)
  const period = {
    gmv: num(periodMetrics?.gmv ?? periodMetrics?.sales),
    orders: num(periodMetrics?.orders),
    items_sold: num(periodMetrics?.items_sold ?? periodMetrics?.gross_item_sold),
    clicks: num(periodMetrics?.clicks),
    commission: num(periodMetrics?.commission ?? periodMetrics?.est_commission),
  }
  const gaps = ['gmv', 'orders', 'items_sold', 'clicks', 'commission']
    .filter((key) => Math.abs(sum[key] - period[key]) > epsilon)
  return { ok: gaps.length === 0, sum, period, gaps }
}

export function monthProgress(gmv, monthIso, todayIso) {
  const month = String(monthIso || todayIso || '').slice(0, 7)
  const days = daysInMonth(`${month}-01`)
  const last = `${month}-${String(days).padStart(2, '0')}`
  const today = String(todayIso || '').slice(0, 10)
  const remaining = Math.max(0, MONTHLY_GMV_TARGET - (Number(gmv) || 0))
  const inMonth = today.startsWith(month)
  const leftDays = inMonth && today <= last
    ? Math.max(1, eachIsoDays(today, last).length)
    : 0
  return {
    target: MONTHLY_GMV_TARGET,
    gmv: Number(gmv) || 0,
    pct: MONTHLY_GMV_TARGET ? (Number(gmv) || 0) / MONTHLY_GMV_TARGET : 0,
    remaining,
    leftDays,
    runRate: leftDays > 0 ? remaining / leftDays : null,
    dailyTarget: dailyTargetForMonth(`${month}-01`),
  }
}

export function channelLabel(value) {
  const raw = String(value || '').toLowerCase()
  if (!raw) return ''
  if (raw.includes('live')) return 'Live'
  if (raw.includes('video')) return 'Video'
  if (raw.includes('instagram') || raw.includes('facebook') || raw.includes('social') || raw.includes('medsos')) {
    return 'Medsos'
  }
  return ''
}

export function groupContentByDate(list, username) {
  const user = String(username || '').replace(/^@+/, '').toLowerCase()
  const byDate = {}
  for (const row of list || []) {
    const names = [row.affiliate_username, row.affiliate_name]
      .map((value) => String(value || '').replace(/^@+/, '').toLowerCase())
    if (user && !names.includes(user)) continue
    const tanggal = String(row.posted_at || '').slice(0, 10)
    if (!tanggal) continue
    if (!byDate[tanggal]) byDate[tanggal] = []
    byDate[tanggal].push({
      content_id: row.content_id,
      content_title: row.content_title,
      channel: row.channel,
      sales: num(row.sales),
      orders: num(row.orders),
      watch_url: row.watch_url,
    })
  }
  return byDate
}
