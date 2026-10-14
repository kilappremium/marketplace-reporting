const JAKARTA_OFFSET = '+07:00'

export function jakartaYmd(value) {
  if (!value) return ''
  const text = String(value)
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text
  const date = new Date(text)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' })
}

export function daysBetweenJakarta(from, to) {
  const start = jakartaYmd(from)
  const end = jakartaYmd(to)
  if (!start || !end) return 0
  const ms = Date.parse(`${end}T00:00:00${JAKARTA_OFFSET}`) - Date.parse(`${start}T00:00:00${JAKARTA_OFFSET}`)
  if (Number.isNaN(ms)) return 0
  return Math.max(0, Math.round(ms / 86400000))
}

export function hasGaransiResi(value) {
  const v = String(value || '').trim()
  return Boolean(v) && v !== '-'
}

function inferredResiUpdatedAt(row) {
  if (!hasGaransiResi(row?.resi_garansi)) return null
  if (row.resi_updated_at) return row.resi_updated_at
  if (row.updated_at && row.created_at && row.updated_at !== row.created_at) {
    return row.updated_at
  }
  return row.created_at || null
}

export function resiStatusLabel(hPlus) {
  return `Resi update H+${hPlus}`
}

export function buildResiStatus(row, at = null) {
  if (!hasGaransiResi(row?.resi_garansi) && !at) {
    return {
      waiting: true,
      hPlus: null,
      label: 'Menunggu resi',
      resi_updated_at: null,
    }
  }
  const stamped = at || inferredResiUpdatedAt(row) || new Date().toISOString()
  const hPlus = daysBetweenJakarta(row?.created_at, stamped)
  return {
    waiting: false,
    hPlus,
    label: resiStatusLabel(hPlus),
    resi_updated_at: row?.resi_updated_at || null,
  }
}
