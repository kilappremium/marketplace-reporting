/**
 * Map Mengantar public-API orders onto Kilap penjualan rows
 * without changing the produksi penjualan schema.
 */

export const PENJUALAN_STATUS = {
  SELESAI: 'Selesai',
  DIPROSES: 'Diproses',
  DIKIRIM: 'Dikirim',
  DIBATALKAN: 'Dibatalkan',
}

const CANCELLED = new Set([
  'RTS',
  'RETURN',
  'UNDELIVERED',
  'CANCELLED',
  'CANCELED',
  'ERROR',
])

const IN_TRANSIT = new Set([
  'ON DELIVERY',
  'ON TRANSIT',
  'OUTGOING',
  'DELIVERING',
  'WITH DELIVERY COURIER',
])

const PROCESSING = new Set([
  'PENDING PICKUP',
  'ACTIVE',
  'MANIFEST',
  'PICKED UP',
  'PROCESSED',
])

export function mapMengantarStatus(status) {
  const key = String(status || '').trim().toUpperCase()
  if (key === 'DELIVERED' || key === 'SELESAI') return PENJUALAN_STATUS.SELESAI
  if (CANCELLED.has(key)) return PENJUALAN_STATUS.DIBATALKAN
  if (IN_TRANSIT.has(key)) return PENJUALAN_STATUS.DIKIRIM
  if (PROCESSING.has(key) || key === 'ACTIVE') return PENJUALAN_STATUS.DIPROSES
  if (!key) return PENJUALAN_STATUS.DIPROSES
  return PENJUALAN_STATUS.DIKIRIM
}

export function courierLabel(courier) {
  const raw = String(courier || '').trim()
  if (!raw) return 'Mengantar'
  const aliases = {
    JT: 'J&T',
    JNE: 'JNE',
    SICEPAT: 'SiCepat',
    SAP: 'SAP Express',
    IDEXPRESS: 'iDexpress',
    LION: 'Lion Parcel',
    ANTERAJA: 'Anteraja',
    POS: 'POS Indonesia',
    SPX: 'SPX Express',
    NINJA: 'Ninja Express',
  }
  return aliases[raw.toUpperCase()] || raw
}

function toDateOnly(value) {
  if (!value) return new Date().toISOString().slice(0, 10)
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return new Date().toISOString().slice(0, 10)
  return d.toISOString().slice(0, 10)
}

export function mapToPenjualan(order) {
  const resi = order.cnote_no || order.tracking_id || ''
  const desc = order.GOODS_DESC || 'Paket Mengantar'
  const produk = resi ? `${desc} · ${resi}` : desc

  return {
    tanggal: toDateOnly(order.createdAt),
    produk,
    marketplace: `Mengantar · ${courierLabel(order.courier)}`,
    jumlah: 1,
    total: Number(order.GOODS_AMOUNT || order.COD_AMOUNT || 0) || 0,
    status: mapMengantarStatus(order.status),
  }
}

export function normalizeOrder(order, extra = {}) {
  const trackingId = order.cnote_no || order.tracking_id || ''
  const orderId = order.ORDER_ID || order.order_id || ''

  return {
    id: order._id || order.id || `${orderId || trackingId || 'unknown'}`,
    order_id: orderId,
    tracking_id: trackingId,
    courier: order.courier || '',
    courier_label: courierLabel(order.courier),
    service_code: order.SERVICE_CODE || '',
    status: order.status || '',
    status_label: mapMengantarStatus(order.status),
    receiver_name: order.RECEIVER_NAME || '',
    receiver_phone: order.RECEIVER_PHONE || '',
    receiver_city: order.RECEIVER_CITY || '',
    receiver_region: order.RECEIVER_REGION || '',
    receiver_address: [order.RECEIVER_ADDR1, order.RECEIVER_ADDR2]
      .filter(Boolean)
      .join(', '),
    goods_desc: order.GOODS_DESC || '',
    goods_amount: Number(order.GOODS_AMOUNT || 0) || 0,
    cod_amount: Number(order.COD_AMOUNT || 0) || 0,
    shipping_fee: Number(order.price || 0) || 0,
    batch: order.batch || '',
    created_at_source: order.createdAt || null,
    last_status_change: order.lastStatusChange || null,
    history: Array.isArray(order.history) ? order.history : [],
    proof_history: Array.isArray(order.proofHistory) ? order.proofHistory : [],
    is_cod: Number(order.COD_AMOUNT || 0) > 0,
    is_breach: Boolean(order.isBreach),
    raw: order,
    ...extra,
  }
}
