const MONEY_UNITS = [
  { re: /\s*(jt|juta)\b/i, mul: 1_000_000 },
  { re: /\s*(rb|ribu)\b/i, mul: 1_000 },
  { re: /\s*k\b/i, mul: 1_000 },
]

export function normalizeUsername(value) {
  return String(value || '')
    .replace(/\r/g, '')
    .trim()
    .replace(/^@+/, '')
    .toLowerCase()
}

export function normalizeVideoLink(value) {
  const raw = String(value || '').trim()
  if (!raw) return ''
  try {
    const url = new URL(raw)
    url.search = ''
    url.hash = ''
    return url.toString().replace(/\/$/, '')
  } catch {
    return raw.split('?')[0].split('#')[0].replace(/\/$/, '')
  }
}

export function isAmbiguousMoney(value) {
  if (value == null || value === '' || typeof value === 'number') return false
  const stripped = String(value).replace(/rp\.?/gi, '').replace(/\s/g, '')
  return /^\d+\.\d{4,}$/.test(stripped)
}

export function parseMoney(value) {
  if (value == null || value === '') return null
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (isAmbiguousMoney(value)) return null
  let text = String(value).trim()
  if (!text || /^[-–—]$/.test(text)) return null
  text = text.replace(/rp\.?/gi, '').replace(/%/g, '').trim()
  let mul = 1
  for (const unit of MONEY_UNITS) {
    if (unit.re.test(text)) {
      mul = unit.mul
      text = text.replace(unit.re, '').trim()
      break
    }
  }
  text = text.replace(/\s/g, '')
  if (!text) return null
  if (text.includes(',') && text.includes('.')) {
    text = text.replace(/\./g, '').replace(',', '.')
  } else if (text.includes(',')) {
    const parts = text.split(',')
    text = parts[1]?.length <= 2 ? `${parts[0].replace(/\./g, '')}.${parts[1]}` : text.replace(/,/g, '')
  } else if (/^\d{1,3}(\.\d{3})+$/.test(text)) {
    text = text.replace(/\./g, '')
  }
  const num = Number(text)
  if (!Number.isFinite(num)) return null
  return num * mul
}

export function parseMoneyField(value) {
  if (value == null || value === '') return { value: null, error: '' }
  const raw = String(value).trim()
  if (!raw || /^[-–—]$/.test(raw)) return { value: null, error: '' }
  if (isAmbiguousMoney(raw)) return { value: null, error: `Angka tidak valid: ${raw}` }
  const num = parseMoney(raw)
  if (num == null) return { value: null, error: `Angka tidak valid: ${raw}` }
  return { value: num, error: '' }
}

export function normalizeContact(value) {
  let text = String(value || '').trim()
  if (!text) return ''
  if (text.startsWith('=')) text = text.slice(1)
  return text.replace(/[+\-.\s]/g, '')
}

export function splitUsernames(value) {
  return String(value || '')
    .split(/[\n,;]+/)
    .map(normalizeUsername)
    .filter(Boolean)
}

export const SOCIAL_PLATFORMS = [
  { id: 'facebook', label: 'Facebook' },
  { id: 'instagram', label: 'Instagram' },
  { id: 'shopee_video', label: 'Shopee Video' },
  { id: 'shopee_live', label: 'Shopee Live' },
  { id: 'tiktok', label: 'TikTok' },
  { id: 'youtube', label: 'YouTube' },
  { id: 'twitter', label: 'Twitter' },
]

const PLATFORM_RULES = [
  [/shopee\s*live|\blive\b/i, 'shopee_live'],
  [/shopee\s*video|\bvideo\b/i, 'shopee_video'],
  [/instagram|\breels\b|\big\b/i, 'instagram'],
  [/facebook|\bfb\b/i, 'facebook'],
  [/tiktok|\btt\b/i, 'tiktok'],
  [/twitter|\bx\b/i, 'twitter'],
  [/youtube|\byt\b/i, 'youtube'],
]

export function normalizePlatform(value) {
  const text = String(value || '').trim()
  if (!text) return ''
  const already = text.toLowerCase().replace(/\s+/g, '_')
  if (SOCIAL_PLATFORMS.some((row) => row.id === already)) {
    return already
  }
  for (const [re, code] of PLATFORM_RULES) {
    if (re.test(text)) return code
  }
  return already
}

export function parseSow(value) {
  const sow = String(value || '').trim()
  if (!sow) return { sow: '', sow_qty: null, sow_format: '' }
  const qtyMatch = sow.match(/(\d+)\s*x?/i)
  return {
    sow,
    sow_qty: qtyMatch ? Number(qtyMatch[1]) : null,
    sow_format: normalizePlatform(sow) || '',
  }
}

function moneyCell(raw, fallback = 0) {
  if (raw == null || raw === '') return { value: fallback, error: '' }
  const parsed = parseMoneyField(raw)
  if (parsed.error) return { value: fallback, error: parsed.error }
  return { value: parsed.value ?? fallback, error: '' }
}

export function parseCount(value) {
  const num = parseMoney(value)
  if (num == null) return null
  return Math.round(num)
}

export function parseDateId(value) {
  if (!value) return null
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const y = value.getFullYear()
    const m = String(value.getMonth() + 1).padStart(2, '0')
    const d = String(value.getDate()).padStart(2, '0')
    return `${y}-${m}-${d}`
  }
  const text = String(value).trim()
  if (!text) return null
  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`
  const dmy = text.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/)
  if (dmy) {
    let year = Number(dmy[3])
    if (year < 100) year += 2000
    const day = Number(dmy[1])
    const month = Number(dmy[2])
    if (month > 12 && day <= 12) {
      return `${year}-${String(day).padStart(2, '0')}-${String(month).padStart(2, '0')}`
    }
    return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
  }
  const mdy = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
  if (mdy && Number(mdy[1]) <= 12) {
    return `${mdy[3]}-${String(mdy[1]).padStart(2, '0')}-${String(mdy[2]).padStart(2, '0')}`
  }
  return null
}

export function todayWib(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(now)
}

export function yesterdayWib(now = new Date()) {
  const parts = todayWib(now).split('-').map(Number)
  const utc = Date.UTC(parts[0], parts[1] - 1, parts[2])
  return new Date(utc - 86400000).toISOString().slice(0, 10)
}

export function parseTsv(text) {
  const raw = String(text || '').replace(/^\uFEFF/, '')
  if (!raw.trim()) return []
  return raw
    .split(/\r?\n/)
    .map((line) => line.split('\t').map((cell) => cell.trim()))
    .filter((cells) => cells.some((cell) => cell))
}

const HEADER_ALIASES = {
  tanggal: ['tanggal', 'date', 'tgl', 'hari'],
  gmv: ['gmv', 'omzet', 'sales', 'penjualan'],
  pesanan: ['pesanan', 'order', 'orders'],
  produk_terjual: ['produk terjual', 'item sold', 'item terjual', 'qty', 'terjual', 'items'],
  terjual: ['terjual', 'item sold', 'sold'],
  klik: ['klik', 'click', 'clicks'],
  komisi: ['komisi', 'commission', 'estimasi komisi', 'est_commission', 'est commission'],
  pembeli_baru: ['pembeli baru', 'new buyer'],
  total_pembeli: ['total pembeli', 'buyer'],
  affiliate_aktif: ['affiliate aktif', 'affiliate'],
  catatan: ['catatan', 'notes', 'note'],
  sku: ['sku', 'item id', 'item_id'],
  nama_produk: ['produk', 'nama produk', 'product', 'nama'],
  link: ['link', 'url', 'link video', 'video'],
  username: ['username', 'akun', 'creator', 'affiliate'],
  platform: ['platform', 'channel'],
  view: ['view', 'views', 'penayangan'],
  kategori: ['kategori', 'category'],
}

function headerKey(cell) {
  const key = String(cell || '').toLowerCase().replace(/\s+/g, ' ').trim()
  for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
    if (aliases.includes(key)) return field
  }
  return ''
}

export function mapRowsByHeader(rows) {
  if (!rows.length) return { header: [], records: [] }
  const mapped = rows[0].map(headerKey)
  const hasHeader = mapped.some(Boolean)
  if (!hasHeader) return { header: [], records: rows }
  const records = rows.slice(1).map((cells) => {
    const row = {}
    mapped.forEach((key, index) => {
      if (key) row[key] = cells[index] ?? ''
    })
    return row
  })
  return { header: mapped, records }
}

export function parseView(value) {
  return parseCount(value)
}

export function splitProducts(value) {
  return String(value || '')
    .split(/[\n,;]+/)
    .map((part) => part.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
}

export function parseDashboardPaste(text, fallbackDate) {
  const rows = parseTsv(text)
  const { header, records } = mapRowsByHeader(rows)
  const source = header.length
    ? records
    : rows.map((cells) => ({
      tanggal: cells[0],
      platform: cells[1],
      username: cells[2],
      link: cells[3],
      nama_produk: cells[4],
      view: cells[5],
      gmv: cells[6],
      terjual: cells[7],
    }))
  return source.map((row, index) => {
    const tanggal = parseDateId(row.tanggal) || fallbackDate || null
    const link = normalizeVideoLink(row.link)
    const gmv = moneyCell(row.gmv)
    const platform = normalizePlatform(row.platform)
    return {
      index,
      tanggal,
      platform,
      username: normalizeUsername(row.username),
      link,
      nama_produk: String(row.nama_produk || '').trim(),
      products: splitProducts(row.nama_produk || row.produk_text),
      view: parseView(row.view),
      gmv: gmv.value,
      terjual: parseCount(row.terjual ?? row.produk_terjual) || 0,
      error: !tanggal
        ? 'Tanggal tidak valid'
        : (!platform ? 'Platform wajib' : (!link ? 'Link kosong' : gmv.error)),
    }
  })
}

export function parseProductPaste(text, fallbackDate) {
  const rows = parseTsv(text)
  const { header, records } = mapRowsByHeader(rows)
  const source = header.length ? records : rows.map((cells) => ({
    tanggal: cells[0],
    nama_produk: cells[1],
    gmv: cells[2],
    terjual: cells[3],
    pesanan: cells[4],
    komisi: cells[5],
    klik: cells[6],
  }))
  return source.map((row, index) => {
    const tanggal = parseDateId(row.tanggal) || fallbackDate || null
    const sku = String(row.sku || '').trim()
    const nama = String(row.nama_produk || row.sku || '').trim()
    const gmv = moneyCell(row.gmv)
    const komisi = moneyCell(row.komisi)
    const terjual = parseCount(row.terjual ?? row.produk_terjual) || 0
    return {
      index,
      tanggal,
      sku,
      nama_produk: nama,
      gmv: gmv.value,
      pesanan: parseCount(row.pesanan) || 0,
      produk_terjual: terjual,
      terjual,
      klik: parseCount(row.klik) || 0,
      komisi: komisi.value,
      error: !tanggal ? 'Tanggal tidak valid' : (!nama ? 'Nama produk kosong' : (gmv.error || komisi.error)),
    }
  })
}

export function parseVideoPaste(text, fallbackDate) {
  const rows = parseTsv(text)
  const { header, records } = mapRowsByHeader(rows)
  const source = header.length ? records : rows.map((cells) => ({
    tanggal: cells[0],
    link: cells[1],
    username: cells[2],
    platform: cells[3],
    nama_produk: cells[4],
    view: cells[5],
    gmv: cells[6],
    terjual: cells[7],
    pesanan: cells[8],
    komisi: cells[9],
  }))
  return source.map((row, index) => {
    const tanggal = parseDateId(row.tanggal) || fallbackDate || null
    const link = normalizeVideoLink(row.link)
    const gmv = moneyCell(row.gmv)
    const komisi = moneyCell(row.komisi)
    return {
      index,
      tanggal,
      link,
      username: normalizeUsername(row.username),
      platform: normalizePlatform(row.platform || 'shopee_video') || 'shopee_video',
      nama_produk: String(row.nama_produk || '').trim(),
      view: parseView(row.view),
      gmv: gmv.value,
      terjual: parseCount(row.terjual ?? row.produk_terjual) || 0,
      pesanan: parseCount(row.pesanan) || 0,
      komisi: komisi.value,
      error: !tanggal ? 'Tanggal tidak valid' : (!link ? 'Link kosong' : (gmv.error || komisi.error)),
    }
  })
}

export function parseUsernameList(text, fallbackDate) {
  const rows = parseTsv(text)
  const { header, records } = mapRowsByHeader(rows)
  const source = header.length ? records : rows.map((cells) => ({
    username: cells[0],
    kategori: cells[1],
    tanggal: cells[2],
    kontak: cells[3],
    alamat: cells[4],
  }))
  return source.flatMap((row, index) => {
    const usernames = splitUsernames(row.username)
    return usernames.map((username) => ({
      index,
      tanggal: parseDateId(row.tanggal) || fallbackDate || todayWib(),
      username,
      kategori: row.kategori || '',
      kontak: normalizeContact(row.kontak),
      alamat: String(row.alamat || '').trim(),
      error: username ? '' : 'Username kosong',
    }))
  })
}

export function parseAmsPaste(text, fallbackDate) {
  const rows = parseTsv(text)
  const { header, records } = mapRowsByHeader(rows)
  const source = header.length ? records : rows.map((cells) => ({
    tanggal: cells[0],
    gmv: cells[1],
    produk_terjual: cells[2],
    pesanan: cells[3],
    klik: cells[4],
    komisi: cells[5],
    total_pembeli: cells[6],
    pembeli_baru: cells[7],
  }))
  return source.map((row, index) => {
    const tanggal = parseDateId(row.tanggal) || fallbackDate || null
    const gmv = moneyCell(row.gmv || row.penjualan)
    const komisi = moneyCell(row.komisi)
    return {
      index,
      tanggal,
      gmv: gmv.value,
      items_sold: parseCount(row.produk_terjual ?? row.items_sold) || 0,
      conv_rate: parseCount(row.pesanan) || 0,
      impresi: parseCount(row.klik) || 0,
      komisi_shopee: komisi.value,
      reach: parseCount(row.total_pembeli) || 0,
      sample_shopee: parseCount(row.pembeli_baru) || 0,
      error: !tanggal ? 'Tanggal tidak valid' : (gmv.error || komisi.error),
    }
  })
}
