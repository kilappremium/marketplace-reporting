export const WRAP_KEYS = [
  'notes', 'teks', 'link', 'url', 'sample_text', 'keterangan', 'aktivitas',
  'pic', 'pricelist', 'sku', 'shipping_info', 'payment_info', 'penerima',
]

export function uniqueValues(rows, key) {
  const seen = new Set()
  for (const row of rows || []) {
    const value = String(row?.[key] ?? '').trim()
    if (value) seen.add(value)
  }
  return [...seen].sort((a, b) => a.localeCompare(b, 'id', { numeric: true, sensitivity: 'base' }))
}

export function compareRows(a, b, col, dir = 'desc') {
  const av = a?.[col.key]
  const bv = b?.[col.key]
  const mul = dir === 'asc' ? 1 : -1
  if (col.format === 'rp' || col.format === 'num' || typeof av === 'number' || typeof bv === 'number') {
    return ((Number(av) || 0) - (Number(bv) || 0)) * mul
  }
  return String(av ?? '').localeCompare(String(bv ?? ''), 'id', { numeric: true, sensitivity: 'base' }) * mul
}

export function nextSort(prev, col) {
  if (prev?.key !== col.key) return { key: col.key, dir: 'desc', format: col.format }
  if (prev.dir === 'desc') return { key: col.key, dir: 'asc', format: col.format }
  return null
}

export function applySheetView(rows, { q = '', columns = [], filters = {}, sort } = {}) {
  const needle = String(q || '').trim().toLowerCase()
  const filtered = (rows || []).filter((row) => {
    for (const [key, value] of Object.entries(filters)) {
      if (value && String(row[key] ?? '') !== value) return false
    }
    if (!needle) return true
    return columns.some((col) => String(row[col.key] ?? '').toLowerCase().includes(needle))
  })
  if (!sort?.key) return filtered
  return [...filtered].sort((a, b) => compareRows(a, b, sort, sort.dir))
}
