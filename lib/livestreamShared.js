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
