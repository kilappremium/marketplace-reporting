import * as xlsx from 'xlsx'

export const AMS_EXPORT_COLUMNS = {
  product: [
    { key: 'tanggal', label: 'Tanggal' },
    { key: 'item_name', label: 'Produk' },
    { key: 'item_id', label: 'Item ID' },
    { key: 'sales', label: 'Penjualan' },
    { key: 'items_sold', label: 'Terjual' },
    { key: 'orders', label: 'Pesanan' },
    { key: 'clicks', label: 'Klik' },
    { key: 'est_commission', label: 'Est. Komisi' },
    { key: 'roi', label: 'ROI' },
    { key: 'total_buyers', label: 'Pembeli' },
    { key: 'new_buyers', label: 'Pembeli Baru' },
  ],
  affiliate: [
    { key: 'tanggal', label: 'Tanggal' },
    { key: 'affiliate_name', label: 'Affiliate' },
    { key: 'affiliate_username', label: 'Username' },
    { key: 'affiliate_id', label: 'ID' },
    { key: 'sales', label: 'Penjualan' },
    { key: 'items_sold', label: 'Terjual' },
    { key: 'orders', label: 'Pesanan' },
    { key: 'clicks', label: 'Klik' },
    { key: 'est_commission', label: 'Est. Komisi' },
    { key: 'roi', label: 'ROI' },
    { key: 'total_buyers', label: 'Pembeli' },
    { key: 'new_buyers', label: 'Pembeli Baru' },
  ],
  content: [
    { key: 'tanggal', label: 'Tanggal' },
    { key: 'content_title', label: 'Info Konten' },
    { key: 'channel', label: 'Channel' },
    { key: 'affiliate_name', label: 'Affiliate' },
    { key: 'affiliate_username', label: 'Username' },
    { key: 'products', label: 'Produk' },
    { key: 'views', label: 'Dilihat' },
    { key: 'likes', label: 'Reaksi/Suka' },
    { key: 'comments', label: 'Komentar' },
    { key: 'sales', label: 'Penjualan' },
    { key: 'orders', label: 'Pesanan' },
    { key: 'items_sold', label: 'Produk Terjual' },
    { key: 'posted_at', label: 'Diposting pada' },
    { key: 'watch_url', label: 'Link' },
  ],
  commission: [
    { key: 'order_sn', label: 'Pesanan' },
    { key: 'place_order_time', label: 'Waktu Pesan' },
    { key: 'affiliate_name', label: 'Affiliate' },
    { key: 'affiliate_username', label: 'Username' },
    { key: 'channel', label: 'Channel' },
    { key: 'order_status', label: 'Status' },
    { key: 'verified_status', label: 'Verifikasi' },
    { key: 'item_summary', label: 'Produk' },
    { key: 'order_brand_commission', label: 'Komisi Pesanan' },
  ],
}

function cellValue(value) {
  if (value == null || value === '') return ''
  if (Array.isArray(value)) return value.map((item) => item?.item_name || item?.name || item).filter(Boolean).join('; ')
  if (typeof value === 'object') return JSON.stringify(value)
  return value
}

export function normalizeExportRows(type, list) {
  return (list || []).map((row) => {
    if (type !== 'commission') return row
    const items = Array.isArray(row.items) ? row.items : []
    const names = items.map((item) => item.item_name).filter(Boolean)
    return {
      ...row,
      item_summary: names.join('; ') || '-',
    }
  })
}

function markdownCell(value) {
  return String(value ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ')
}

function markdownTable(sheetName, columns, rows) {
  const headers = columns.map((col) => col.label)
  const head = `| ${headers.map(markdownCell).join(' | ')} |`
  const rule = `| ${headers.map(() => '---').join(' | ')} |`
  const body = rows.map((row) => `| ${columns.map((col) => markdownCell(cellValue(row[col.key]))).join(' | ')} |`)
  return `## ${sheetName}\n\n${[head, rule, ...body].join('\n')}\n`
}

export function workbookBuffer({ sheetName = 'Report', columns, rows, format = 'xlsx' }) {
  if (format === 'md') {
    return Buffer.from(markdownTable(sheetName, columns, rows), 'utf8')
  }
  const headers = columns.map((col) => col.label)
  const data = [
    headers,
    ...rows.map((row) => columns.map((col) => cellValue(row[col.key]))),
  ]
  const sheet = xlsx.utils.aoa_to_sheet(data)
  if (format === 'csv') {
    return Buffer.from(xlsx.utils.sheet_to_csv(sheet), 'utf8')
  }
  const wb = xlsx.utils.book_new()
  xlsx.utils.book_append_sheet(wb, sheet, String(sheetName).slice(0, 31) || 'Report')
  return xlsx.write(wb, { type: 'buffer', bookType: 'xlsx' })
}

export function fileDownload(buffer, filename, format = 'xlsx') {
  const contentType = format === 'csv'
    ? 'text/csv; charset=utf-8'
    : format === 'md'
      ? 'text/markdown; charset=utf-8'
      : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  return new Response(new Uint8Array(buffer), {
    headers: {
      'Content-Type': contentType,
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
    },
  })
}

export function exportFilename(prefix, format = 'xlsx') {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date())
  const ext = format === 'csv' ? 'csv' : format === 'md' ? 'md' : 'xlsx'
  return `${prefix}-${day}.${ext}`
}
