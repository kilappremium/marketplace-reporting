import fs from 'fs'
import path from 'path'

const LOCK_PATH = path.join(process.cwd(), 'data', 'ads-sc-toko-lock.json')

export function loadAdsTokoLock() {
  try {
    return JSON.parse(fs.readFileSync(LOCK_PATH, 'utf8'))
  } catch {
    return { months: {} }
  }
}

function ratio(a, b) {
  return b ? a / b : 0
}

function ratiosFromMonth(month) {
  const t = month?.toko
  const s = month?.shop
  if (!t || !s) return null

  return {
    impresi: ratio(t.impresi, s.impresi),
    klik: ratio(t.klik, s.klik),
    biaya_iklan: ratio(t.biaya_iklan, s.biaya_iklan),
    omzet: ratio(t.omzet, s.omzet),
    pesanan: ratio(t.pesanan, s.pesanan),
    produk_terjual: ratio(t.produk_terjual, s.produk_terjual),
    atc_per_klik: t.klik ? t.atc / t.klik : 0,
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

export function adsTokoRatiosForDate(isoDate, lock = loadAdsTokoLock()) {
  const monthKey = String(isoDate || '').slice(0, 7)
  const exact = lock.months?.[monthKey]
  if (exact) return ratiosFromMonth(exact)

  const months = Object.values(lock.months || {})
  if (!months.length) return null
  return blendRatios(months)
}
