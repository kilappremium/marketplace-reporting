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

export function eachDate(from, to) {
  const out = []
  for (let date = from; date <= to; date = addDays(date, 1)) out.push(date)
  return out
}

export function rangeFromPreset(preset, now = new Date()) {
  const today = todayWib(now)
  if (preset === 'today') {
    return { from: today, to: today, prevFrom: addDays(today, -1), prevTo: addDays(today, -1) }
  }
  if (preset === 'yesterday') {
    const day = addDays(today, -1)
    return { from: day, to: day, prevFrom: addDays(day, -1), prevTo: addDays(day, -1) }
  }
  if (preset === '7d' || preset === 'last7') {
    const from = addDays(today, -6)
    return { from, to: today, prevFrom: addDays(from, -7), prevTo: addDays(from, -1) }
  }
  if (preset === '30d' || preset === 'last30') {
    const from = addDays(today, -29)
    return { from, to: today, prevFrom: addDays(from, -30), prevTo: addDays(from, -1) }
  }
  if (preset === 'this_week') return periodRange('this_week', now)
  if (preset === 'last_week') return periodRange('last_week', now)
  if (preset === 'last_month') return periodRange('last_month', now)
  if (preset === 'all') return periodRange('all', now)
  if (preset === 'this_month' || preset === 'month') return periodRange('this_month', now)
  return periodRange('this_month', now)
}

export function equalLengthPrev(from, to) {
  const days = eachDate(from, to).length
  const prevTo = addDays(from, -1)
  const prevFrom = addDays(prevTo, -(days - 1))
  return { prevFrom, prevTo }
}

export function periodRange(kind = 'this_month', now = new Date()) {
  const today = todayWib(now)
  if (kind === 'all') {
    return { from: '2026-08-01', to: today, prevFrom: null, prevTo: null }
  }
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
