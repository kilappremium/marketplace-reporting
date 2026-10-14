import fs from 'fs'
import path from 'path'

const LOCK_PATH = path.join(process.cwd(), 'data', 'ads-sc-produk-lock.json')

export function loadAdsProdukLock() {
  try {
    return JSON.parse(fs.readFileSync(LOCK_PATH, 'utf8'))
  } catch {
    return { months: {}, latestMonth: null }
  }
}

function ratio(a, b) {
  return b ? a / b : 0
}

function ratiosFromMonth(month) {
  const p = month?.produk
  const s = month?.shop
  if (!p || !s) return null

  return {
    impresi: ratio(p.impresi, s.impresi),
    klik: ratio(p.klik, s.klik),
    biaya_iklan: ratio(p.biaya_iklan, s.biaya_iklan),
    omzet: ratio(p.omzet, s.omzet),
    pesanan: ratio(p.pesanan, s.pesanan),
    produk_terjual: ratio(p.produk_terjual, s.produk_terjual),
    atc_per_klik: p.klik ? p.atc / p.klik : 0,
  }
}

function blendRatios(months) {
  const keys = [
    'impresi',
    'klik',
    'biaya_iklan',
    'omzet',
    'pesanan',
    'produk_terjual',
    'atc_per_klik',
  ]
  const collected = months.map(ratiosFromMonth).filter(Boolean)
  if (!collected.length) return null

  const out = {}
  for (const key of keys) {
    const values = collected.map((item) => Number(item[key])).filter(Number.isFinite)
    out[key] = values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0
  }
  return out
}

export function adsProdukRatiosForDate(isoDate, lock = loadAdsProdukLock()) {
  const monthKey = String(isoDate || '').slice(0, 7)
  const exact = lock.months?.[monthKey]
  if (exact) return ratiosFromMonth(exact)

  const months = Object.values(lock.months || {})
  if (!months.length) return null
  return blendRatios(months)
}
