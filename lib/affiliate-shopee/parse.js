const MONEY_UNITS = [
  { re: /\s*(jt|juta)\b/i, mul: 1_000_000 },
  { re: /\s*(rb|ribu)\b/i, mul: 1_000 },
]

export function normalizeUsername(value) {
  return String(value || '')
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

export function parseMoney(value) {
  if (value == null || value === '') return null
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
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

export function parseCount(value) {
  const num = parseMoney(value)
  if (num == null) return null
  return Math.round(num)
}

export function parseDateId(value) {
  if (!value) return null
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10)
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
  gmv: ['gmv', 'omzet', 'sales'],
  pesanan: ['pesanan', 'order', 'orders'],
  produk_terjual: ['produk terjual', 'item sold', 'item terjual', 'qty'],
  klik: ['klik', 'click', 'clicks'],
  komisi: ['komisi', 'commission'],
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

export function parseDashboardPaste(text) {
  const rows = parseTsv(text)
  const { header, records } = mapRowsByHeader(rows)
  if (header.length) {
    return records.map((row, index) => ({
      index,
      tanggal: parseDateId(row.tanggal),
      gmv: parseMoney(row.gmv) || 0,
      pesanan: parseCount(row.pesanan) || 0,
      produk_terjual: parseCount(row.produk_terjual) || 0,
      klik: parseCount(row.klik) || 0,
      komisi: parseMoney(row.komisi) || 0,
      pembeli_baru: parseCount(row.pembeli_baru),
      total_pembeli: parseCount(row.total_pembeli),
      affiliate_aktif: parseCount(row.affiliate_aktif),
      catatan: row.catatan || '',
      error: parseDateId(row.tanggal) ? '' : 'Tanggal tidak valid',
    }))
  }
  return rows.map((cells, index) => {
    const tanggal = parseDateId(cells[0])
    return {
      index,
      tanggal,
      gmv: parseMoney(cells[1]) || 0,
      pesanan: parseCount(cells[2]) || 0,
      produk_terjual: parseCount(cells[3]) || 0,
      klik: parseCount(cells[4]) || 0,
      komisi: parseMoney(cells[5]) || 0,
      pembeli_baru: parseCount(cells[6]),
      total_pembeli: parseCount(cells[7]),
      affiliate_aktif: parseCount(cells[8]),
      catatan: cells[9] || '',
      error: tanggal ? '' : 'Tanggal tidak valid',
    }
  })
}

export function parseProductPaste(text, fallbackDate) {
  const rows = parseTsv(text)
  const { header, records } = mapRowsByHeader(rows)
  const source = header.length ? records : rows.map((cells) => ({
    tanggal: cells[0],
    sku: cells[1],
    nama_produk: cells[2] || cells[1],
    gmv: cells[3],
    pesanan: cells[4],
    produk_terjual: cells[5],
    klik: cells[6],
    komisi: cells[7],
  }))
  return source.map((row, index) => {
    const tanggal = parseDateId(row.tanggal) || fallbackDate || null
    const sku = String(row.sku || '').trim()
    const nama = String(row.nama_produk || row.sku || '').trim()
    return {
      index,
      tanggal,
      sku,
      nama_produk: nama,
      gmv: parseMoney(row.gmv) || 0,
      pesanan: parseCount(row.pesanan) || 0,
      produk_terjual: parseCount(row.produk_terjual) || 0,
      klik: parseCount(row.klik) || 0,
      komisi: parseMoney(row.komisi) || 0,
      error: !tanggal ? 'Tanggal tidak valid' : (!nama ? 'Nama produk kosong' : ''),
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
    pesanan: cells[7],
    komisi: cells[8],
  }))
  return source.map((row, index) => {
    const tanggal = parseDateId(row.tanggal) || fallbackDate || null
    const link = normalizeVideoLink(row.link)
    return {
      index,
      tanggal,
      link,
      username: normalizeUsername(row.username),
      platform: String(row.platform || 'shopee_video').trim() || 'shopee_video',
      nama_produk: String(row.nama_produk || '').trim(),
      view: parseCount(row.view),
      gmv: parseMoney(row.gmv) || 0,
      pesanan: parseCount(row.pesanan) || 0,
      komisi: parseMoney(row.komisi) || 0,
      error: !tanggal ? 'Tanggal tidak valid' : (!link ? 'Link kosong' : ''),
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
    const usernames = String(row.username || '')
      .split(/[,;\n]/)
      .map(normalizeUsername)
      .filter(Boolean)
    return usernames.map((username) => ({
      index,
      tanggal: parseDateId(row.tanggal) || fallbackDate || todayWib(),
      username,
      kategori: row.kategori || '',
      kontak: String(row.kontak || '').trim(),
      alamat: String(row.alamat || '').trim(),
      error: username ? '' : 'Username kosong',
    }))
  })
}
