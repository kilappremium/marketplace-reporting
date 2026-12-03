import { mkdir, readFile, writeFile } from 'fs/promises'
import path from 'path'
import { createSupabaseAdmin } from './supabaseServer.js'
import {
  LIVESTREAM_BRANDS,
  LIVESTREAM_JADWAL,
  LIVESTREAM_PLATFORMS,
  isKilapHostSession,
  normalizeJadwalSesi,
} from './livestreamShared.js'

const SHEET_FILE = path.join(process.cwd(), 'data', 'livestream-google-sheet.json')
const PAGE_SIZE = 1000
const WRITE_CONCURRENCY = 16
const WRITE_CHUNK = 200
const HOST_NUMBER_FIELDS = [
  'gmv', 'pesanan', 'penonton', 'durasi_jam', 'ctr_tiktok',
  'durasi_ditonton', 'gpm_tayangan', 'err_tiktok', 'klik_produk_tiktok',
]
const HOST_TEXT_FIELDS = ['tanggal', 'nama_host', 'platform', 'brand', 'jadwal_sesi', 'bukti_screenshot']
const HOST_SELECT = [
  'id', 'created_at', ...HOST_TEXT_FIELDS, ...HOST_NUMBER_FIELDS,
].join(',')

const HEADER_ALIASES = {
  tanggal: ['tanggal livestream', 'tanggal live', 'tanggal sesi', 'tanggal', 'tgl', 'date', 'hari'],
  nama_host: ['nama host live', 'nama host', 'host live', 'officer', 'petugas', 'host', 'nama', 'streamer'],
  platform: ['platform', 'channel', 'marketplace'],
  brand: ['brand', 'merek', 'toko'],
  jadwal_sesi: ['jadwal sesi', 'jadwal live', 'jadwal', 'sesi', 'shift', 'jam live'],
  durasi_jam: ['durasi jam', 'durasi (jam)', 'durasi live', 'durasi'],
  gmv: ['total omzet', 'omzet gmv', 'gmv', 'omzet', 'penjualan', 'sales'],
  gmv_live: ['omzet gmv', 'omzet'],
  pesanan: ['jumlah barang terjual', 'barang terjual', 'jumlah pesanan', 'produk terjual', 'pesanan', 'orders', 'order'],
  penonton: ['total penonton', 'penonton', 'viewer', 'views', 'audience'],
  bukti_screenshot: [
    'bukti screenshot', 'bukti live', 'screenshot', 'bukti',
    'upload', 'file', 'lampiran', 'foto bukti',
  ],
  ctr_tiktok: ['ctr tiktok', 'ctr'],
  err_tiktok: ['err tiktok', 'err'],
  klik_produk_tiktok: ['klik produk tiktok', 'klik produk'],
  durasi_ditonton: ['durasi ditonton'],
  gpm_tayangan: ['gpm tayangan', 'gpm'],
  timestamp: ['timestamp', 'waktu unggah', 'submitted at'],
}

export function toGoogleCsvUrl(input) {
  const raw = String(input || '').trim()
  if (!raw) return ''
  if (/output=csv|export\?format=csv|tqx=out:csv/i.test(raw)) return raw

  const published = raw.match(/\/spreadsheets\/d\/e\/([a-zA-Z0-9_-]+)/)
  if (published) {
    const gid = raw.match(/[?&#]gid=(\d+)/)?.[1]
    const qs = gid ? `gid=${gid}&output=csv` : 'output=csv'
    return `https://docs.google.com/spreadsheets/d/e/${published[1]}/pub?${qs}`
  }

  const id = raw.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/)?.[1]
    || (/^[a-zA-Z0-9_-]{30,}$/.test(raw) ? raw : '')
  if (!id) return raw
  const gid = raw.match(/[?&#]gid=(\d+)/)?.[1] || '0'
  return `https://docs.google.com/spreadsheets/d/${id}/export?format=csv&gid=${gid}`
}

export function maskSheetUrl(url) {
  const csv = toGoogleCsvUrl(url)
  const id = csv.match(/\/spreadsheets\/d\/(?:e\/)?([a-zA-Z0-9_-]+)/)?.[1] || ''
  if (!id) return csv ? 'terhubung' : ''
  const tail = id.slice(-8)
  return `Google Sheet …${tail}`
}

export async function loadGoogleSheetUrl() {
  const fromEnv = String(
    process.env.LIVESTREAM_GOOGLE_SHEET_URL
    || process.env.LIVESTREAM_GOOGLE_SHEET_CSV
    || ''
  ).trim()
  if (fromEnv) return fromEnv
  try {
    const raw = await readFile(SHEET_FILE, 'utf8')
    const parsed = JSON.parse(raw)
    return String(parsed?.url || '').trim()
  } catch {
    return ''
  }
}

export async function saveGoogleSheetUrl(url) {
  const cleaned = String(url || '').trim()
  if (!cleaned) throw new Error('Tautan Google Sheet kosong.')
  await mkdir(path.dirname(SHEET_FILE), { recursive: true })
  await writeFile(SHEET_FILE, `${JSON.stringify({ url: cleaned, savedAt: new Date().toISOString() }, null, 2)}\n`)
  return cleaned
}

export async function googleFormStatus() {
  const url = await loadGoogleSheetUrl()
  return {
    configured: Boolean(url),
    source: process.env.LIVESTREAM_GOOGLE_SHEET_URL || process.env.LIVESTREAM_GOOGLE_SHEET_CSV
      ? 'env'
      : url ? 'file' : null,
    label: maskSheetUrl(url),
  }
}

function normHeader(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/\(.*?\)/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

function mapHeaders(headers) {
  const mapped = {}
  const used = new Set()
  const normalized = headers.map((header) => normHeader(header))
  for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
    let best = -1
    let bestScore = 0
    normalized.forEach((name, idx) => {
      if (used.has(idx) || !name) return
      for (const alias of aliases) {
        const exact = name === alias
        if (!exact && !name.includes(alias)) continue
        const score = (exact ? 1000 : 0) + alias.length
        if (score > bestScore) {
          bestScore = score
          best = idx
        }
      }
    })
    if (best >= 0) {
      mapped[field] = best
      used.add(best)
    }
  }
  return mapped
}

function parseCsv(text) {
  const rows = []
  let row = []
  let cell = ''
  let inQuotes = false
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i]
    if (inQuotes) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          cell += '"'
          i += 1
        } else {
          inQuotes = false
        }
      } else {
        cell += char
      }
    } else if (char === '"') {
      inQuotes = true
    } else if (char === ',') {
      row.push(cell)
      cell = ''
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i += 1
      row.push(cell)
      cell = ''
      if (row.some((value) => String(value).trim())) rows.push(row)
      row = []
    } else {
      cell += char
    }
  }
  if (cell || row.length) {
    row.push(cell)
    if (row.some((value) => String(value).trim())) rows.push(row)
  }
  return rows
}

function pad2(n) {
  return String(n).padStart(2, '0')
}

function parseDate(value) {
  const text = String(value || '').trim()
  if (!text) return ''
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return text.slice(0, 10)

  const parts = text.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})/)
  if (parts) {
    const first = Number(parts[1])
    const second = Number(parts[2])
    let year = Number(parts[3])
    if (year < 100) year += 2000
    // Spreadsheet dan Looker memakai bulan/hari. Kalau salah satu angka > 12, angka itu adalah tanggal.
    let month = first
    let day = second
    if (first > 12 && second <= 12) {
      day = first
      month = second
    }
    if (day >= 1 && day <= 31 && month >= 1 && month <= 12) {
      return `${year}-${pad2(month)}-${pad2(day)}`
    }
  }

  const serial = Number(text)
  if (Number.isFinite(serial) && serial > 20000 && serial < 80000) {
    const utc = new Date(Math.round((serial - 25569) * 86400 * 1000))
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(utc)
  }
  return ''
}

function parseIdNumber(value) {
  let text = String(value || '').replace(/rp/ig, '').replace(/\s/g, '').trim()
  if (!text) return 0
  if (text.includes(',') && text.includes('.')) {
    if (text.lastIndexOf(',') > text.lastIndexOf('.')) {
      text = text.replace(/\./g, '').replace(',', '.')
    } else {
      text = text.replace(/,/g, '')
    }
  } else if ((text.match(/\./g) || []).length > 1) {
    text = text.replace(/\./g, '')
  } else if ((text.match(/,/g) || []).length > 1) {
    text = text.replace(/,/g, '')
  } else if (text.includes(',') && /^\d+,\d{1,2}$/.test(text)) {
    text = text.replace(',', '.')
  } else if (text.includes(',')) {
    text = text.replace(/,/g, '')
  }
  const number = Number(text)
  return Number.isFinite(number) ? number : 0
}

function parseDurasiJam(value) {
  const text = String(value || '').trim().toLowerCase()
  if (!text) return 0
  const minutes = text.match(/^(\d+(?:[.,]\d+)?)\s*(menit|min|m)$/)
  if (minutes) return parseIdNumber(minutes[1]) / 60
  const clock = text.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/)
  if (clock) {
    return Number(clock[1]) + Number(clock[2]) / 60 + Number(clock[3] || 0) / 3600
  }
  return parseIdNumber(text.replace(/jam|hours|hour|h/g, ''))
}

export function normalizePlatform(value) {
  const text = String(value || '').toLowerCase()
  if (text.includes('tiktok') || text.includes('tik tok')) return 'Tiktok'
  if (text.includes('shopee')) return 'Shopee'
  return ''
}

function matchBrand(value, { host, jadwal } = {}) {
  const text = String(value || '').trim()
  const hint = `${text} ${host || ''} ${jadwal || ''}`
  if (/purfress|pufress/i.test(text) || (!text && /purfress|pufress/i.test(hint))) {
    return 'Purfress'
  }
  if (/pusat pengkilap/i.test(text) || (!text && /pusat pengkilap/i.test(hint))) {
    return 'Pusat Pengkilap'
  }
  if (/affiliate internal/i.test(text)) return 'KP Affiliate Internal'
  if (!text) return 'Kilap Premium'
  const found = LIVESTREAM_BRANDS.find((brand) => brand.toLowerCase() === text.toLowerCase())
  if (found) return found
  const fuzzyOrder = ['Pusat Pengkilap', 'Purfress', 'KP Affiliate Internal', 'Kilap Premium']
  const fuzzy = fuzzyOrder.find((brand) => (
    text.toLowerCase().includes(brand.toLowerCase())
    || brand.toLowerCase().includes(text.toLowerCase())
  ))
  return fuzzy || text
}

const HOST_ALIASES = {
  aldi: 'aldy',
  'host pufress': 'host purfress',
  'host purfress': 'host purfress',
  'host live purfress': 'host purfress',
  'host live pufress': 'host purfress',
  jeha: 'jea',
}

const HOST_CANONICAL_DISPLAY = {
  aldy: 'Aldy',
  'host purfress': 'Host Purfress',
  jea: 'Jea',
}

const CANONICAL_HOSTS = [
  'Aca', 'Aldy', 'Amanda', 'Annisa', 'Anya', 'Aulia', 'Aya', 'Bita', 'Bunga',
  'Chintya', 'Davina', 'Dea', 'Dinda', 'Elsa', 'Fidella', 'Host Purfress',
  'Huni', 'Ilma', 'Jea', 'Kia', 'Lavenia', 'Mery', 'Niken', 'Novita', 'Okta',
  'Pita', 'Qonita', 'Rani', 'Shela', 'Zahwa',
]

function foldHostKey(name) {
  return String(name || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

function hostEditDistance(left, right) {
  const a = foldHostKey(left)
  const b = foldHostKey(right)
  if (a === b) return 0
  if (!a) return b.length
  if (!b) return a.length
  if (Math.abs(a.length - b.length) > 1) return 99
  const rows = Array.from({ length: a.length + 1 }, (_, i) => {
    const row = new Array(b.length + 1)
    row[0] = i
    return row
  })
  for (let j = 1; j <= b.length; j += 1) rows[0][j] = j
  for (let i = 1; i <= a.length; i += 1) {
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      rows[i][j] = Math.min(
        rows[i - 1][j] + 1,
        rows[i][j - 1] + 1,
        rows[i - 1][j - 1] + cost,
      )
    }
  }
  return rows[a.length][b.length]
}

function titleHostName(name) {
  const trimmed = String(name || '').trim().replace(/\s+/g, ' ')
  if (!trimmed) return trimmed
  if (/[A-Z]/.test(trimmed)) return trimmed
  return trimmed.replace(/\b([a-z])/g, (letter) => letter.toUpperCase())
}

function normalizeHostKey(name) {
  const text = foldHostKey(name)
  return HOST_ALIASES[text] || text
}

function canonicalHostName(name, knownHosts = CANONICAL_HOSTS) {
  const trimmed = String(name || '').trim().replace(/\s+/g, ' ')
  if (!trimmed) return trimmed
  const alias = HOST_ALIASES[foldHostKey(trimmed)]
  const seeded = alias ? (HOST_CANONICAL_DISPLAY[alias] || titleHostName(alias)) : titleHostName(trimmed)
  const pool = [...new Set([...CANONICAL_HOSTS, ...(knownHosts || [])].filter(Boolean))]
  const folded = foldHostKey(seeded)
  const exact = pool.find((host) => foldHostKey(host) === folded)
  if (exact) return exact
  if (folded.replace(/ /g, '').length < 4) return seeded
  const close = pool.filter((host) => hostEditDistance(host, seeded) === 1)
  if (close.length === 1) return close[0]
  return seeded
}

function alignJadwalToPlatform(jadwal, platform) {
  const text = normalizeJadwalSesi(jadwal)
  if (!text) return text
  if (platform === 'Shopee') {
    if (/^TIKTOK BAWAH\b/i.test(text)) return text.replace(/^TIKTOK BAWAH/i, 'SHOPEE BAWAH')
    if (/^TIKTOK\b/i.test(text)) return text.replace(/^TIKTOK/i, 'SHOPEE')
  }
  if (platform === 'Tiktok') {
    if (/^SHOPEE BAWAH\b/i.test(text)) return text.replace(/^SHOPEE BAWAH/i, 'TIKTOK BAWAH')
    if (/^SHOPEE\b/i.test(text)) return text.replace(/^SHOPEE/i, 'TIKTOK')
  }
  return text
}

function matchJadwal(value, platform) {
  const normalized = alignJadwalToPlatform(value, platform)
  if (!normalized) return ''
  const exact = LIVESTREAM_JADWAL.find((item) => item.toLowerCase() === normalized.toLowerCase())
  if (exact) return exact
  const contains = LIVESTREAM_JADWAL.find((item) => (
    item.toLowerCase().includes(normalized.toLowerCase())
    || normalized.toLowerCase().includes(item.toLowerCase())
  ))
  if (contains) return contains

  const lower = normalized.toLowerCase()
  const shift = lower.match(/shift\s*([1-4])/)
  const bawah = /bawah/.test(lower)
  const purfress = /purfress/.test(lower)
  if (purfress && shift) {
    return shift[1] === '2' ? 'PURFRESS | Shift 2' : 'PURFRESS | Shift 1'
  }
  if (/part\s*time/.test(lower)) return 'Part time'
  if (shift) {
    const prefix = platform === 'Tiktok'
      ? (bawah ? 'TIKTOK BAWAH' : 'TIKTOK')
      : (bawah ? 'SHOPEE BAWAH' : 'SHOPEE')
    return LIVESTREAM_JADWAL.find((item) => (
      item.startsWith(`${prefix} | Shift ${shift[1]}`)
    )) || normalized
  }
  return normalized
}

export function channelFromJadwal(jadwal) {
  const text = normalizeJadwalSesi(jadwal)
  if (/^tiktok\b/i.test(text)) return 'Tiktok'
  if (/^shopee\b/i.test(text)) return 'Shopee'
  return ''
}

export function alignHostChannel(row) {
  const explicit = normalizePlatform(row?.platform)
  const platformGuess = explicit
    || (/tiktok/i.test(row?.jadwal_sesi) ? 'Tiktok' : row?.platform)
  const platform = explicit || platformGuess || row?.platform || ''
  const jadwal = matchJadwal(row?.jadwal_sesi, platform)
    || alignJadwalToPlatform(row?.jadwal_sesi, platform)
    || normalizeJadwalSesi(row?.jadwal_sesi)
  return {
    platform: explicit || channelFromJadwal(jadwal) || platform,
    jadwal_sesi: jadwal,
  }
}

export function normalizeBuktiScreenshot(value) {
  const text = String(value || '').trim()
  if (!text) return ''
  const fromUrl = [...text.matchAll(/(?:id=|\/d\/)([A-Za-z0-9_-]{20,})/g)].map((m) => m[1])
  if (fromUrl.length) return [...new Set(fromUrl)].join(',')
  if (/^[A-Za-z0-9_,\s-]+$/.test(text) && text.replace(/,/g, '').length >= 20) {
    return text.split(',').map((part) => part.trim()).filter(Boolean).join(',')
  }
  return text
}

function cell(row, map, field) {
  const index = map[field]
  if (index == null) return ''
  return row[index] == null ? '' : String(row[index]).trim()
}

function sessionKey(row) {
  const aligned = {
    ...row,
    ...alignHostChannel(row),
  }
  return [
    aligned.tanggal || row.tanggal,
    normalizeHostKey(aligned.nama_host || row.nama_host),
    aligned.platform,
    normalizeJadwalSesi(aligned.jadwal_sesi),
  ].join('|')
}

export function rowFromFormRecord(record) {
  if (!record || typeof record !== 'object') return null
  const map = mapHeaders(Object.keys(record))
  const values = Object.keys(record).map((key) => {
    const value = record[key]
    return Array.isArray(value) ? value.filter(Boolean).join(', ') : value
  })
  return rowFromMappedValues(values, map, record)
}

function rowFromMappedValues(values, map, original = {}) {
  const namaHost = cell(values, map, 'nama_host') || String(original.nama_host || original.host || '').trim()
  if (!namaHost) return null

  const jadwalRaw = cell(values, map, 'jadwal_sesi') || original.jadwal_sesi || original.sesi || ''
  const explicitPlatform = normalizePlatform(cell(values, map, 'platform') || original.platform)
  const platform = explicitPlatform
    || channelFromJadwal(jadwalRaw)
    || (/tiktok/i.test(jadwalRaw) ? 'Tiktok' : 'Shopee')
  const tanggal = parseDate(cell(values, map, 'tanggal') || original.tanggal)
    || parseDate(cell(values, map, 'timestamp') || original.timestamp)
  if (!tanggal) return null
  if (!LIVESTREAM_PLATFORMS.includes(platform)) return null

  const jadwal = matchJadwal(jadwalRaw, platform)
  if (!jadwal) return null
  const channel = explicitPlatform || channelFromJadwal(jadwal) || platform
  const gmvTotal = parseIdNumber(cell(values, map, 'gmv') || original.gmv || 0)
  const gmvLive = parseIdNumber(cell(values, map, 'gmv_live') || 0)
  const gmv = gmvLive > 0 ? gmvLive : gmvTotal

  return {
    tanggal,
    nama_host: canonicalHostName(namaHost),
    platform: channel,
    brand: matchBrand(cell(values, map, 'brand') || original.brand || '', {
      host: canonicalHostName(namaHost),
      jadwal,
    }),
    jadwal_sesi: jadwal,
    durasi_jam: parseDurasiJam(cell(values, map, 'durasi_jam') || original.durasi_jam || 0),
    gmv,
    pesanan: Math.round(parseIdNumber(cell(values, map, 'pesanan') || original.pesanan || 0)),
    penonton: Math.round(parseIdNumber(cell(values, map, 'penonton') || original.penonton || 0)),
    ctr_tiktok: parseIdNumber(cell(values, map, 'ctr_tiktok') || original.ctr_tiktok || 0),
    durasi_ditonton: parseIdNumber(cell(values, map, 'durasi_ditonton') || original.durasi_ditonton || 0),
    gpm_tayangan: parseIdNumber(cell(values, map, 'gpm_tayangan') || original.gpm_tayangan || 0),
    err_tiktok: parseIdNumber(cell(values, map, 'err_tiktok') || original.err_tiktok || 0),
    klik_produk_tiktok: Math.round(parseIdNumber(
      cell(values, map, 'klik_produk_tiktok') || original.klik_produk_tiktok || 0
    )),
    bukti_screenshot: normalizeBuktiScreenshot(
      cell(values, map, 'bukti_screenshot') || original.bukti_screenshot || original.bukti || ''
    ),
  }
}

function rowsFromCsv(text) {
  const table = parseCsv(text)
  if (table.length < 2) return []
  const map = mapHeaders(table[0])
  if (map.nama_host == null || (map.tanggal == null && map.timestamp == null) || map.jadwal_sesi == null) {
    throw new Error('Header Google Sheet tidak dikenali. Wajib ada kolom Nama Host, Tanggal, dan Jadwal Sesi.')
  }
  return table.slice(1).map((values) => rowFromMappedValues(values, map)).filter(Boolean)
}

function sameHostNumber(left, right) {
  return Math.abs((Number(left) || 0) - (Number(right) || 0)) < 0.001
}

function hostRowMatches(current, next) {
  const textSame = HOST_TEXT_FIELDS.every((field) => (
    String(current?.[field] || '').trim() === String(next?.[field] || '').trim()
  ))
  const numberSame = HOST_NUMBER_FIELDS.every((field) => sameHostNumber(current?.[field], next?.[field]))
  return textSame && numberSame
}

function hostWriteFields(row) {
  const fields = {}
  for (const field of HOST_TEXT_FIELDS) fields[field] = String(row?.[field] || '').trim()
  for (const field of HOST_NUMBER_FIELDS) fields[field] = Number(row?.[field]) || 0
  return fields
}

function applyStoredBlanks(next, current) {
  const merged = { ...next }
  for (const field of ['gmv', 'pesanan', 'penonton', 'durasi_jam']) {
    if (!(Number(merged[field]) > 0) && Number(current?.[field]) > 0) merged[field] = current[field]
  }
  if (!merged.bukti_screenshot && current?.bukti_screenshot) {
    merged.bukti_screenshot = current.bukti_screenshot
  }
  return merged
}

function collapseHostPayloads(payloads) {
  const byKey = new Map()
  for (const payload of payloads) {
    const key = sessionKey(payload)
    const current = byKey.get(key)
    byKey.set(key, current ? preferHostRow(payload, current) : payload)
  }
  return [...byKey.values()]
}

async function runPool(items, limit, worker) {
  if (!items.length) return
  let cursor = 0
  async function run() {
    while (cursor < items.length) {
      const index = cursor
      cursor += 1
      await worker(items[index])
    }
  }
  const workers = Math.min(limit, items.length)
  await Promise.all(Array.from({ length: workers }, () => run()))
}

async function loadExistingHostRows(supabase, { dateStart, dateEnd } = {}) {
  const rows = []
  let from = 0
  while (true) {
    let query = supabase
      .from('livestream')
      .select(HOST_SELECT)
      .order('tanggal', { ascending: false })
      .order('id', { ascending: true })
      .range(from, from + PAGE_SIZE - 1)
    if (dateStart) query = query.gte('tanggal', dateStart)
    if (dateEnd) query = query.lte('tanggal', dateEnd)
    const { data, error } = await query
    if (error) throw new Error(`Gagal membaca livestream: ${error.message}`)
    const batch = data || []
    rows.push(...batch.filter(isKilapHostSession))
    if (batch.length < PAGE_SIZE) break
    from += PAGE_SIZE
  }

  const byKey = new Map()
  for (const row of rows) {
    const aligned = alignHostChannel(row)
    const stored = { ...row, extraIds: [] }
    const key = sessionKey({ ...stored, ...aligned })
    const current = byKey.get(key)
    if (!current) {
      byKey.set(key, stored)
      continue
    }
    const winner = preferHostRow(stored, current)
    const loser = winner === stored ? current : stored
    winner.extraIds = [...new Set([
      ...(winner.extraIds || []),
      ...(current.extraIds || []),
      ...(stored.extraIds || []),
      loser.id,
    ].filter((id) => id && id !== winner.id))]
    byKey.set(key, winner)
  }
  return byKey
}

function preferHostRow(left, right) {
  const leftGmv = Number(left?.gmv) || 0
  const rightGmv = Number(right?.gmv) || 0
  if (leftGmv !== rightGmv) return leftGmv > rightGmv ? left : right
  const leftBukti = String(left?.bukti_screenshot || '').trim() ? 1 : 0
  const rightBukti = String(right?.bukti_screenshot || '').trim() ? 1 : 0
  if (leftBukti !== rightBukti) return leftBukti > rightBukti ? left : right
  return String(left?.created_at || '') >= String(right?.created_at || '') ? left : right
}

export async function upsertHostSessions(records, { pruneMissing = false, prunePlatform = '' } = {}) {
  const payloads = (records || []).map((record) => {
    const row = record?.tanggal && record?.nama_host && record?.platform && record?.jadwal_sesi
      ? {
          ...record,
          bukti_screenshot: normalizeBuktiScreenshot(record.bukti_screenshot),
        }
      : rowFromFormRecord(record)
    if (!row) return null
    const aligned = alignHostChannel(row)
    const host = canonicalHostName(row.nama_host)
    return {
      ...row,
      ...aligned,
      nama_host: host,
      brand: matchBrand(row.brand, { host, jadwal: aligned.jadwal_sesi }),
    }
  }).filter((row) => {
    if (!row) return false
    if (row.platform !== 'Shopee') return true
    return String(row.tanggal).startsWith('2026')
  })

  if (!payloads.length && !pruneMissing) {
    return {
      success: true,
      received: records?.length || 0,
      inserted: 0,
      updated: 0,
      unchanged: 0,
      removed: 0,
      skipped: Math.max(0, (records?.length || 0) - payloads.length),
      sessions: 0,
    }
  }

  const dates = payloads.map((row) => row.tanggal).sort()
  const supabase = createSupabaseAdmin()
  const existing = await loadExistingHostRows(supabase, pruneMissing
    ? { dateStart: '2026-01-01', dateEnd: '2026-12-31' }
    : { dateStart: dates[0], dateEnd: dates[dates.length - 1] })
  const knownHosts = [...new Set([
    ...CANONICAL_HOSTS,
    ...[...existing.values()].map((row) => row.nama_host),
  ].filter(Boolean))]
  const unique = collapseHostPayloads(payloads.map((row) => {
    const host = canonicalHostName(row.nama_host, knownHosts)
    return {
      ...row,
      nama_host: host,
      brand: matchBrand(row.brand, { host, jadwal: row.jadwal_sesi }),
    }
  }))
  const updates = []
  const inserts = []
  const extraIds = []
  let unchanged = 0

  for (const payload of unique) {
    const current = existing.get(sessionKey(payload))
    if (current?.id) {
      const next = hostWriteFields(applyStoredBlanks(payload, current))
      if (current.extraIds?.length) extraIds.push(...current.extraIds)
      if (hostRowMatches(current, next)) {
        unchanged += 1
        continue
      }
      updates.push({ id: current.id, fields: next })
    } else {
      inserts.push(hostWriteFields(payload))
    }
  }

  const keepKeys = new Set(unique.map((payload) => sessionKey(payload)))
  let removed = 0
  if (pruneMissing) {
    for (const [key, current] of existing) {
      if (keepKeys.has(key) || !current?.id) continue
      const platform = alignHostChannel(current).platform || current.platform
      if (prunePlatform && platform !== prunePlatform) continue
      if (prunePlatform === 'Shopee' && !String(current.tanggal).startsWith('2026')) continue
      extraIds.push(current.id)
      if (current.extraIds?.length) extraIds.push(...current.extraIds)
      removed += 1
    }
  }

  const deleteIds = [...new Set(extraIds.filter(Boolean))]
  for (let index = 0; index < deleteIds.length; index += WRITE_CHUNK) {
    const chunk = deleteIds.slice(index, index + WRITE_CHUNK)
    const { error } = await supabase.from('livestream').delete().in('id', chunk)
    if (error) throw new Error(`Gagal menghapus sesi host ganda: ${error.message}`)
  }

  await runPool(updates, WRITE_CONCURRENCY, async ({ id, fields }) => {
    const { error } = await supabase.from('livestream').update(fields).eq('id', id)
    if (error) throw new Error(`Gagal memperbarui sesi host: ${error.message}`)
  })

  for (let index = 0; index < inserts.length; index += WRITE_CHUNK) {
    const chunk = inserts.slice(index, index + WRITE_CHUNK)
    const { error } = await supabase.from('livestream').insert(chunk)
    if (error) throw new Error(`Gagal menambah sesi host: ${error.message}`)
  }

  return {
    success: true,
    received: records?.length || payloads.length,
    inserted: inserts.length,
    updated: updates.length,
    unchanged,
    removed,
    skipped: Math.max(0, (records?.length || 0) - payloads.length),
    sessions: unique.length,
  }
}

export async function ingestGoogleFormBody(body = {}) {
  const action = String(body.action || '').toLowerCase()
  if (action === 'resync' || action === 'replace') {
    if (Array.isArray(body.rows) && body.rows.length) {
      return upsertHostSessions(body.rows, { pruneMissing: true, prunePlatform: 'Shopee' })
    }
    return syncGoogleFormSessions()
  }
  const rows = []
  if (Array.isArray(body.rows)) rows.push(...body.rows)
  if (body.namedValues && typeof body.namedValues === 'object') rows.push(body.namedValues)
  if (!rows.length && body && typeof body === 'object') {
    const rest = { ...body }
    delete rest.secret
    delete rest.sheetUrl
    delete rest.saveUrl
    delete rest.namedValues
    delete rest.rows
    delete rest.action
    if (Object.keys(rest).length) rows.push(rest)
  }
  return upsertHostSessions(rows)
}

async function fetchSheetCsv(url) {
  const csvUrl = toGoogleCsvUrl(url)
  const joiner = csvUrl.includes('?') ? '&' : '?'
  const res = await fetch(`${csvUrl}${joiner}_=${Date.now()}`, {
    headers: { 'User-Agent': 'KilapLivestreamSync/1.0', 'Cache-Control': 'no-cache' },
    redirect: 'follow',
    signal: AbortSignal.timeout(60000),
  })
  const text = await res.text()
  if (!res.ok) {
    throw new Error(`Google Sheet gagal dibaca (${res.status}). Pastikan sheet di-share "Anyone with the link" atau Publish to web.`)
  }
  if (/^\s*</.test(text) || /<html/i.test(text)) {
    throw new Error('Google Sheet masih terkunci. Share ke "Anyone with the link" atau File → Share → Publish to web (CSV).')
  }
  return text
}

export async function syncGoogleFormSessions({ sheetUrl, saveUrl = false } = {}) {
  const url = String(sheetUrl || await loadGoogleSheetUrl() || '').trim()
  if (!url) {
    throw new Error('Tautan Google Sheet belum dihubungkan. Tempel URL spreadsheet jawaban form, lalu sync.')
  }
  if (saveUrl || sheetUrl) {
    await saveGoogleSheetUrl(url)
  }
  const csv = await fetchSheetCsv(url)
  const rows = rowsFromCsv(csv).filter((row) => String(row.tanggal).startsWith('2026'))
  const result = await upsertHostSessions(rows, { pruneMissing: true, prunePlatform: 'Shopee' })
  return {
    ...result,
    source: maskSheetUrl(url),
  }
}

export function formWebhookAuthorized(request, body = {}) {
  const expected = process.env.LIVESTREAM_FORM_SECRET || process.env.CRON_SECRET
  if (!expected) return false
  const header = request.headers.get('x-form-secret')
    || String(request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '')
  const fromBody = String(body.secret || '')
  return header === expected || fromBody === expected
}
