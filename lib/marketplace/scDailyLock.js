import fs from 'fs'
import path from 'path'

const LOCK_PATH = path.join(process.cwd(), 'data', 'sc-daily-lock.json')

export function getScDailyLockPath() {
  return LOCK_PATH
}

export function loadScDailyLock() {
  try {
    const json = JSON.parse(fs.readFileSync(LOCK_PATH, 'utf8'))
    const days = json.days && typeof json.days === 'object' ? json.days : {}
    return {
      updatedAt: json.updatedAt || null,
      days,
      dates: new Set(Object.keys(days)),
    }
  } catch {
    return { updatedAt: null, days: {}, dates: new Set() }
  }
}

export function isScDailyLocked(tanggal, lock = loadScDailyLock()) {
  return Boolean(tanggal && lock.dates.has(tanggal))
}

export function writeScDailyLock(days) {
  const payload = {
    updatedAt: new Date().toISOString(),
    source: 'seller_centre_shop_stats',
    sheet: 'Pesanan Siap Dikirim',
    days,
  }
  fs.mkdirSync(path.dirname(LOCK_PATH), { recursive: true })
  fs.writeFileSync(LOCK_PATH, `${JSON.stringify(payload, null, 2)}\n`)
  return payload
}
