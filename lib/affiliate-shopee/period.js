import { todayWib } from './parse'

function fromYmd(ymd) {
  const [y, m, d] = ymd.split('-').map(Number)
  return Date.UTC(y, m - 1, d)
}

function ymdFromUtc(ms) {
  return new Date(ms).toISOString().slice(0, 10)
}

export function addDays(ymd, days) {
  return ymdFromUtc(fromYmd(ymd) + days * 86400000)
}

export function startOfWeekMonday(ymd) {
  const date = new Date(fromYmd(ymd))
  const weekday = date.getUTCDay() // 0 Sun
  const offset = weekday === 0 ? -6 : 1 - weekday
  return addDays(ymd, offset)
}

export function startOfMonth(ymd) {
  return `${ymd.slice(0, 7)}-01`
}

export function periodRange(kind = 'this_month', now = new Date()) {
  const today = todayWib(now)
  if (kind === 'this_week') {
    const from = startOfWeekMonday(today)
    return { from, to: today, prevFrom: addDays(from, -7), prevTo: addDays(from, -1) }
  }
  if (kind === 'last_week') {
    const thisStart = startOfWeekMonday(today)
    const from = addDays(thisStart, -7)
    const to = addDays(thisStart, -1)
    return { from, to, prevFrom: addDays(from, -7), prevTo: addDays(from, -1) }
  }
  if (kind === 'last_month') {
    const thisStart = startOfMonth(today)
    const to = addDays(thisStart, -1)
    const from = startOfMonth(to)
    const prevTo = addDays(from, -1)
    const prevFrom = startOfMonth(prevTo)
    return { from, to, prevFrom, prevTo }
  }
  const from = startOfMonth(today)
  const prevTo = addDays(from, -1)
  const prevFrom = startOfMonth(prevTo)
  return { from, to: today, prevFrom, prevTo }
}
