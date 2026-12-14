import HOST_CALENDAR from './tiktokShopHostCalendar.js'
import EXCEL_HOSTS from './tiktokShopExcelHosts.js'
import { isKilapHostSession, isOfficerName, normalizeJadwalSesi } from './livestreamShared.js'

const WIB_OFFSET = 7 * 3600

const SHIFT1 = 'TIKTOK | Shift 1 (06.00 - 12.00)'
const SHIFT2 = 'TIKTOK | Shift 2 (12.00 - 18.00)'
const SHIFT3 = 'TIKTOK | Shift 3 (18.00 - 00.00)'
const SHIFT4 = 'TIKTOK | Shift 4 (00.00 - 06.00)'
const BAWAH1 = 'TIKTOK BAWAH | Shift 1 (11.00 - 15.00)'
const BAWAH2 = 'TIKTOK BAWAH | Shift 2 (18.00 - 22.00)'

export const TIKTOK_SHOP_ACCOUNTS = [
  { key: 'kilappremium', label: 'kilappremium', brand: 'Kilap Premium' },
  { key: 'kilappremium.id', label: 'kilappremium.id', brand: 'kilappremium.id' },
  { key: 'zonakilap', label: 'zonakilap', brand: 'Zona Kilap' },
]

export const TIKTOK_SHOP_HOSTS = [
  'Safa', 'Ira', 'Huni', 'Aca', 'Afi', 'Sale', 'Salman', 'Aldy',
  'Anggi', 'Keyla', 'Dyna',
  'Aya', 'Kia', 'Novita', 'Dea', 'Elsa',
  'Okta', 'Rani',
  'Fidella', 'Lavenia', 'Qonita',
]

export const TIKTOK_SHOP_SHIFT_ROSTER = {
  kilappremium: [
    { key: SHIFT1, host: 'Safa', from: 6, to: 12, activeFrom: '2026-01-01' },
    { key: SHIFT2, host: 'Ira', from: 12, to: 18, activeFrom: '2026-01-01', activeTo: '2026-11-01' },
    { key: SHIFT2, host: 'Huni', from: 12, to: 18, activeFrom: '2026-11-02' },
    { key: SHIFT3, host: 'Sale', from: 18, to: 24, activeFrom: '2026-01-01', activeTo: '2026-01-27' },
    { key: SHIFT3, host: 'Afi', from: 18, to: 24, activeFrom: '2026-01-28', activeTo: '2026-07-31' },
    { key: SHIFT3, host: 'Huni', from: 18, to: 24, activeFrom: '2026-08-01', activeTo: '2026-11-01' },
    { key: SHIFT3, host: 'Salman', from: 18, to: 24, activeFrom: '2026-11-02', activeTo: '2026-11-29' },
    { key: SHIFT3, host: 'Aldy', from: 18, to: 24, activeFrom: '2026-11-30' },
    { key: SHIFT4, host: 'Anggi', from: 0, to: 6, activeFrom: '2026-01-01', activeTo: '2026-04-30' },
    { key: SHIFT4, host: 'Keyla', from: 0, to: 6, activeFrom: '2026-05-01', activeTo: '2026-05-31' },
    { key: SHIFT4, host: 'Dyna', from: 0, to: 6, activeFrom: '2026-06-01' },
  ],
  'kilappremium.id': [
    { key: BAWAH1, host: 'Kia', from: 11, to: 15, activeFrom: '2026-07-21', activeTo: '2026-08-10' },
    { key: BAWAH1, host: 'Aya', from: 11, to: 15, activeFrom: '2026-08-11' },
    { key: BAWAH2, host: 'Novita', from: 18, to: 22, activeFrom: '2026-07-22', activeTo: '2026-10-04' },
    { key: BAWAH2, host: 'Elsa', from: 18, to: 22, activeFrom: '2026-10-05', activeTo: '2026-10-11' },
    { key: BAWAH2, host: 'Dea', from: 18, to: 22, activeFrom: '2026-10-12' },
  ],
  zonakilap: [
    { key: BAWAH1, host: 'Okta', from: 11, to: 15, activeFrom: '2026-08-12' },
    { key: BAWAH2, host: 'Rani', from: 18, to: 22, activeFrom: '2026-07-29', activeTo: '2026-10-29' },
    { key: BAWAH2, host: 'Okta', from: 18, to: 22, activeFrom: '2026-10-30' },
  ],
}

export const TIKTOK_SHOP_SHIFT_OPTIONS = [
  SHIFT1,
  SHIFT2,
  SHIFT3,
  SHIFT4,
  BAWAH1,
  BAWAH2,
]

function rosterOf(account) {
  return TIKTOK_SHOP_SHIFT_ROSTER[accountKeyOf(account)] || TIKTOK_SHOP_SHIFT_ROSTER[account] || []
}

function shiftWindowsOf(account) {
  const seen = new Set()
  const windows = []
  for (const shift of rosterOf(account)) {
    if (seen.has(shift.key)) continue
    seen.add(shift.key)
    windows.push({ key: shift.key, from: shift.from, to: shift.to })
  }
  return windows
}

export function accountKeyOf(username) {
  const raw = String(username || '').trim().replace(/^@/, '').toLowerCase()
  if (!raw) return ''
  if (raw === 'kilappremium.id' || raw.endsWith('.id')) return 'kilappremium.id'
  if (raw.includes('zona')) return 'zonakilap'
  if (raw.includes('kilappremium')) return 'kilappremium'
  return raw
}

export function accountLabelOf(key) {
  return TIKTOK_SHOP_ACCOUNTS.find((item) => item.key === key)?.label || key || '—'
}

export function parseTiktokShopLiveMarker(bukti) {
  const text = String(bukti || '')
  if (!text.startsWith('tiktok-shop-live:')) return { start: 0, end: 0, id: '', accountType: '' }
  const parts = text.split(':')
  return {
    accountType: parts[1] || '',
    id: parts[2] || '',
    start: Number(parts[3]) || 0,
    end: Number(parts[4]) || 0,
  }
}

function jakartaMidnight(iso) {
  const day = String(iso || '').slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return 0
  return Math.floor(new Date(`${day}T00:00:00+07:00`).getTime() / 1000)
}

export function liveTimeRange(row) {
  const marker = parseTiktokShopLiveMarker(row?.bukti_screenshot)
  const start = Number(row?.startTime) || marker.start || jakartaMidnight(row?.tanggal)
  const hours = Number(row?.durasi_jam) || 0
  let end = marker.end || 0
  if (end <= 0) {
    end = hours > 0 ? start + Math.round(hours * 3600) : Math.floor(Date.now() / 1000)
  }
  if (start > 0 && end < start) end = start
  return { start, end }
}

export function wibHourOf(unix) {
  const sec = Number(unix) || 0
  if (sec <= 0) return 0
  return new Date((sec + WIB_OFFSET) * 1000).getUTCHours()
}

export function wibDateOf(unix) {
  const sec = Number(unix) || 0
  if (sec <= 0) return ''
  const date = new Date((sec + WIB_OFFSET) * 1000)
  const year = date.getUTCFullYear()
  const month = String(date.getUTCMonth() + 1).padStart(2, '0')
  const day = String(date.getUTCDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function isShiftActiveAt(shift, unix) {
  const sec = Number(unix) || 0
  if (shift?.activeFrom && sec < jakartaMidnight(shift.activeFrom)) return false
  if (shift?.activeTo && sec >= jakartaMidnight(shift.activeTo) + 86400) return false
  return true
}

function calendarHost(account, shiftKey, date) {
  return HOST_CALENDAR?.[account]?.[shiftKey]?.[date] || ''
}

function periodHost(account, shiftKey, unix) {
  const matches = rosterOf(account).filter((shift) => (
    shift.key === shiftKey && isShiftActiveAt(shift, unix)
  ))
  return matches[0]?.host || ''
}

export function hostAt(account, unix, shiftKey) {
  const key = accountKeyOf(account) || account
  const date = wibDateOf(unix)
  return calendarHost(key, shiftKey, date) || periodHost(key, shiftKey, unix) || ''
}

export function currentRosterHost(account, unix = Math.floor(Date.now() / 1000)) {
  const hour = wibHourOf(unix)
  const window = shiftWindowsOf(account).find((shift) => hour >= shift.from && hour < shift.to)
  if (!window) return ''
  return hostAt(account, unix, window.key)
}

export function currentRosterShift(account, unix = Math.floor(Date.now() / 1000)) {
  const hour = wibHourOf(unix)
  const window = shiftWindowsOf(account).find((shift) => hour >= shift.from && hour < shift.to)
  if (!window) return null
  const host = hostAt(account, unix, window.key)
  return { ...window, host }
}

export function rosterCalendarStart() {
  let min = ''
  for (const shifts of Object.values(HOST_CALENDAR || {})) {
    for (const days of Object.values(shifts || {})) {
      for (const date of Object.keys(days || {})) {
        if (!min || date < min) min = date
      }
    }
  }
  return min || '2026-01-01'
}

export function allRosterHosts() {
  const extra = new Set()
  for (const shifts of Object.values(HOST_CALENDAR || {})) {
    for (const days of Object.values(shifts || {})) {
      for (const host of Object.values(days || {})) {
        if (host) extra.add(host)
      }
    }
  }
  return [
    ...TIKTOK_SHOP_HOSTS,
    ...[...extra].filter((host) => !TIKTOK_SHOP_HOSTS.includes(host)).sort((a, b) => a.localeCompare(b, 'id')),
  ]
}

function share(value, weight) {
  return (Number(value) || 0) * weight
}

function isOvernightShift(window) {
  return Number(window?.to) >= 24
}

function sliceCalendarDate(window, unix, hours) {
  if (isOvernightShift(window)) {
    const endUnix = (Number(unix) || 0) + (Number(hours) || 0) * 3600
    return wibDateOf(endUnix) || wibDateOf(unix)
  }
  return wibDateOf(unix)
}

export function shiftWindowOnDate(date, shiftKey) {
  const day = String(date || '').slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !shiftKey) return null
  const window = Object.values(TIKTOK_SHOP_SHIFT_ROSTER)
    .flat()
    .find((shift) => shift.key === shiftKey)
  if (window?.from == null || window?.to == null) return null
  const midnight = jakartaMidnight(day)
  if (isOvernightShift(window)) {
    return {
      start: midnight - Math.round((24 - window.from) * 3600),
      end: midnight + Math.round((window.to - 24) * 3600),
    }
  }
  return {
    start: midnight + Math.round(window.from * 3600),
    end: midnight + Math.round(window.to * 3600),
  }
}

function enumerateShiftSlices(startSec, endSec, windows) {
  const start = Number(startSec) || 0
  const end = Number(endSec) || 0
  if (start <= 0 || end <= start || !windows.length) return []
  const startWib = start + WIB_OFFSET
  const endWib = end + WIB_OFFSET
  let day = Math.floor(startWib / 86400) * 86400
  const slices = []
  for (let i = 0; i < 45 && day < endWib; i += 1) {
    for (const window of windows) {
      const a = Math.max(startWib, day + window.from * 3600)
      const b = Math.min(endWib, day + window.to * 3600)
      if (b <= a) continue
      const unix = a - WIB_OFFSET
      const hours = (b - a) / 3600
      slices.push({
        ...window,
        startDate: wibDateOf(unix),
        date: sliceCalendarDate(window, unix, hours),
        hours,
        unix,
      })
    }
    day += 86400
  }
  return slices
}

const REPORT_SHIFT_KEYS = [SHIFT1, SHIFT2, SHIFT3, SHIFT4, BAWAH1, BAWAH2]

function hostAccountIndex() {
  const accounts = new Map()
  const add = (host, account) => {
    if (!host || !account) return
    if (!accounts.has(host)) accounts.set(host, new Set())
    accounts.get(host).add(account)
  }
  for (const [account, shifts] of Object.entries(TIKTOK_SHOP_SHIFT_ROSTER)) {
    for (const shift of shifts) add(shift.host, account)
  }
  for (const [account, shifts] of Object.entries(HOST_CALENDAR || {})) {
    for (const days of Object.values(shifts || {})) {
      for (const host of Object.values(days || {})) add(host, account)
    }
  }
  const names = new Map()
  for (const host of accounts.keys()) names.set(host.toLowerCase(), host)
  for (const host of TIKTOK_SHOP_HOSTS) names.set(host.toLowerCase(), host)
  return { accounts, names }
}

let hostIndex = null
function getHostIndex() {
  if (!hostIndex) hostIndex = hostAccountIndex()
  return hostIndex
}

function canonicalHost(name) {
  const raw = String(name || '').trim().replace(/\s+/g, ' ')
  if (!raw) return ''
  const known = (value) => getHostIndex().names.get(String(value || '').trim().toLowerCase()) || ''
  const direct = known(raw)
  if (direct) return direct
  const plain = raw
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .replace(/\b(freelance|intern|magang|pengganti)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return known(plain) || plain || raw
}

function reportShiftKey(jadwal) {
  const text = normalizeJadwalSesi(jadwal)
  if (!text || /shopee|purfress/i.test(text)) return ''
  const exact = REPORT_SHIFT_KEYS.find((key) => text === key || text.startsWith(key))
  if (exact) return exact
  const shift = text.match(/shift\s*([1-4])/i)
  if (!shift) return ''
  const prefix = /bawah/i.test(text) ? 'TIKTOK BAWAH' : 'TIKTOK'
  return REPORT_SHIFT_KEYS.find((key) => key.startsWith(`${prefix} | Shift ${shift[1]}`)) || ''
}

function accountFromReport(row, shiftKey, host) {
  const brand = String(row?.brand || '').toLowerCase()
  if (brand.includes('pengkilap')) return 'kilappremium.id'
  if (brand.includes('affiliate') || brand.includes('zona')) return 'zonakilap'
  if (brand.includes('kilap')) return 'kilappremium'
  const knownAccounts = [...(getHostIndex().accounts.get(host) || [])]
  if (shiftKey.startsWith('TIKTOK BAWAH')) return knownAccounts.length === 1 ? knownAccounts[0] : ''
  return 'kilappremium'
}

function reportEntries(rows) {
  const entries = []
  for (const row of rows || []) {
    if (!isKilapHostSession(row)) continue
    const shiftKey = reportShiftKey(row?.jadwal_sesi)
    const date = String(row?.tanggal || '').slice(0, 10)
    const host = canonicalHost(row?.nama_host)
    if (!shiftKey || !date || !host || !isOfficerName(host)) continue
    const account = accountFromReport(row, shiftKey, host)
    if (!account) continue
    entries.push({ account, date, shiftKey, host, row })
  }
  return entries
}

export function dailyReportHostOverrides(rows) {
  const latest = new Map()
  for (const entry of reportEntries(rows)) {
    const key = `${entry.account}|${entry.date}|${entry.shiftKey}`
    const at = Date.parse(entry.row?.created_at || '') || 0
    const current = latest.get(key)
    // Satu host per slot: laporan spreadsheet terbaru menimpa roster,
    // termasuk pengganti freelance mendadak.
    if (!current || at >= current.at) latest.set(key, { host: entry.host, at })
  }
  const overrides = new Map()
  for (const [key, value] of latest) {
    if (value.host) overrides.set(key, [value.host])
  }
  return overrides
}

export function mergeHostOverrides(rows) {
  const overrides = new Map()
  for (const [key, host] of Object.entries(EXCEL_HOSTS)) {
    const name = canonicalHost(host)
    if (name) overrides.set(key, [name])
  }
  // Laporan harian yang baru disubmit adalah host yang benar-benar mengisi sesi,
  // termasuk pengganti. Jadwal lama di Excel tidak menimpa nama itu.
  const reported = dailyReportHostOverrides(rows)
  for (const [key, hosts] of reported) {
    if (hosts.length) overrides.set(key, hosts)
  }
  return overrides
}

export function hostsOnDuty(account, unix = Math.floor(Date.now() / 1000), overrides) {
  const key = accountKeyOf(account) || account
  const shift = currentRosterShift(key, unix)
  if (!shift) return []
  return hostsForShift(overrides, key, wibDateOf(unix), shift.key, shift.host)
}

function reportWeightOk(gmv, pesanan, penonton) {
  if (penonton > 20000) return false
  if (gmv < 200000 && pesanan < 15) return false
  return gmv > 0 || pesanan > 0
}

export function dailyReportShiftWeights(rows) {
  const weights = new Map()
  for (const entry of reportEntries(rows)) {
    const gmv = Number(entry.row?.gmv) || 0
    const pesanan = Number(entry.row?.pesanan) || 0
    const penonton = Number(entry.row?.penonton) || Number(entry.row?.total_penonton) || 0
    const hours = Number(entry.row?.durasi_jam) || 6
    if (!reportWeightOk(gmv, pesanan, penonton) || hours <= 0) continue
    weights.set(`${entry.account}|${entry.date}|${entry.shiftKey}`, { gmv, pesanan, penonton, hours })
  }
  return weights
}

function listedHosts(overrides, account, date, shiftKey) {
  if (!date || !shiftKey) return []
  const value = overrides?.get?.(`${account}|${date}|${shiftKey}`)
  return Array.isArray(value) ? value.filter(Boolean) : (value ? [canonicalHost(value)] : [])
}

function hostsForShift(overrides, account, date, shiftKey, fallback, startDate) {
  const fromDate = listedHosts(overrides, account, date, shiftKey)
  const chosen = fromDate.length ? fromDate : listedHosts(overrides, account, startDate, shiftKey)
  if (!chosen.length) return fallback ? [fallback] : []
  const replacements = chosen.filter((host) => host !== fallback)
  return replacements.length ? replacements : chosen
}

export function shortShiftLabel(shiftKey) {
  const text = String(shiftKey || '')
  const match = text.match(/Shift\s+\d+\s*\([^)]*\)/i)
  if (!match) return text
  return /bawah/i.test(text) ? `Bawah ${match[0]}` : match[0]
}

export function sliceSessionKey(slice) {
  return JSON.stringify([
    slice?.date || '',
    slice?.accountKey || '',
    slice?.shiftKey || '',
    slice?.hostName || '',
  ])
}

export function parseSessionKey(value) {
  try {
    const parsed = JSON.parse(String(value || ''))
    if (!Array.isArray(parsed) || parsed.length < 4) return null
    const [date, accountKey, shiftKey, hostName] = parsed
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ''))) return null
    return {
      date: String(date),
      accountKey: String(accountKey || ''),
      shiftKey: String(shiftKey || ''),
      hostName: String(hostName || ''),
    }
  } catch {
    return null
  }
}

function minuteOverlap(intervals, start, end) {
  let gmv = 0
  let orders = 0
  let views = 0
  if (!intervals?.length || end <= start) return null
  for (const point of intervals) {
    const open = Number(point[0]) || 0
    const close = Number(point[1]) || open + 60
    const from = Math.max(start, open)
    const to = Math.min(end, close)
    if (to <= from || close <= open) continue
    const fraction = (to - from) / (close - open)
    gmv += (Number(point[2]) || 0) * fraction
    orders += (Number(point[3]) || 0) * fraction
    views += (Number(point[4]) || 0) * fraction
  }
  if (gmv <= 0 && orders <= 0 && views <= 0) return null
  return { gmv, orders, views }
}

function sliceHostMetrics(item, { intervals, rowGmv, rowOrders, rowWatch, hourTotal }) {
  const windowHours = item.windowHours || item.hours
  const overlap = intervals?.length
    ? minuteOverlap(intervals, item.unix, item.unix + windowHours * 3600)
    : null
  const metricShare = item.metricShare || 1
  const minuteGmv = overlap ? overlap.gmv * metricShare : 0
  const minuteOrders = overlap ? overlap.orders * metricShare : 0
  const minuteViews = overlap ? overlap.views * metricShare : 0
  const hourShare = hourTotal > 0 ? item.hours / hourTotal : 0
  return {
    gmv: minuteGmv > 0 ? minuteGmv : share(rowGmv, hourShare),
    pesanan: minuteOrders > 0 ? minuteOrders : share(rowOrders, hourShare),
    penonton: minuteViews > 0 ? minuteViews : share(rowWatch, hourShare),
    weight: hourShare,
  }
}

export function attributeTiktokShopLive(row, hostOverrides, _shiftWeights, minuteSeries) {
  const account = accountKeyOf(row?.nama_host)
  const { start, end } = liveTimeRange(row)
  const durationHours = Math.max((end - start) / 3600, Number(row?.durasi_jam) || 0, 0.01)
  const windows = shiftWindowsOf(account)
  const base = {
    sessionKey: row?.id || row?.bukti_screenshot || `${account}:${start}`,
    row,
    accountKey: account,
    accountLabel: accountLabelOf(account),
    start,
    end,
  }
  if (!windows.length) {
    return [{
      ...base,
      hostName: row?.nama_host || '—',
      shiftKey: '',
      hours: durationHours,
      gmv: Number(row?.gmv) || 0,
      pesanan: Number(row?.pesanan) || 0,
      penonton: Number(row?.penonton) || 0,
      total_penonton: Number(row?.total_penonton) || Number(row?.penonton) || 0,
      weight: 1,
    }]
  }

  const rawSlices = enumerateShiftSlices(start, end, windows)
    .flatMap((slice) => {
      const hosts = hostsForShift(
        hostOverrides,
        account,
        slice.date,
        slice.key,
        hostAt(account, slice.unix, slice.key),
        slice.startDate,
      )
      if (!hosts.length) return [{ ...slice, host: '' }]
      const metricShare = 1 / hosts.length
      return hosts.map((host) => ({
        ...slice,
        host,
        hours: slice.hours * metricShare,
        windowHours: slice.hours,
        metricShare,
      }))
    })
    .filter((slice) => slice.hours > 0.01)

  const assignedHours = rawSlices.reduce((sum, item) => sum + item.hours, 0)
  const leftoverHours = Math.max(0, durationHours - assignedHours)
  const pieces = rawSlices.filter((item) => item.host)
  if (leftoverHours > 0.05 || rawSlices.some((item) => !item.host && item.hours > 0.05)) {
    const unnamed = leftoverHours + rawSlices
      .filter((item) => !item.host)
      .reduce((sum, item) => sum + item.hours, 0)
    if (unnamed > 0.05) {
      pieces.push({
        host: 'Sebelum roster',
        key: '',
        hours: unnamed,
        unix: start,
      })
    }
  }

  if (!pieces.length) {
    return [{
      ...base,
      hostName: 'Sebelum roster',
      shiftKey: '',
      hours: durationHours,
      gmv: Number(row?.gmv) || 0,
      pesanan: Number(row?.pesanan) || 0,
      penonton: Number(row?.penonton) || 0,
      total_penonton: Number(row?.total_penonton) || Number(row?.penonton) || 0,
      weight: 1,
    }]
  }

  const hourTotal = pieces.reduce((sum, item) => sum + item.hours, 0) || durationHours
  const marker = parseTiktokShopLiveMarker(row?.bukti_screenshot)
  const intervals = minuteSeries?.[marker.id]
  const metricsCtx = {
    intervals,
    rowGmv: Number(row?.gmv) || 0,
    rowOrders: Number(row?.pesanan) || 0,
    rowWatch: Number(row?.total_penonton) || Number(row?.penonton) || 0,
    hourTotal,
  }
  return pieces.map((item) => {
    const metrics = sliceHostMetrics(item, metricsCtx)
    return {
      ...base,
      hostName: item.host,
      shiftKey: item.key || '',
      date: item.date || wibDateOf(item.unix) || row?.tanggal || '',
      hours: item.hours,
      gmv: metrics.gmv,
      pesanan: metrics.pesanan,
      penonton: metrics.penonton,
      total_penonton: metrics.penonton,
      weight: metrics.weight,
    }
  })
}

export function summarizeHosts(slices) {
  const byShift = new Map()
  for (const slice of slices) {
    const hostName = slice.hostName || '—'
    const shiftKey = slice.shiftKey || ''
    const accountKey = slice.accountKey || ''
    const key = `${hostName}|${accountKey}|${shiftKey}`
    if (!byShift.has(key)) {
      byShift.set(key, {
        hostName,
        accountKey,
        accountLabel: slice.accountLabel,
        shiftKey,
        gmv: 0,
        pesanan: 0,
        penonton: 0,
        hours: 0,
        sessions: new Set(),
      })
    }
    const rec = byShift.get(key)
    rec.gmv += Number(slice.gmv) || 0
    rec.pesanan += Number(slice.pesanan) || 0
    rec.penonton += Number(slice.penonton) || 0
    rec.hours += Number(slice.hours) || 0
    rec.sessions.add(`${slice.date || ''}|${shiftKey || hostName}`)
    if (!rec.accountKey) rec.accountKey = accountKey
  }
  return [...byShift.values()]
    .map((row) => ({
      ...row,
      pesanan: Math.round(row.pesanan),
      penonton: Math.round(row.penonton),
      sessions: row.sessions.size,
      shiftLabel: shortShiftLabel(row.shiftKey),
    }))
    .sort((a, b) => b.gmv - a.gmv || a.hostName.localeCompare(b.hostName, 'id'))
}

function allocateIntegers(total, weights) {
  const target = Math.round(Number(total) || 0)
  const safe = weights.map((value) => (Number(value) > 0 ? Number(value) : 0))
  if (target <= 0 || !safe.length) return safe.map(() => 0)
  const sum = safe.reduce((acc, value) => acc + value, 0)
  if (sum <= 0) return safe.map(() => 0)
  const raw = safe.map((value) => (target * value) / sum)
  const floors = raw.map((value) => Math.floor(value + 1e-9))
  let left = target - floors.reduce((acc, value) => acc + value, 0)
  const rank = raw
    .map((value, index) => ({ index, frac: value - floors[index] }))
    .sort((a, b) => b.frac - a.frac || a.index - b.index)
  const out = floors.slice()
  for (let i = 0; i < rank.length && left > 0; i += 1) {
    out[rank[i].index] += 1
    left -= 1
  }
  return out
}

export function applyDailyShopLive(slices, days) {
  if (!slices?.length || !days?.length) return slices || []
  const byDate = new Map()
  for (const day of days) {
    const date = String(day?.date || '').slice(0, 10)
    if (date) byDate.set(date, day)
  }
  const groups = new Map()
  slices.forEach((slice, index) => {
    const date = slice?.date || ''
    if (!groups.has(date)) groups.set(date, [])
    groups.get(date).push(index)
  })
  const next = slices.map((slice) => ({ ...slice }))
  for (const [date, indexes] of groups) {
    const day = byDate.get(date)
    const gmv = Number(day?.gmv) || 0
    if (!day || gmv <= 0) continue
    const gmvWeights = indexes.map((index) => Number(next[index].gmv) || 0)
    const hourWeights = indexes.map((index) => Number(next[index].hours) || 0)
    const orderWeights = indexes.map((index) => Number(next[index].pesanan) || 0)
    const gmvBase = gmvWeights.some((value) => value > 0) ? gmvWeights : hourWeights
    const orderBase = orderWeights.some((value) => value > 0) ? orderWeights : gmvBase
    const gmvOut = allocateIntegers(gmv, gmvBase)
    const orderOut = allocateIntegers(day.skuOrders, orderBase)
    indexes.forEach((index, position) => {
      next[index] = { ...next[index], gmv: gmvOut[position], pesanan: orderOut[position] }
    })
  }
  return next
}

export function groupAttributedSessions(slices, { perDay = false } = {}) {
  const map = new Map()
  for (const slice of slices) {
    const key = perDay
      ? [slice.accountKey || '', slice.date || '', slice.shiftKey || '', slice.hostName || ''].join('|')
      : slice.sessionKey
    if (!map.has(key)) {
      map.set(key, {
        ...slice.row,
        gmv: 0,
        pesanan: 0,
        penonton: 0,
        total_penonton: 0,
        durasi_jam: 0,
        hostNames: new Set(),
        shiftKeys: new Set(),
        dates: new Set(),
        buktiList: [],
        ctrWeight: 0,
        ctrViews: 0,
        errWeight: 0,
        errViews: 0,
        accountKey: slice.accountKey,
        accountLabel: slice.accountLabel,
      })
    }
    const rec = map.get(key)
    const sliceViews = Number(slice.total_penonton) || Number(slice.penonton) || 0
    const sliceGmv = Number(slice.gmv) || 0
    rec.gmv += sliceGmv
    rec.pesanan += Number(slice.pesanan) || 0
    rec.penonton += Number(slice.penonton) || 0
    rec.total_penonton += Number(slice.total_penonton) || 0
    rec.durasi_jam += Number(slice.hours) || 0
    rec.hostNames.add(slice.hostName)
    if (slice.shiftKey) rec.shiftKeys.add(slice.shiftKey)
    if (slice.date) rec.dates.add(slice.date)
    const bukti = slice.row?.bukti_screenshot
    if (bukti && !rec.buktiList.includes(bukti)) rec.buktiList.push(bukti)
    if (sliceGmv >= (rec.leadGmv || 0)) {
      rec.leadGmv = sliceGmv
      if (slice.row?.jadwal_sesi) rec.jadwal_sesi = slice.row.jadwal_sesi
      if (bukti) rec.bukti_screenshot = bukti
    }
    const ctr = Number(slice.row?.ctr_tiktok) || 0
    const err = Number(slice.row?.err_tiktok) || 0
    if (sliceViews > 0 && ctr > 0) {
      rec.ctrWeight += ctr * sliceViews
      rec.ctrViews += sliceViews
    }
    if (sliceViews > 0 && err > 0) {
      rec.errWeight += err * sliceViews
      rec.errViews += sliceViews
    }
  }
  return [...map.values()].map((row) => {
    const dates = [...row.dates].sort()
    const hostName = [...row.hostNames][0] || ''
    const shiftKey = [...row.shiftKeys][0] || ''
    const tanggal = dates.length === 1 ? dates[0] : (dates[0] || row.tanggal)
    return {
      ...row,
      tanggal,
      pesanan: Math.round(row.pesanan),
      penonton: Math.round(row.penonton),
      ctr_tiktok: row.ctrViews > 0 ? row.ctrWeight / row.ctrViews : row.ctr_tiktok,
      err_tiktok: row.errViews > 0 ? row.errWeight / row.errViews : row.err_tiktok,
      hostLabel: [...row.hostNames].join(', '),
      shiftLabel: [...row.shiftKeys].map(shortShiftLabel).join(' · ') || '',
      sessionKey: sliceSessionKey({
        date: tanggal,
        accountKey: row.accountKey,
        shiftKey,
        hostName,
      }),
    }
  })
}
