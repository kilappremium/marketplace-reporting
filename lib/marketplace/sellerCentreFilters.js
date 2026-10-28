export const SELLER_CENTRE_ORDER_FILTERS = [
  {
    id: 'siap_dibayar',
    source: 'shopee_api_dibayar',
    label: 'Pesanan Dibayar',
  },
  {
    id: 'siap_dikirim',
    source: 'shopee_api',
    label: 'Pesanan Siap Dikirim',
  },
]

export const DEFAULT_SELLER_CENTRE_FILTER = 'siap_dibayar'
export const VISITOR_SELLER_CENTRE_FILTER = 'siap_dikirim'

export function sellerCentreFilterOf(filterId) {
  return (
    SELLER_CENTRE_ORDER_FILTERS.find((item) => item.id === filterId)
    || SELLER_CENTRE_ORDER_FILTERS[0]
  )
}

export function sourceForSellerCentreFilter(filterId) {
  return sellerCentreFilterOf(filterId).source
}

export function passSellerCentreRow(row, filterId) {
  const channel = row?.channel || 'Shopee'
  if (channel !== 'Shopee') return true
  const source = row?.source || 'shopee_api'
  return source === sourceForSellerCentreFilter(filterId)
}

export function visitorSourceRows(allData, { brand, channel } = {}) {
  return (allData || []).filter((row) => {
    if (!passSellerCentreRow(row, VISITOR_SELLER_CENTRE_FILTER)) return false
    if (brand && row.brand !== brand) return false
    if (channel && row.channel !== channel) return false
    return true
  })
}

export function pengunjungTokoOf(tanggal, rows, lockDays = {}) {
  const locked = lockDays?.[tanggal]
  if (locked && locked.pengunjung_toko != null) {
    const value = Number(locked.pengunjung_toko)
    if (Number.isFinite(value) && value > 0) return value
  }
  const row = (rows || []).find((item) => item.tanggal === tanggal)
  return Number(row?.pengunjung_toko) || 0
}

export function withLockedPengunjung(rows, lockDays = {}) {
  return (rows || []).map((row) => {
    const pengunjung = pengunjungTokoOf(row.tanggal, [row], lockDays)
    return pengunjung ? { ...row, pengunjung_toko: pengunjung } : row
  })
}
