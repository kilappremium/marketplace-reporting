import { liveTimeRange } from './tiktokShopLiveRoster.js'

const SHIFT_RE = /(\d{1,2})[.:](\d{2})\s*[-–]\s*(\d{1,2})[.:](\d{2})/

export function sumField(rows, key) {
  return (rows || []).reduce((total, row) => total + (Number(row?.[key]) || 0), 0)
}

export function viewsOf(row) {
  return Number(row?.total_penonton) || Number(row?.penonton) || 0
}

function weightedPct(rows, key, weightFn) {
  let num = 0
  let den = 0
  for (const row of rows || []) {
    const value = Number(row?.[key]) || 0
    if (value <= 0) continue
    const weight = Number(weightFn(row)) || 0
    const used = weight > 0 ? weight : 1
    num += value * used
    den += used
  }
  return den > 0 ? num / den : 0
}

function enterRoomRate(rows = []) {
  let views = 0
  let impressions = 0
  for (const row of rows) {
    const sessionViews = viewsOf(row)
    const err = Number(row?.err_tiktok) || 0
    if (sessionViews > 0 && err > 0) {
      views += sessionViews
      impressions += sessionViews / (err / 100)
    }
  }
  if (impressions > 0) return (views / impressions) * 100
  return weightedPct(rows, 'err_tiktok', viewsOf)
}

export function computeLiveMetrics(rows = []) {
  const gmv = sumField(rows, 'gmv')
  const pesanan = sumField(rows, 'pesanan')
  const sesi = rows.length
  const durasi = sumField(rows, 'durasi_jam')
  const views = (rows || []).reduce((total, row) => total + viewsOf(row), 0)
  const aov = pesanan > 0 ? gmv / pesanan : 0
  const cvr = views > 0 ? (pesanan / views) * 100 : 0
  const storedGpm = rows.length ? sumField(rows, 'gpm_tayangan') / rows.length : 0
  const gpm = views > 0 ? (gmv / views) * 1000 : storedGpm
  return {
    gmv,
    ctr: weightedPct(rows, 'ctr_tiktok', viewsOf),
    err: enterRoomRate(rows),
    views,
    gpm,
    cvr,
    pesanan,
    sesi,
    durasi,
    aov,
  }
}

export function growthPct(curr, prev) {
  if (!(Number(prev) > 0)) return null
  return ((Number(curr) - Number(prev)) / Number(prev)) * 100
}

export function shiftHoursOf(jadwal) {
  const match = String(jadwal || '').match(SHIFT_RE)
  if (!match) return { from: 0, to: 24 }
  const from = Number(match[1]) + Number(match[2]) / 60
  let to = Number(match[3]) + Number(match[4]) / 60
  if (to === 0) to = 24
  if (to <= from) to += 24
  return { from, to }
}

export function sessionWindow(row) {
  const bukti = String(row?.bukti_screenshot || '')
  if (bukti.startsWith('tiktok-shop-live:')) {
    const range = liveTimeRange(row)
    if (range.start > 0 && range.end > range.start) return range
  }
  const day = String(row?.tanggal || '').slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null
  const { from, to } = shiftHoursOf(row?.jadwal_sesi)
  const midnight = Math.floor(new Date(`${day}T00:00:00+07:00`).getTime() / 1000)
  return {
    start: midnight + Math.round(from * 3600),
    end: midnight + Math.round(to * 3600),
  }
}

export function liveWindowsFromSessions(rows = []) {
  const merged = []
  const sorted = (rows || [])
    .map(sessionWindow)
    .filter((item) => item && item.end > item.start)
    .sort((a, b) => a.start - b.start)
  for (const window of sorted) {
    const last = merged[merged.length - 1]
    if (last && window.start <= last.end + 60) {
      last.end = Math.max(last.end, window.end)
    } else {
      merged.push({ ...window })
    }
  }
  return merged
}

export function inLiveWindows(unix, windows) {
  const sec = Number(unix) || 0
  if (sec <= 0) return false
  if (!windows?.length) return true
  return windows.some((window) => sec >= window.start && sec < window.end)
}
