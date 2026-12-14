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

export function liveDailyRows(rows = []) {
  const groups = new Map()
  for (const row of rows) {
    const tanggal = String(row?.tanggal || '').slice(0, 10)
    if (!tanggal) continue
    if (!groups.has(tanggal)) groups.set(tanggal, [])
    groups.get(tanggal).push(row)
  }
  return [...groups.keys()].sort().map((tanggal) => {
    const dayRows = groups.get(tanggal)
    const metrics = computeLiveMetrics(dayRows)
    let klik = 0
    let peak = 0
    let watchNum = 0
    let watchDen = 0
    for (const row of dayRows) {
      klik += Number(row?.klik_produk_tiktok) || 0
      peak = Math.max(peak, Number(row?.penonton_puncak) || 0)
      const watched = Number(row?.durasi_ditonton) || 0
      if (watched <= 0) continue
      const weight = viewsOf(row) || 1
      watchNum += watched * weight
      watchDen += weight
    }
    return {
      tanggal,
      gmv: Math.round(metrics.gmv),
      ctr: Number(metrics.ctr.toFixed(2)),
      err: Number(metrics.err.toFixed(2)),
      views: Math.round(metrics.views),
      gpm: Math.round(metrics.gpm),
      cvr: Number(metrics.cvr.toFixed(2)),
      pesanan: Math.round(metrics.pesanan),
      sesi: metrics.sesi,
      durasi: Number(metrics.durasi.toFixed(2)),
      aov: Math.round(metrics.aov),
      klik,
      peak,
      durasi_ditonton: watchDen > 0 ? Number((watchNum / watchDen).toFixed(1)) : 0,
    }
  })
}

export const LIVE_DAILY_COLUMNS = [
  { label: 'Tanggal', key: 'tanggal' },
  { label: 'GMV', key: 'gmv' },
  { label: 'CTR %', key: 'ctr' },
  { label: 'ERR %', key: 'err' },
  { label: 'Views', key: 'views' },
  { label: 'GPM', key: 'gpm' },
  { label: 'CVR %', key: 'cvr' },
  { label: 'Jumlah pesanan', key: 'pesanan' },
  { label: 'Jumlah sesi', key: 'sesi' },
  { label: 'Durasi jam', key: 'durasi' },
  { label: 'AOV', key: 'aov' },
  { label: 'Klik produk', key: 'klik' },
  { label: 'Peak CCU', key: 'peak' },
  { label: 'Durasi ditonton', key: 'durasi_ditonton' },
]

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

const dailyCheck = liveDailyRows([
  { tanggal: '2026-12-01', gmv: 1000, pesanan: 2, durasi_jam: 1, total_penonton: 100, ctr_tiktok: 10, err_tiktok: 20, klik_produk_tiktok: 4, penonton_puncak: 8, durasi_ditonton: 30 },
  { tanggal: '2026-12-01', gmv: 500, pesanan: 1, durasi_jam: 2, total_penonton: 50, klik_produk_tiktok: 1, penonton_puncak: 3, durasi_ditonton: 10 },
])
if (
  dailyCheck.length !== 1
  || dailyCheck[0].gmv !== 1500
  || dailyCheck[0].sesi !== 2
  || dailyCheck[0].klik !== 5
  || dailyCheck[0].peak !== 8
  || dailyCheck[0].ctr !== 10
  || dailyCheck[0].durasi_ditonton !== 23.3
) {
  throw new Error('liveDailyRows check failed')
}

export function inLiveWindows(unix, windows) {
  const sec = Number(unix) || 0
  if (sec <= 0) return false
  if (!windows?.length) return true
  return windows.some((window) => sec >= window.start && sec < window.end)
}
