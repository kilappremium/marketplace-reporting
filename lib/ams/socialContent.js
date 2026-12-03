import { createClient } from '@supabase/supabase-js'
import { randomUUID } from 'crypto'
import { readFileSync } from 'fs'
import * as xlsx from 'xlsx'
import { susiExcelPath } from '../susi/excelPath.js'

const SUSI_EXCEL_PATH = susiExcelPath()

export const SOCIAL_CHANNELS = ['Instagram', 'Facebook']
const BUCKET = 'ams-social-content'
const ROWS_PATH = 'rows.json'

let memory = null
let memoryTotals = null

function admin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !serviceKey) {
    throw new Error('NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is not set.')
  }
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

function wibTodayIso() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date())
}

function addDays(iso, days) {
  const date = new Date(`${iso}T00:00:00+07:00`)
  date.setDate(date.getDate() + days)
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(date)
}

function lastDayOfMonth(iso) {
  const [year, month] = iso.slice(0, 7).split('-').map(Number)
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10)
}

export function resolveSocialRange(params = {}) {
  const today = wibTodayIso()
  if (params.dateStart && params.dateEnd) {
    const start = params.dateStart <= params.dateEnd ? params.dateStart : params.dateEnd
    const end = params.dateStart <= params.dateEnd ? params.dateEnd : params.dateStart
    return { start, end }
  }
  if (params.period === 'month' && params.dateStart) {
    const start = `${params.dateStart.slice(0, 7)}-01`
    return { start, end: lastDayOfMonth(start) }
  }
  if (params.period === 'today') return { start: today, end: today }
  if (params.period === 'yesterday') {
    const day = addDays(today, -1)
    return { start: day, end: day }
  }
  if (params.period === '14d') return { start: addDays(today, -13), end: today }
  if (params.period === 'custom' && params.dateStart) {
    return { start: params.dateStart, end: params.dateEnd || params.dateStart }
  }
  return { start: addDays(today, -6), end: today }
}

function excelCalendarIso(value) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const y = value.getFullYear()
    const m = String(value.getMonth() + 1).padStart(2, '0')
    const d = String(value.getDate()).padStart(2, '0')
    return `${y}-${m}-${d}`
  }
  if (typeof value === 'number' && Number.isFinite(value) && value > 20000 && value < 80000) {
    return new Date(Date.UTC(1899, 11, 30) + Math.round(value) * 86400000).toISOString().slice(0, 10)
  }
  return ''
}

function cell(value) {
  const iso = excelCalendarIso(value)
  if (iso) return iso
  if (value == null) return ''
  return String(value).replace(/\u00a0/g, ' ').trim()
}

export function parseAmsAmount(value) {
  let raw = cell(value).replace(/rp/gi, '').replace(/\s/g, '')
  if (!raw || raw === '-' || raw === '--') return 0
  const mult = /rb$/i.test(raw) ? 1000 : /jt$/i.test(raw) ? 1_000_000 : 1
  raw = raw.replace(/rb$|jt$/i, '')
  if (/^\d+,\d+$/.test(raw)) raw = raw.replace(',', '.')
  else raw = raw.replace(/\./g, '').replace(',', '.')
  const n = Number(raw)
  return Number.isFinite(n) ? n * mult : 0
}

function parsePostedAt(value) {
  const cal = excelCalendarIso(value)
  if (cal) {
    const date = new Date(`${cal}T00:00:00+07:00`)
    return { iso: cal, unix: Number.isNaN(date.getTime()) ? 0 : Math.floor(date.getTime() / 1000) }
  }
  const raw = cell(value)
  if (!raw) return { iso: '', unix: 0 }
  const isoMatch = raw.match(/^(\d{4}-\d{2}-\d{2})/)
  if (isoMatch) {
    const time = raw.match(/(\d{2}):(\d{2})/)
    const iso = isoMatch[1]
    const date = new Date(`${iso}T${time ? `${time[1]}:${time[2]}:00` : '00:00:00'}+07:00`)
    return { iso, unix: Number.isNaN(date.getTime()) ? 0 : Math.floor(date.getTime() / 1000) }
  }
  const dmy = raw.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})(?:\s+(\d{1,2}):(\d{2}))?/)
  if (dmy) {
    let year = Number(dmy[3])
    if (year < 100) year += 2000
    const iso = `${year}-${String(dmy[2]).padStart(2, '0')}-${String(dmy[1]).padStart(2, '0')}`
    const hh = String(dmy[4] || '00').padStart(2, '0')
    const mm = String(dmy[5] || '00').padStart(2, '0')
    const date = new Date(`${iso}T${hh}:${mm}:00+07:00`)
    return { iso, unix: Number.isNaN(date.getTime()) ? 0 : Math.floor(date.getTime() / 1000) }
  }
  return { iso: '', unix: 0 }
}

function normalizeHeader(value) {
  return cell(value).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

function pick(row, aliases) {
  for (const alias of aliases) {
    if (row[alias] != null && cell(row[alias]) !== '') return row[alias]
  }
  return ''
}

function detectChannel(value, fallback) {
  const raw = cell(value).toLowerCase()
  if (raw.includes('instagram') || raw.includes('ig') || raw.includes('reels')) return 'Instagram'
  if (raw.includes('facebook') || raw.includes('fb')) return 'Facebook'
  return SOCIAL_CHANNELS.includes(fallback) ? fallback : ''
}

function rowKey(row) {
  return [
    row.channel,
    String(row.affiliate_username || row.affiliate_name || '').trim().toLowerCase(),
    String(row.watch_url || row.content_title || '').trim().toLowerCase(),
    row.posted_at || '',
  ].join('|')
}

export function parseSocialContentWorkbook(buffer, fallbackChannel = '') {
  const wb = xlsx.read(buffer, { type: 'buffer', cellDates: true })
  const sheet = wb.Sheets[wb.SheetNames[0]]
  const matrix = xlsx.utils.sheet_to_json(sheet, { header: 1, defval: '', raw: true })
  const headerIdx = matrix.findIndex((line) => {
    const joined = line.map(normalizeHeader).join(' ')
    return /konten|affiliate|dilihat|views|penjualan|sales/.test(joined)
  })
  if (headerIdx < 0) throw new Error('Header Excel tidak dikenali. Gunakan template AMS atau copy tabel Performa Konten.')
  const headers = (matrix[headerIdx] || []).map(normalizeHeader)
  const rows = []
  for (let r = headerIdx + 1; r < matrix.length; r += 1) {
    const line = matrix[r] || []
    const raw = {}
    headers.forEach((header, col) => {
      if (header) raw[header] = line[col]
    })
    const title = cell(pick(raw, ['info konten', 'judul', 'konten', 'content title', 'caption', 'nama konten']))
    const affiliateName = cell(pick(raw, ['informasi affiliate', 'nama affiliate', 'affiliate', 'affiliate name']))
    const username = cell(pick(raw, ['username', 'affiliate username'])).replace(/^@/, '')
    if (!title && !affiliateName && !username) continue
    const posted = parsePostedAt(pick(raw, ['diposting pada', 'diposting', 'post time', 'tanggal', 'posted at']))
    const channel = detectChannel(pick(raw, ['channel', 'platform', 'media']), fallbackChannel)
    if (!channel) continue
    const nameParts = affiliateName.split(/\n+/).map((part) => part.trim()).filter(Boolean)
    const row = {
      id: randomUUID(),
      channel,
      content_title: title,
      affiliate_name: nameParts[0] || affiliateName || username,
      affiliate_username: username || nameParts[1] || '',
      products: parseAmsAmount(pick(raw, ['produk', 'products'])),
      views: parseAmsAmount(pick(raw, ['dilihat', 'views', 'tayangan'])),
      likes: parseAmsAmount(pick(raw, ['suka', 'likes', 'reaksi'])),
      comments: parseAmsAmount(pick(raw, ['komentar', 'comments'])),
      sales: parseAmsAmount(pick(raw, ['penjualan', 'sales', 'penjualan rp'])),
      orders: parseAmsAmount(pick(raw, ['pesanan', 'orders'])),
      items_sold: parseAmsAmount(pick(raw, ['produk terjual', 'items sold', 'terjual'])),
      posted_at: posted.iso,
      post_time: posted.unix,
      watch_url: cell(pick(raw, ['link', 'url', 'watch url'])),
    }
    row.excel_key = rowKey(row)
    rows.push(row)
  }
  if (!rows.length) throw new Error('Tidak ada baris Instagram/Facebook yang bisa dibaca dari file ini.')
  return rows
}

function isAmsActionLine(value) {
  return /^(kerja sama|lihat rincian|lihat iklan|iklankan|sedang diiklankan|kunjungi halaman)$/i.test(cell(value))
}

function isAmsMetricToken(value) {
  const raw = cell(value).replace(/rp/gi, '').replace(/\s/g, '')
  if (!raw) return false
  if (raw === '-' || raw === '--') return true
  return /^\d{1,3}(?:[.,]\d+)?(?:rb|jt)?$/i.test(raw) || /^\d+$/.test(raw)
}

function detectAmsPasteMonth(text) {
  const match = String(text || '').match(/bulan\s*(\d{2})-(\d{4})/i)
  return match ? `${match[2]}-${match[1]}` : ''
}

function detectAmsPasteTotals(lines) {
  const labels = {
    dilihat: 'views',
    reaksi: 'likes',
    suka: 'likes',
    komentar: 'comments',
    penjualan: 'sales',
    pesanan: 'orders',
    'produk terjual': 'items_sold',
  }
  const totals = { views: 0, likes: 0, comments: 0, sales: 0, orders: 0, items_sold: 0 }
  const used = new Set()
  for (let i = 0; i < lines.length; i += 1) {
    const label = cell(lines[i]).toLowerCase().replace(/\(rp\)/g, '').trim()
    const key = labels[label]
    if (!key || used.has(key)) continue
    const next = cell(lines[i + 1])
    if (!next || !isAmsMetricToken(next)) continue
    totals[key] = parseAmsAmount(next)
    used.add(key)
    if (used.size >= 6) break
  }
  const countMatch = lines.join('\n').match(/(\d+)\s*konten/i)
  totals.content_count = countMatch ? Number(countMatch[1]) : 0
  return totals
}

export function parseSocialContentPaste(text, fallbackChannel = '') {
  const raw = String(text || '').replace(/\r\n/g, '\n')
  if (!raw.trim()) throw new Error('Tempel tabel AMS Performa Konten terlebih dahulu.')
  const lines = raw.split('\n').map((line) => line.replace(/\u00a0/g, ' '))
  const performanceMonth = detectAmsPasteMonth(raw)
  const totals = detectAmsPasteTotals(lines)
  const rows = []

  for (let i = 0; i < lines.length; i += 1) {
    const postedMatch = cell(lines[i]).match(/^diposting pada:\s*(.+)$/i)
    if (!postedMatch) continue
    const channel = detectChannel(cell(lines[i - 1]), fallbackChannel)
    if (!channel) continue

    let title = ''
    let advertised = false
    for (let t = i - 2; t >= Math.max(0, i - 10); t -= 1) {
      const line = cell(lines[t])
      if (/^sedang diiklankan$/i.test(line)) {
        advertised = true
        continue
      }
      if (!line || isAmsActionLine(line) || /^(facebook|instagram)$/i.test(line)) continue
      if (/^diposting pada:/i.test(line)) break
      title = line === '--' ? '' : line
      break
    }

    const after = []
    for (let n = i + 1; n < Math.min(lines.length, i + 18); n += 1) {
      const line = cell(lines[n])
      if (!line) continue
      if (/^diposting pada:/i.test(line)) break
      if (/^(facebook|instagram)$/i.test(line)) break
      if (isAmsActionLine(line)) break
      after.push(line)
    }
    if (after.length < 9) continue
    const affiliateName = after[0]
    const username = after[1].replace(/^@/, '')
    if (!affiliateName && !username) continue
    const posted = parsePostedAt(postedMatch[1])
    const row = {
      id: randomUUID(),
      channel,
      content_title: title || '--',
      affiliate_name: affiliateName || username,
      affiliate_username: username,
      products: parseAmsAmount(after[2]),
      views: parseAmsAmount(after[3]),
      likes: parseAmsAmount(after[4]),
      comments: parseAmsAmount(after[5]),
      sales: parseAmsAmount(after[6]),
      orders: parseAmsAmount(after[7]),
      items_sold: parseAmsAmount(after[8]),
      posted_at: posted.iso,
      post_time: posted.unix,
      watch_url: '',
      performance_month: performanceMonth,
      advertised,
      source: 'ams-paste',
    }
    row.excel_key = rowKey(row)
    rows.push(row)
  }
  if (!rows.length) {
    throw new Error('Tidak ketemu baris konten. Copy tabel AMS dari kolom Info Konten sampai Aksi, termasuk teks “Diposting pada”.')
  }
  return { rows, totals, performanceMonth }
}

export function socialContentTemplate() {
  const wb = xlsx.utils.book_new()
  const data = [
    ['Info Konten', 'Informasi Affiliate', 'Username', 'Produk', 'Dilihat', 'Suka', 'Komentar', 'Penjualan', 'Pesanan', 'Produk Terjual', 'Diposting pada', 'Channel'],
    ['Metal polish kilap premium #velgnc', 'VibeWithTwistzz', 'twistzz18', 3, 703, 8, 0, 807300, 8, 13, '19-08-2026 18:28', 'Instagram'],
  ]
  const sheet = xlsx.utils.aoa_to_sheet(data)
  xlsx.utils.book_append_sheet(wb, sheet, 'Performa Konten')
  return xlsx.write(wb, { type: 'buffer', bookType: 'xlsx' })
}

async function ensureBucket() {
  const supabase = admin()
  const { data } = await supabase.storage.listBuckets()
  if ((data || []).some((bucket) => bucket.id === BUCKET || bucket.name === BUCKET)) return
  await supabase.storage.createBucket(BUCKET, {
    public: false,
    fileSizeLimit: 20 * 1024 * 1024,
  })
}

async function readAll() {
  if (memory) return memory
  await ensureBucket()
  const { data, error } = await admin().storage.from(BUCKET).download(ROWS_PATH)
  if (error || !data) {
    memory = []
    memoryTotals = {}
    return memory
  }
  const text = typeof data.text === 'function' ? await data.text() : Buffer.from(await data.arrayBuffer()).toString('utf8')
  try {
    const parsed = JSON.parse(text)
    memory = Array.isArray(parsed) ? parsed : (parsed.rows || [])
    memoryTotals = parsed?.period_totals && !Array.isArray(parsed) ? parsed.period_totals : {}
  } catch {
    memory = []
    memoryTotals = {}
  }
  return memory
}

async function writeAll(rows, extra = {}) {
  if (memoryTotals == null) await readAll()
  memory = rows
  memoryTotals = { ...(memoryTotals || {}), ...(extra.period_totals || {}) }
  await ensureBucket()
  const supabase = admin()
  await supabase.storage.from(BUCKET).remove([ROWS_PATH])
  const { error } = await supabase.storage.from(BUCKET).upload(
    ROWS_PATH,
    Buffer.from(JSON.stringify({
      rows,
      period_totals: memoryTotals,
      updated_at: new Date().toISOString(),
    })),
    { contentType: 'application/json', upsert: true, cacheControl: '0' },
  )
  if (error) throw new Error(error.message || 'Gagal menyimpan konten sosmed.')
}

function monthHeaderToIso(value) {
  const cal = excelCalendarIso(value)
  if (cal) return `${cal.slice(0, 7)}-01`
  const raw = cell(value)
  const months = {
    january: 1, february: 2, februari: 2, march: 3, maret: 3,
    april: 4, may: 5, mei: 5, june: 6, juni: 6, july: 7, juli: 7,
    august: 8, agustus: 8, september: 9, october: 10, oktober: 10,
    november: 11, december: 12, desember: 12,
  }
  const named = raw.match(/([a-zA-Z]+)\s+(\d{4})/)
  if (named && months[named[1].toLowerCase()]) {
    return `${named[2]}-${String(months[named[1].toLowerCase()]).padStart(2, '0')}-01`
  }
  const parsed = parsePostedAt(value)
  return parsed.iso ? `${parsed.iso.slice(0, 7)}-01` : ''
}

function normalizeSocialUrl(raw) {
  let url = cell(raw)
  if (!url) return ''
  if (!/^https?:\/\//i.test(url) && /^(www\.)?(facebook|instagram)\.com/i.test(url)) {
    url = `https://${url.replace(/^www\./i, 'www.')}`
  }
  if (/instagram\.com/i.test(url)) return url
  if (/facebook\.com|fb\.watch|fb\.com/i.test(url)) {
    return url.startsWith('http') ? url : `https://${url}`
  }
  return ''
}

function channelFromUrl(url) {
  if (/instagram\.com/i.test(url)) return 'Instagram'
  if (/facebook\.com|fb\.watch|fb\.com/i.test(url)) return 'Facebook'
  return ''
}

function socialPost({ channel, username, title, url, postedAt, product }) {
  const posted = parsePostedAt(postedAt)
  const monthIso = posted.iso || monthHeaderToIso(postedAt)
  const row = {
    id: randomUUID(),
    channel,
    content_title: cell(title) || cell(product) || url,
    affiliate_name: cell(username),
    affiliate_username: cell(username).replace(/^@/, ''),
    products: cell(product) ? String(product).split('\n').filter(Boolean).length : 0,
    product: cell(product),
    views: 0,
    likes: 0,
    comments: 0,
    sales: 0,
    orders: 0,
    items_sold: 0,
    posted_at: posted.iso || monthIso,
    post_time: posted.unix,
    watch_url: url,
    source: 'susi-excel',
  }
  row.excel_key = rowKey(row)
  return row
}

export function extractSocialPostsFromSusiExcel(filePath = SUSI_EXCEL_PATH) {
  const wb = xlsx.read(readFileSync(filePath), { type: 'buffer', cellDates: true })
  const posts = []

  const fbRows = xlsx.utils.sheet_to_json(wb.Sheets.FACEBOOK, { header: 1, defval: '', raw: true })
  const fbHeader = fbRows[1] || []
  const fbStarts = []
  for (let col = 0; col < fbHeader.length; col += 1) {
    if (/^username$/i.test(cell(fbHeader[col])) && /^no$/i.test(cell(fbHeader[col - 1] || ''))) {
      fbStarts.push(col - 1)
    }
  }
  for (const start of fbStarts) {
    let periode = ''
    for (let col = start; col < start + 5; col += 1) {
      periode = monthHeaderToIso(fbRows[0]?.[col]) || periode
    }
    for (let r = 2; r < fbRows.length; r += 1) {
      const username = cell(fbRows[r]?.[start + 1])
      const url = normalizeSocialUrl(fbRows[r]?.[start + 2])
      const product = cell(fbRows[r]?.[start + 3])
      if (!username && !url) continue
      const channel = channelFromUrl(url) || 'Facebook'
      posts.push(socialPost({ channel, username, title: product, url, postedAt: periode, product }))
    }
  }

  const linkRows = xlsx.utils.sheet_to_json(wb.Sheets['LINK Q3 - Q4'], { header: 1, defval: '', raw: true })
  const linkHeader = linkRows[1] || []
  const linkStarts = []
  for (let col = 0; col < linkHeader.length; col += 1) {
    if (/^no\.?$/i.test(cell(linkHeader[col]))) linkStarts.push(col)
  }
  for (let i = 0; i < linkStarts.length; i += 1) {
    const start = linkStarts[i]
    const end = linkStarts[i + 1] || start + 8
    let periode = ''
    for (let col = start; col < end; col += 1) {
      periode = monthHeaderToIso(linkRows[0]?.[col]) || periode
    }
    for (let r = 2; r < linkRows.length; r += 1) {
      const username = cell(linkRows[r]?.[start + 1])
      const url = normalizeSocialUrl(linkRows[r]?.[start + 2])
      if (!url) continue
      const channel = channelFromUrl(url)
      if (!channel) continue
      const product = cell(linkRows[r]?.[start + 3])
      const tanggal = linkRows[r]?.[start + 5] || periode
      posts.push(socialPost({ channel, username, title: product, url, postedAt: tanggal || periode, product }))
    }
  }

  const unique = []
  const seen = new Set()
  for (const row of posts) {
    if (!row.watch_url && !row.affiliate_username) continue
    if (seen.has(row.excel_key)) continue
    seen.add(row.excel_key)
    unique.push(row)
  }
  return unique
}

export async function importSocialFromSusiExcel({ user } = {}) {
  const parsed = extractSocialPostsFromSusiExcel()
  const urls = new Set(parsed.map((row) => row.watch_url).filter(Boolean))
  const keys = new Set(parsed.map((row) => row.excel_key))
  const all = await readAll()
  const kept = all.filter((row) => {
    if (row.source === 'susi-excel') return false
    if (keys.has(row.excel_key) || urls.has(row.watch_url)) return false
    return Number(row.views) || Number(row.likes) || Number(row.sales) || Number(row.orders)
  })
  const now = new Date().toISOString()
  const next = [
    ...kept,
    ...parsed.map((row) => ({
      ...row,
      created_by_email: user?.email || 'excel-susi',
      created_at: now,
      updated_at: now,
    })),
  ]
  await writeAll(next)
  const channels = [...new Set(parsed.map((row) => row.channel))]
  const months = [...new Set(parsed.map((row) => String(row.posted_at || '').slice(0, 7)).filter(Boolean))]
  return { imported: parsed.length, total: next.length, channels, months }
}

function normUser(value) {
  return String(value || '').trim().replace(/^@/, '').toLowerCase()
}

export async function enrichSocialFromAms() {
  const { getAmsList } = await import('../marketplace/providers/shopee.js')
  const all = await readAll()
  const months = [...new Set(all.map((row) => String(row.posted_at || '').slice(0, 7)).filter(Boolean))].sort()
  const affiliateByMonth = {}
  const conversionByMonth = {}
  const errors = []

  for (const month of months) {
    const dateStart = `${month}-01`
    let affiliates = []
    try {
      const result = await getAmsList({
        type: 'affiliate',
        period: 'month',
        dateStart,
        channel: 'SocialMedia',
        orderType: 'ConfirmedOrder',
        page: 1,
        allPages: true,
      })
      affiliates = result.list || []
    } catch (err) {
      errors.push(`affiliate ${month}: ${err.message}`)
    }
    affiliateByMonth[month] = affiliates

    let conversions = []
    try {
      const result = await getAmsList({
        type: 'commission',
        period: 'custom',
        dateStart,
        dateEnd: lastDayOfMonth(dateStart),
        page: 1,
      })
      conversions = (result.list || []).filter((row) => {
        const channel = String(row.channel || '').toLowerCase()
        return /instagram|facebook|ig\b|fb\b|social/.test(channel)
      })
    } catch (err) {
      errors.push(`conversion ${month}: ${err.message}`)
    }
    conversionByMonth[month] = conversions
  }

  const now = new Date().toISOString()
  let matched = 0
  const next = all.map((row) => {
    const month = String(row.posted_at || '').slice(0, 7)
    const user = normUser(row.affiliate_username || row.affiliate_name)
    const affiliates = affiliateByMonth[month] || []
    const hit = affiliates.find((item) => {
      const names = [item.affiliate_username, item.affiliate_name, item.username].map(normUser)
      return user && names.includes(user)
    })
    const conversions = (conversionByMonth[month] || []).filter((item) => {
      const names = [item.affiliate_username, item.affiliate_name, item.username].map(normUser)
      return user && names.includes(user)
    })
    if (!hit && !conversions.length) return row
    matched += 1
    return {
      ...row,
      ams_affiliate_id: hit?.affiliate_id || row.ams_affiliate_id || '',
      ams_social_sales: Number(hit?.sales) || 0,
      ams_social_orders: Number(hit?.orders) || 0,
      ams_social_items_sold: Number(hit?.items_sold || hit?.gross_item_sold) || 0,
      ams_conversion_orders: conversions.length,
      updated_at: now,
    }
  })
  await writeAll(next)
  return {
    months,
    affiliates: Object.fromEntries(months.map((month) => [month, (affiliateByMonth[month] || []).length])),
    conversions: Object.fromEntries(months.map((month) => [month, (conversionByMonth[month] || []).length])),
    matched,
    total: next.length,
    errors,
    sampleAffiliate: (affiliateByMonth[months[0]] || [])[0] || null,
    sampleConversion: (conversionByMonth[months[0]] || [])[0] || null,
  }
}

function mergeAmsPasteRows(existing, incoming) {
  const byUser = new Map()
  for (const row of existing) {
    const key = `${row.channel}|${normUser(row.affiliate_username || row.affiliate_name)}`
    if (!byUser.has(key)) byUser.set(key, [])
    byUser.get(key).push(row)
  }
  const usedIds = new Set()
  const mergedIncoming = incoming.map((row) => {
    const key = `${row.channel}|${normUser(row.affiliate_username || row.affiliate_name)}`
    const candidates = (byUser.get(key) || []).filter((item) => !usedIds.has(item.id))
    const sameDate = candidates.filter((item) => item.posted_at && item.posted_at === row.posted_at)
    const pick = sameDate[0] || (candidates.length === 1 ? candidates[0] : candidates.find((item) => item.watch_url) || null)
    if (!pick) return row
    usedIds.add(pick.id)
    const next = {
      ...pick,
      ...row,
      id: pick.id,
      watch_url: row.watch_url || pick.watch_url || '',
      ams_affiliate_id: pick.ams_affiliate_id || row.ams_affiliate_id || '',
      ams_social_sales: pick.ams_social_sales || row.ams_social_sales || 0,
      ams_social_orders: pick.ams_social_orders || row.ams_social_orders || 0,
      ams_social_items_sold: pick.ams_social_items_sold || row.ams_social_items_sold || 0,
      source: 'ams-paste',
    }
    next.excel_key = rowKey(next)
    return next
  })
  const incomingIds = new Set(mergedIncoming.map((row) => row.id))
  const incomingKeys = new Set(mergedIncoming.map((row) => row.excel_key))
  const kept = existing.filter((row) => !incomingIds.has(row.id) && !incomingKeys.has(row.excel_key))
  return [...kept, ...mergedIncoming]
}

export async function importSocialContent({ buffer, paste, channel, user } = {}) {
  const fromPaste = Boolean(String(paste || '').trim())
  const parsedWrap = fromPaste
    ? parseSocialContentPaste(paste, channel)
    : { rows: parseSocialContentWorkbook(buffer, channel), totals: null, performanceMonth: '' }
  const parsed = parsedWrap.rows
  const all = await readAll()
  const now = new Date().toISOString()
  const stamped = parsed.map((row) => ({
    ...row,
    created_by_email: user?.email || '',
    created_at: now,
    updated_at: now,
  }))
  const next = fromPaste
    ? mergeAmsPasteRows(all, stamped)
    : (() => {
      const months = new Set(parsed.map((row) => String(row.posted_at || '').slice(0, 7)).filter(Boolean))
      const channels = new Set(parsed.map((row) => row.channel))
      const kept = all.filter((row) => {
        if (!channels.has(row.channel)) return true
        if (!months.size) return false
        const month = String(row.posted_at || '').slice(0, 7)
        return !months.has(month)
      })
      return [...kept, ...stamped]
    })()
  const extra = {}
  if (fromPaste && parsedWrap.performanceMonth && parsedWrap.totals) {
    const channels = [...new Set(parsed.map((row) => row.channel))]
    extra.period_totals = {}
    for (const item of channels) {
      extra.period_totals[`${item}|${parsedWrap.performanceMonth}`] = parsedWrap.totals
    }
  }
  await writeAll(next, extra)
  const months = [...new Set([
    parsedWrap.performanceMonth,
    ...parsed.map((row) => String(row.posted_at || '').slice(0, 7)),
  ].filter(Boolean))]
  return {
    imported: parsed.length,
    total: next.length,
    channels: [...new Set(parsed.map((row) => row.channel))],
    months,
    content_count: parsedWrap.totals?.content_count || 0,
  }
}

function inRange(iso, start, end) {
  if (!start || !end) return true
  if (!iso) return true
  if (iso >= start && iso <= end) return true
  if (/^\d{4}-\d{2}-01$/.test(iso)) {
    const monthEnd = lastDayOfMonth(iso)
    return iso <= end && monthEnd >= start
  }
  return false
}

function rowInRange(row, start, end) {
  if (row?.performance_month) {
    const iso = `${String(row.performance_month).slice(0, 7)}-01`
    const monthEnd = lastDayOfMonth(iso)
    return iso <= end && monthEnd >= start
  }
  return inRange(row?.posted_at || '', start, end)
}

export async function listSocialContent(params = {}) {
  const channel = SOCIAL_CHANNELS.includes(params.channel) ? params.channel : ''
  const range = resolveSocialRange(params)
  const q = String(params.search || '').trim().toLowerCase()
  const page = Math.max(1, Number(params.page) || 1)
  const pageSize = params.export
    ? Math.min(5000, Math.max(1, Number(params.pageSize) || 5000))
    : Math.min(50, Math.max(10, Number(params.pageSize) || 20))
  const stored = await readAll()
  const monthsAvailable = [...new Set(
    stored
      .filter((row) => !channel || row.channel === channel)
      .map((row) => String(row.performance_month || row.posted_at || '').slice(0, 7))
      .filter(Boolean),
  )].sort()
  const all = stored
    .filter((row) => {
      if (channel && row.channel !== channel) return false
      if (range.start && range.end && !rowInRange(row, range.start, range.end)) return false
      if (!q) return true
      return JSON.stringify(row).toLowerCase().includes(q)
    })
    .sort((a, b) => (Number(b.sales) || 0) - (Number(a.sales) || 0) || (Number(b.views) || 0) - (Number(a.views) || 0))
  const summed = all.reduce((acc, row) => {
    acc.views += Number(row.views) || 0
    acc.likes += Number(row.likes) || 0
    acc.comments += Number(row.comments) || 0
    acc.sales += Number(row.sales) || 0
    acc.orders += Number(row.orders) || 0
    acc.items_sold += Number(row.items_sold) || 0
    return acc
  }, { views: 0, likes: 0, comments: 0, sales: 0, orders: 0, items_sold: 0 })
  const monthKey = range.start ? range.start.slice(0, 7) : ''
  const headerTotals = channel && monthKey ? memoryTotals?.[`${channel}|${monthKey}`] : null
  const useHeader = Boolean(headerTotals && params.period === 'month' && headerTotals.content_count)
  const from = (page - 1) * pageSize
  return {
    list: all.slice(from, from + pageSize),
    total_count: all.length,
    has_more: from + pageSize < all.length,
    dateStart: range.start,
    dateEnd: range.end,
    channel: channel || 'SocialMedia',
    totals: useHeader ? {
      views: headerTotals.views,
      likes: headerTotals.likes,
      comments: headerTotals.comments,
      sales: headerTotals.sales,
      orders: headerTotals.orders,
      items_sold: headerTotals.items_sold,
    } : summed,
    months_available: monthsAvailable,
    ams_content_count: headerTotals?.content_count || 0,
    ams_imported: all.filter((row) => row.source === 'ams-paste').length,
    source: 'import',
  }
}
