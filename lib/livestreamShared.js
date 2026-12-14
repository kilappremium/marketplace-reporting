export const LIVESTREAM_PLATFORMS = ['Shopee', 'Tiktok']

export const LIVESTREAM_BRANDS = [
  'Kilap Premium',
  'Purfress',
  'Pusat Pengkilap',
  'KP Affiliate Internal',
]

export const LIVESTREAM_JADWAL = [
  'SHOPEE | Shift 1 (06.00 - 12.00)',
  'SHOPEE | Shift 2 (12.00 - 18.00)',
  'SHOPEE | Shift 3 (18.00 - 00.00)',
  'SHOPEE | Shift 4 (00.00 - 06.00)',
  'SHOPEE BAWAH | Shift 1 (11.00 - 15.00)',
  'SHOPEE BAWAH | Shift 2 (18.00 - 22.00)',
  'TIKTOK | Shift 1 (06.00 - 12.00)',
  'TIKTOK | Shift 2 (12.00 - 18.00)',
  'TIKTOK | Shift 3 (18.00 - 00.00)',
  'TIKTOK | Shift 4 (00.00 - 06.00)',
  'TIKTOK BAWAH | Shift 1 (11.00 - 15.00)',
  'TIKTOK BAWAH | Shift 2 (18.00 - 22.00)',
  'PURFRESS | Shift 1',
  'PURFRESS | Shift 2',
  'Part time',
]

export function shiftHoursOf(jadwal) {
  const key = normalizeJadwalSesi(jadwal)
  const match = key.match(/\((\d{2})\.(\d{2})\s*-\s*(\d{2})\.(\d{2})\)/)
  if (!match) return null
  const from = Number(match[1]) + Number(match[2]) / 60
  let to = Number(match[3]) + Number(match[4]) / 60
  if (to === 0 && from > 0) to = 24
  return {
    key,
    from,
    to,
    bawah: /bawah/i.test(key),
  }
}

export function wibHourOfUnix(unix) {
  const sec = Number(unix) || 0
  if (sec <= 0) return 0
  return new Date((sec + 7 * 3600) * 1000).getUTCHours()
}

export function shopeeShiftAt(unix, bawah = false) {
  const hour = wibHourOfUnix(unix)
  const prefix = bawah ? 'SHOPEE BAWAH' : 'SHOPEE |'
  for (const key of LIVESTREAM_JADWAL) {
    if (!key.startsWith(prefix)) continue
    const window = shiftHoursOf(key)
    if (window && hour >= window.from && hour < window.to) return window
  }
  return null
}

export function shiftSlotOf(jadwal) {
  const text = normalizeJadwalSesi(jadwal)
  const shift = text.match(/shift\s*([1-4])/i)?.[1] || ''
  if (!shift) return ''
  const bawah = /bawah/i.test(text)
  const plat = /^shopee/i.test(text)
    ? 'shopee'
    : /^tiktok/i.test(text)
      ? 'tiktok'
      : ''
  if (!plat) return ''
  return `${plat}|${bawah ? 'bawah' : 'official'}|${shift}`
}

function isBawahBrand(brand) {
  return /affiliate|pengkilap|zona/i.test(String(brand || ''))
}

export function isOfficerName(name) {
  const text = String(name || '').trim()
  if (!text) return false
  const lower = text.toLowerCase().replace(/^@/, '')
  if (/kilappremium|zonakilap|official shop|shopee live|tiktok shop live/i.test(lower)) return false
  if (!text.includes(' ') && /[._]/.test(text)) return false
  if (/^shopee-/.test(lower)) return false
  if (text.length > 32) return false
  return true
}

function isoAddDays(iso, days) {
  const date = new Date(`${iso}T12:00:00+07:00`)
  date.setTime(date.getTime() + Number(days || 0) * 86_400_000)
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(date)
}

function isoDaysBetween(start, end) {
  const from = new Date(`${start}T12:00:00+07:00`).getTime()
  const to = new Date(`${end}T12:00:00+07:00`).getTime()
  return Math.round((to - from) / 86_400_000)
}

function reportHostEntries(rows, { wantDate, wantBawah } = {}) {
  const entries = []
  for (const row of rows || []) {
    if (!isKilapHostSession(row)) continue
    const rowDate = String(row.tanggal || '').slice(0, 10)
    if (!rowDate || (wantDate && rowDate > wantDate)) continue
    const slot = shiftSlotOf(row.jadwal_sesi)
    if (!slot) continue
    if (row.brand && wantBawah !== isBawahBrand(row.brand)) continue
    const host = String(row.nama_host || '').trim()
    if (!isOfficerName(host)) continue
    entries.push({
      host,
      date: rowDate,
      slot,
      at: Date.parse(row.created_at || '') || 0,
    })
  }
  return entries
}

function rollingHostForSlot(entries, wantSlot, wantDate) {
  const byHost = new Map()
  for (const entry of entries) {
    const list = byHost.get(entry.host) || []
    list.push(entry)
    byHost.set(entry.host, list)
  }
  let best = ''
  let bestAt = -1
  for (const [host, list] of byHost) {
    list.sort((a, b) => a.date.localeCompare(b.date) || a.at - b.at)
    const slots = new Set(list.map((item) => item.slot))
    if (slots.size < 2) continue
    const onSlot = list.filter((item) => item.slot === wantSlot)
    if (onSlot.length < 2) continue
    const lastAny = list[list.length - 1]
    const lastSlot = onSlot[onSlot.length - 1]
    if (lastAny.date === wantDate) continue
    const sinceAny = isoDaysBetween(lastAny.date, wantDate)
    if (sinceAny < 1 || sinceAny > 3) continue
    if (lastAny.slot === wantSlot) continue
    const sample = onSlot.slice(-4)
    const gaps = []
    for (let i = 1; i < sample.length; i += 1) {
      gaps.push(isoDaysBetween(sample[i - 1].date, sample[i].date))
    }
    const typical = gaps.length
      ? Math.round(gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length)
      : 8
    if (isoAddDays(lastSlot.date, typical) !== wantDate) continue
    if (lastAny.at >= bestAt) {
      best = host
      bestAt = lastAny.at
    }
  }
  return best
}

export function dailyReportHost(rows, { platform, shiftKey, date } = {}) {
  const wantSlot = shiftSlotOf(shiftKey)
    || shiftSlotOf(
      `${/shopee/i.test(platform) ? 'SHOPEE' : 'TIKTOK'} | ${normalizeJadwalSesi(shiftKey)}`
    )
  const wantDate = String(date || '').slice(0, 10)
  if (!wantSlot || !wantDate) return ''
  const wantBawah = wantSlot.includes('|bawah|')
  const entries = reportHostEntries(rows, { wantDate, wantBawah })
  let best = ''
  let bestDate = ''
  let bestAt = -1
  for (const entry of entries) {
    if (entry.slot !== wantSlot) continue
    const sameDay = entry.date === wantDate
    const bestSame = bestDate === wantDate
    const better = sameDay && !bestSame
      || (sameDay === bestSame && (entry.date > bestDate || (entry.date === bestDate && entry.at >= bestAt)))
    if (better) {
      best = entry.host
      bestDate = entry.date
      bestAt = entry.at
    }
  }
  if (bestDate === wantDate) return best
  const rolling = rollingHostForSlot(entries, wantSlot, wantDate)
  if (rolling) return rolling
  return best
}

export function normalizeJadwalSesi(value) {
  let text = String(value || '').trim().replace(/\s+/g, ' ')
  text = text.replace(/\(\s+/g, '(').replace(/\s+\)/g, ')')
  text = text.replace(/(\d)\s*-\s*(\d)/g, '$1 - $2')
  return text
}

export function uniqueSorted(values) {
  return [...new Set((values || []).filter(Boolean))].sort((a, b) =>
    String(a).localeCompare(String(b), 'id')
  )
}

export function isTiktokShopApiLiveSession(row) {
  return String(row?.bukti_screenshot || '').startsWith('tiktok-shop-live:')
}

export function isKilapHostSession(row) {
  const bukti = String(row?.bukti_screenshot || '')
  if (bukti.includes('live.shopee.co.id')) return false
  if (bukti.startsWith('tiktok-shop-live:')) return false
  return true
}

export function isShopeeApiLiveSession(row) {
  const bukti = String(row?.bukti_screenshot || '')
  if (!bukti.includes('live.shopee.co.id')) return false
  return Number(row?.durasi_jam) > 0
}

export function buktiScreenshotHref(value) {
  const text = String(value || '').trim()
  if (!text) return ''
  const first = text.split(',')[0].trim()
  if (/^https?:\/\//i.test(first)) return first
  if (/^[A-Za-z0-9_-]{20,}$/.test(first)) {
    return `https://drive.google.com/file/d/${first}/view`
  }
  return text
}
