export function formatRp(value) {
  if (value == null || value === '') return '—'
  const n = Number(value)
  if (!Number.isFinite(n)) return '—'
  return `Rp ${Math.round(n).toLocaleString('id-ID')}`
}

export function formatPct(value, digits = 1) {
  if (value === 'baru') return 'baru'
  if (value == null || value === '') return '—'
  const n = Number(value)
  if (!Number.isFinite(n)) return '—'
  return `${(n * (Math.abs(n) <= 2 ? 100 : 1)).toFixed(digits)}%`
}

export function formatGrowth(value) {
  if (value === 'baru') return 'baru'
  if (value == null) return '—'
  const n = Number(value)
  if (!Number.isFinite(n)) return '—'
  const pct = n * 100
  const sign = pct > 0 ? '+' : ''
  return `${sign}${pct.toFixed(1)}%`
}

export function formatRoi(value) {
  if (value == null || value === '') return '—'
  const n = Number(value)
  if (!Number.isFinite(n)) return '—'
  return `${n.toFixed(1)}x`
}

export function formatCount(value) {
  if (value == null || value === '') return '—'
  const n = Number(value)
  if (!Number.isFinite(n)) return '—'
  return n.toLocaleString('id-ID')
}

export function formatDateId(value) {
  if (!value) return '—'
  const text = String(value).slice(0, 10)
  const [y, m, d] = text.split('-')
  if (!d) return text
  return `${d}/${m}/${y}`
}
