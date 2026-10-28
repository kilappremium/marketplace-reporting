/**
 * Seller Centre "Total Pengunjung" is unique visitors for the selected
 * period, not the sum of daily uniques. Period totals come from the
 * shop-stats Excel header row on sheet Pesanan Siap Dikirim.
 */
export const PENGUNJUNG_PERIODE = [
  { dateStart: '2026-01-01', dateEnd: '2026-01-31', pengunjung: 421031, produkDiklik: 333802 },
  { dateStart: '2026-02-01', dateEnd: '2026-02-28', pengunjung: 300358, produkDiklik: 328081 },
  { dateStart: '2026-03-01', dateEnd: '2026-03-31', pengunjung: 363988, produkDiklik: 402379 },
  { dateStart: '2026-04-01', dateEnd: '2026-04-30', pengunjung: 325135, produkDiklik: 398593 },
  { dateStart: '2026-05-01', dateEnd: '2026-05-31', pengunjung: 355860, produkDiklik: 400226 },
  { dateStart: '2026-06-01', dateEnd: '2026-06-30', pengunjung: 332999, produkDiklik: 347140 },
  { dateStart: '2026-07-01', dateEnd: '2026-07-31', pengunjung: 295820, produkDiklik: 355220 },
  { dateStart: '2026-08-01', dateEnd: '2026-08-31', pengunjung: 280983, produkDiklik: 337563 },
  { dateStart: '2026-09-01', dateEnd: '2026-09-30', pengunjung: 262631, produkDiklik: 297885 },
  { dateStart: '2026-10-01', dateEnd: '2026-10-09', pengunjung: 117606, produkDiklik: 90009 },
  { dateStart: '2026-10-14', dateEnd: '2026-10-20', pengunjung: 83371, produkDiklik: 64439 },
]

export function lastDayOfMonth(ym) {
  const [year, month] = String(ym || '').split('-').map(Number)
  if (!year || !month) return ''
  const last = new Date(year, month, 0).getDate()
  return `${ym}-${String(last).padStart(2, '0')}`
}

export function isFullCalendarMonth(start, end) {
  if (!start || !end) return false
  if (start.slice(0, 7) !== end.slice(0, 7)) return false
  if (start.slice(8) !== '01') return false
  return end === lastDayOfMonth(start.slice(0, 7))
}

export function previousCalendarMonth(start) {
  const [year, month] = String(start || '').slice(0, 7).split('-').map(Number)
  if (!year || !month) return null
  const prevMonth = month === 1 ? 12 : month - 1
  const prevYear = month === 1 ? year - 1 : year
  const ym = `${prevYear}-${String(prevMonth).padStart(2, '0')}`
  return { start: `${ym}-01`, end: lastDayOfMonth(ym) }
}

function addIsoDays(iso, days) {
  const [year, month, day] = String(iso).split('-').map(Number)
  const dt = new Date(year, month - 1, day + days)
  const y = dt.getFullYear()
  const m = String(dt.getMonth() + 1).padStart(2, '0')
  const d = String(dt.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function isoDayCount(start, end) {
  const [ys, ms, ds] = String(start).split('-').map(Number)
  const [ye, me, de] = String(end).split('-').map(Number)
  const from = new Date(ys, ms - 1, ds)
  const to = new Date(ye, me - 1, de)
  return Math.round((to - from) / 86400000) + 1
}

function shiftYm(ym, delta) {
  const [year, month] = String(ym).split('-').map(Number)
  const idx = year * 12 + (month - 1) + delta
  const y = Math.floor(idx / 12)
  const m = (idx % 12) + 1
  return `${y}-${String(m).padStart(2, '0')}`
}

/**
 * Previous period for month-over-month growth.
 * Full July (31 days) compares to full June (30 days), not a 31-day window.
 * Month-to-date (1st → today) compares to the same dates last month, capped
 * at that month's last day.
 */
export function previousComparisonRange(start, end) {
  if (!start || !end || start > end) return null

  const startYm = start.slice(0, 7)
  const endYm = end.slice(0, 7)
  const fromFirst = start.slice(8, 10) === '01'
  const toLast = end === lastDayOfMonth(endYm)

  if (fromFirst && toLast) {
    const [ys, ms] = startYm.split('-').map(Number)
    const [ye, me] = endYm.split('-').map(Number)
    const n = (ye - ys) * 12 + (me - ms) + 1
    const prevStartYm = shiftYm(startYm, -n)
    const prevEndYm = shiftYm(startYm, -1)
    return { start: `${prevStartYm}-01`, end: lastDayOfMonth(prevEndYm) }
  }

  if (fromFirst && startYm === endYm) {
    const prevYm = shiftYm(startYm, -1)
    const day = Number(end.slice(8, 10))
    const prevLast = Number(lastDayOfMonth(prevYm).slice(8, 10))
    const capped = Math.min(day, prevLast)
    return {
      start: `${prevYm}-01`,
      end: `${prevYm}-${String(capped).padStart(2, '0')}`,
    }
  }

  const days = isoDayCount(start, end)
  const prevEnd = addIsoDays(start, -1)
  return { start: addIsoDays(prevEnd, -(days - 1)), end: prevEnd }
}

export function findPengunjungPeriode(start, end) {
  return PENGUNJUNG_PERIODE.find(
    (row) => row.dateStart === start && row.dateEnd === end
  ) || null
}

/**
 * Exact shop-stats window, or latest month-to-date total that starts on
 * the 1st and ends on or before `end` (running month).
 */
export function resolvePengunjungPeriode(start, end) {
  const exact = findPengunjungPeriode(start, end)
  if (exact) return exact
  if (!start || !end || start.slice(8) !== '01') return null
  const month = start.slice(0, 7)
  const candidates = PENGUNJUNG_PERIODE.filter(
    (row) =>
      row.dateStart === start &&
      row.dateEnd <= end &&
      String(row.dateEnd).startsWith(month)
  )
  candidates.sort((a, b) => String(b.dateEnd).localeCompare(String(a.dateEnd)))
  return candidates[0] || null
}

/**
 * Unique visitors for a date range, matching Seller Centre.
 * Single-day ranges use the daily Excel unique. Multi-day ranges only
 * return a value when shop-stats published a period total for that exact
 * window — never the sum of daily uniques.
 */
export function uniquePengunjungPeriode(start, end, dailyRows = []) {
  if (!start || !end) return null
  if (start === end) {
    const row = dailyRows.find((item) => item.tanggal === start)
    const value = Number(row?.pengunjung_toko)
    return Number.isFinite(value) && value > 0 ? value : 0
  }
  const period = resolvePengunjungPeriode(start, end)
  if (!period) return null
  return period.pengunjung
}
