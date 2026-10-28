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

const HEADER_ALIASES = {
  tanggal: ['tanggal livestream', 'tanggal live', 'tanggal sesi', 'tanggal', 'tgl', 'date', 'hari'],
  nama_host: ['nama host live', 'nama host', 'host live', 'host', 'nama', 'streamer'],
  platform: ['platform', 'channel', 'marketplace'],
  brand: ['brand', 'merek', 'toko'],
  jadwal_sesi: ['jadwal sesi', 'jadwal live', 'jadwal', 'sesi', 'shift', 'jam live'],
  durasi_jam: ['durasi jam', 'durasi (jam)', 'durasi live', 'durasi', 'jam'],
  gmv: ['omzet gmv', 'gmv', 'omzet', 'penjualan', 'sales'],
  pesanan: ['jumlah pesanan', 'produk terjual', 'pesanan', 'orders', 'order'],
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
  for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
    const index = headers.findIndex((header, idx) => {
      if (used.has(idx)) return false
      const name = normHeader(header)
      return aliases.some((alias) => name === alias || name.includes(alias))
    })
    if (index >= 0) {
      mapped[field] = index
      used.add(index)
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

  const dmy = text.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})/)
  if (dmy) {
    const day = Number(dmy[1])
    const month = Number(dmy[2])
    let year = Number(dmy[3])
    if (year < 100) year += 2000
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

function matchBrand(value) {
  const text = String(value || '').trim()
  if (!text) return 'Kilap Premium'
  const found = LIVESTREAM_BRANDS.find((brand) => brand.toLowerCase() === text.toLowerCase())
  if (found) return found
  const fuzzy = LIVESTREAM_BRANDS.find((brand) => (
    text.toLowerCase().includes(brand.toLowerCase())
    || brand.toLowerCase().includes(text.toLowerCase())
  ))
  return fuzzy || text
}

function matchJadwal(value, platform) {
  const normalized = normalizeJadwalSesi(value)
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
  return [
    row.tanggal,
    String(row.nama_host || '').trim().toLowerCase(),
    row.platform,
    normalizeJadwalSesi(row.jadwal_sesi),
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
  const platform = normalizePlatform(
    cell(values, map, 'platform') || original.platform || jadwalRaw
  ) || (/tiktok/i.test(jadwalRaw) ? 'Tiktok' : 'Shopee')
  const tanggal = parseDate(cell(values, map, 'tanggal') || original.tanggal)
    || parseDate(cell(values, map, 'timestamp') || original.timestamp)
  if (!tanggal) return null
  if (!LIVESTREAM_PLATFORMS.includes(platform)) return null

  const jadwal = matchJadwal(jadwalRaw, platform)
  if (!jadwal) return null

  return {
    tanggal,
    nama_host: namaHost,
    platform,
    brand: matchBrand(cell(values, map, 'brand') || original.brand || ''),
    jadwal_sesi: jadwal,
    durasi_jam: parseDurasiJam(cell(values, map, 'durasi_jam') || original.durasi_jam || 0),
    gmv: parseIdNumber(cell(values, map, 'gmv') || original.gmv || 0),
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

async function loadExistingHostRows(supabase) {
  const rows = []
  let from = 0
  while (true) {
    const { data, error } = await supabase
      .from('livestream')
      .select('id,tanggal,nama_host,platform,jadwal_sesi,bukti_screenshot,gmv,durasi_jam')
      .order('tanggal', { ascending: false })
      .range(from, from + PAGE_SIZE - 1)
    if (error) throw new Error(`Gagal membaca livestream: ${error.message}`)
    const batch = data || []
    rows.push(...batch.filter(isKilapHostSession))
    if (batch.length < PAGE_SIZE) break
    from += PAGE_SIZE
  }

  const byKey = new Map()
  for (const row of rows) {
    const key = sessionKey(row)
    if (!byKey.has(key)) byKey.set(key, row)
  }
  return byKey
}

export async function upsertHostSessions(records) {
  const payloads = (records || []).map((record) => (
    record?.tanggal && record?.nama_host && record?.platform && record?.jadwal_sesi
      ? {
          ...record,
          jadwal_sesi: matchJadwal(record.jadwal_sesi, record.platform) || record.jadwal_sesi,
          platform: normalizePlatform(record.platform) || record.platform,
          bukti_screenshot: normalizeBuktiScreenshot(record.bukti_screenshot),
        }
      : rowFromFormRecord(record)
  )).filter(Boolean)

  if (!payloads.length) {
    return { success: true, received: records?.length || 0, inserted: 0, updated: 0, skipped: 0 }
  }

  const supabase = createSupabaseAdmin()
  const existing = await loadExistingHostRows(supabase)
  let inserted = 0
  let updated = 0
  let skipped = 0

  for (const payload of payloads) {
    const key = sessionKey(payload)
    const current = existing.get(key)
    if (current?.id) {
      const { error } = await supabase.from('livestream').update(payload).eq('id', current.id)
      if (error) throw new Error(`Gagal memperbarui sesi host: ${error.message}`)
      updated += 1
      existing.set(key, { ...current, ...payload })
    } else {
      const { data, error } = await supabase.from('livestream').insert(payload).select('id').limit(1)
      if (error) throw new Error(`Gagal menambah sesi host: ${error.message}`)
      inserted += 1
      existing.set(key, { id: data?.[0]?.id, ...payload })
    }
  }

  skipped = Math.max(0, (records?.length || payloads.length) - payloads.length)
  return {
    success: true,
    received: records?.length || payloads.length,
    inserted,
    updated,
    skipped,
    sessions: payloads.length,
  }
}

export async function ingestGoogleFormBody(body = {}) {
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
    if (Object.keys(rest).length) rows.push(rest)
  }
  return upsertHostSessions(rows)
}

async function fetchSheetCsv(url) {
  const csvUrl = toGoogleCsvUrl(url)
  const res = await fetch(csvUrl, {
    headers: { 'User-Agent': 'KilapLivestreamSync/1.0' },
    redirect: 'follow',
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
  const rows = rowsFromCsv(csv)
  const result = await upsertHostSessions(rows)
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
