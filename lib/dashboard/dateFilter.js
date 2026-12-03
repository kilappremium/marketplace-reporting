const STORE_KEY = 'kilap-dashboard-dates'
const ISO = /^\d{4}-\d{2}-\d{2}$/

export function isIsoDate(value) {
  return ISO.test(String(value || ''))
}

export function todayWib() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' })
}

export function normalizeDateRange(start, end) {
  if (!isIsoDate(start) || !isIsoDate(end)) return null
  return start <= end ? { start, end } : { start: end, end: start }
}

export function clampDateRange(start, end, maxDate = todayWib()) {
  const range = normalizeDateRange(start, end)
  if (!range) return null
  const cap = isIsoDate(maxDate) ? maxDate : todayWib()
  return normalizeDateRange(
    range.start > cap ? cap : range.start,
    range.end > cap ? cap : range.end,
  )
}

export function readDashboardDates() {
  if (typeof window === 'undefined') return null
  try {
    const raw = sessionStorage.getItem(STORE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    return clampDateRange(parsed?.start, parsed?.end)
  } catch {
    return null
  }
}

export function writeDashboardDates(start, end) {
  const range = clampDateRange(start, end)
  if (!range || typeof window === 'undefined') return range
  try {
    sessionStorage.setItem(STORE_KEY, JSON.stringify(range))
  } catch {
    // ignore quota / private mode
  }
  return range
}

export function clearDashboardDates() {
  if (typeof window === 'undefined') return
  try {
    sessionStorage.removeItem(STORE_KEY)
  } catch {
    // ignore
  }
}

export function readDashboardDatesFromUrl() {
  if (typeof window === 'undefined') return null
  const q = new URLSearchParams(window.location.search)
  return clampDateRange(
    q.get('start') || q.get('dateStart'),
    q.get('end') || q.get('dateEnd'),
  )
}

export function dashboardRangeQuery(start, end) {
  const range = normalizeDateRange(start, end)
  if (!range) return ''
  const q = new URLSearchParams()
  q.set('start', range.start)
  q.set('end', range.end)
  return q.toString()
}
