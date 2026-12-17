/** Header ekspor AMS → field tabel affiliate_paid (shop harian). */
export const AMS_FIELD_MAP = [
  { key: 'tanggal', labels: ['tanggal', 'date', 'tgl', 'hari', 'day'] },
  { key: 'gmv', labels: ['penjualan', 'sales', 'gmv', 'omzet', 'penjualan(rp)', 'sales(rp)'] },
  { key: 'items_sold', labels: ['produk terjual', 'items sold', 'item sold', 'gross item sold', 'items'] },
  { key: 'conv_rate', labels: ['pesanan', 'orders', 'order'] },
  { key: 'impresi', labels: ['klik', 'clicks', 'click'] },
  { key: 'komisi_shopee', labels: ['estimasi komisi', 'est commission', 'est_commission', 'komisi', 'commission'] },
  { key: 'reach', labels: ['total pembeli', 'total buyers', 'buyers', 'pembeli'] },
  { key: 'sample_shopee', labels: ['pembeli baru', 'new buyers', 'new buyer'] },
]

export const AMS_FORM_COLUMNS = [
  { key: 'tanggal', label: 'Tanggal', kind: 'date' },
  { key: 'gmv', label: 'Penjualan', kind: 'rp' },
  { key: 'items_sold', label: 'Produk Terjual', kind: 'count' },
  { key: 'conv_rate', label: 'Pesanan', kind: 'count' },
  { key: 'impresi', label: 'Klik', kind: 'count' },
  { key: 'komisi_shopee', label: 'Estimasi Komisi', kind: 'rp' },
  { key: 'reach', label: 'Total Pembeli', kind: 'count' },
  { key: 'sample_shopee', label: 'Pembeli Baru', kind: 'count' },
]

function normHeader(value) {
  return String(value || '').toLowerCase().replace(/\(.*?\)/g, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim()
}

export function mapAmsHeader(header) {
  const key = normHeader(header)
  const hit = AMS_FIELD_MAP.find((field) => field.labels.includes(key) || field.key === key)
  return hit?.key || null
}

export function mapAmsRow(record) {
  const out = {}
  for (const [raw, value] of Object.entries(record || {})) {
    const key = mapAmsHeader(raw) || (AMS_FIELD_MAP.some((field) => field.key === raw) ? raw : null)
    if (key) out[key] = value
  }
  return out
}
