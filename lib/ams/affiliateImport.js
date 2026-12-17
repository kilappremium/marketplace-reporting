import * as xlsx from 'xlsx'
import { parseMoney, parseTsv } from '../affiliate-shopee/parse.js'

const HEADER_ALIASES = {
  affiliate_name: ['informasi affiliate', 'nama affiliate', 'affiliate name', 'nama', 'affiliate'],
  affiliate_username: ['username', 'affiliate username', 'user name', 'akun'],
  affiliate_id: ['id', 'affiliate id', 'id affiliate'],
  sales: ['penjualan', 'sales', 'gmv', 'omzet', 'penjualan rp'],
  items_sold: ['produk terjual', 'items sold', 'item sold', 'terjual'],
  orders: ['pesanan', 'orders', 'order'],
  clicks: ['klik', 'clicks', 'click'],
  est_commission: ['estimasi komisi', 'est commission', 'est_commission', 'komisi', 'commission'],
  roi: ['roi'],
  total_buyers: ['total pembeli', 'pembeli', 'buyers', 'total buyers'],
  new_buyers: ['pembeli baru', 'new buyers', 'new buyer'],
}

function cell(value) {
  if (value == null) return ''
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10)
  }
  return String(value).replace(/\u00a0/g, ' ').trim()
}

function normHeader(value) {
  return cell(value).toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z0-9]+/g, ' ').trim()
}

function headerField(value) {
  const key = normHeader(value)
  if (!key) return ''
  for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
    if (field === key || aliases.includes(key)) return field
  }
  return ''
}

function num(value) {
  if (value == null || value === '' || value === '--' || value === '-') return 0
  if (typeof value === 'number' && Number.isFinite(value)) return value
  return parseMoney(value) || 0
}

export function affiliateRowKey(row) {
  const id = cell(row?.affiliate_id)
  if (id) return `id:${id}`
  const user = cell(row?.affiliate_username).replace(/^@+/, '').toLowerCase()
  if (user) return `user:${user}`
  const name = cell(row?.affiliate_name).toLowerCase()
  if (name) return `name:${name}`
  return ''
}

function splitAffiliateInfo(value) {
  const parts = cell(value).split(/\n+/).map((part) => part.trim()).filter(Boolean)
  if (!parts.length) return { name: '', username: '' }
  const userPart = parts.find((part) => part.startsWith('@')) || parts[1] || ''
  return {
    name: parts[0].replace(/^@+/, ''),
    username: userPart.replace(/^@+/, ''),
  }
}

function toAffiliateRow(raw) {
  const info = splitAffiliateInfo(raw.affiliate_name)
  const username = cell(raw.affiliate_username).replace(/^@+/, '') || info.username
  const name = info.name || cell(raw.affiliate_name) || username
  const id = cell(raw.affiliate_id)
  if (!username && !id && !name) return null
  const sales = num(raw.sales)
  const commission = num(raw.est_commission)
  const roiRaw = raw.roi
  const roi = roiRaw === '' || roiRaw == null || roiRaw === '--'
    ? (commission > 0 ? sales / commission : '--')
    : num(roiRaw)
  return {
    affiliate_name: name,
    affiliate_username: username,
    affiliate_id: id,
    sales,
    items_sold: num(raw.items_sold),
    orders: num(raw.orders),
    clicks: num(raw.clicks),
    est_commission: commission,
    roi,
    total_buyers: num(raw.total_buyers),
    new_buyers: num(raw.new_buyers),
    source: 'import',
  }
}

function recordsFromMatrix(matrix) {
  const headerIdx = matrix.findIndex((line) => {
    const mapped = (line || []).map(headerField)
    return mapped.includes('affiliate_username')
      || mapped.includes('affiliate_name')
      || mapped.includes('affiliate_id')
  })
  if (headerIdx < 0) {
    throw new Error('Header tidak dikenali. Pakai tabel Performa affiliate AMS (username / penjualan).')
  }
  const fields = (matrix[headerIdx] || []).map(headerField)
  const rows = []
  for (let r = headerIdx + 1; r < matrix.length; r += 1) {
    const line = matrix[r] || []
    const raw = {}
    fields.forEach((field, col) => {
      if (field) raw[field] = line[col]
    })
    const row = toAffiliateRow(raw)
    if (row && affiliateRowKey(row)) rows.push(row)
  }
  if (!rows.length) throw new Error('Tidak ada baris kreator yang bisa dibaca.')
  return rows
}

export function parseAffiliateImportPaste(text) {
  const matrix = parseTsv(text)
  return recordsFromMatrix(matrix)
}

export function parseAffiliateImportWorkbook(buffer) {
  const wb = xlsx.read(buffer, { type: 'buffer', cellDates: true })
  const sheet = wb.Sheets[wb.SheetNames[0]]
  const matrix = xlsx.utils.sheet_to_json(sheet, { header: 1, defval: '', raw: true })
  return recordsFromMatrix(matrix)
}

export function mergeAffiliateLists(existing, incoming) {
  const map = new Map()
  for (const row of existing || []) {
    const key = affiliateRowKey(row)
    if (key) map.set(key, row)
  }
  let updated = 0
  let inserted = 0
  for (const row of incoming || []) {
    const key = affiliateRowKey(row)
    if (!key) continue
    const prev = map.get(key)
    if (prev) {
      map.set(key, { ...prev, ...row, source: 'import', affiliate_id: row.affiliate_id || prev.affiliate_id })
      updated += 1
    } else {
      map.set(key, { ...row, source: 'import' })
      inserted += 1
    }
  }
  const list = [...map.values()].sort((a, b) => (Number(b.sales) || 0) - (Number(a.sales) || 0))
  return { list, updated, inserted, total: list.length }
}

export function keepImportedExtras(existing, incoming) {
  const incomingKeys = new Set((incoming || []).map(affiliateRowKey).filter(Boolean))
  return (existing || []).filter((row) => (
    row?.source === 'import' && !incomingKeys.has(affiliateRowKey(row))
  ))
}
