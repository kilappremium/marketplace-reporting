import { createClient } from '@supabase/supabase-js'
import xlsx from 'xlsx'
import nextEnv from '@next/env'
import { loadScDailyLock, writeScDailyLock } from '../lib/marketplace/scDailyLock.js'

nextEnv.loadEnvConfig(process.cwd())

const FILE = process.argv[2]
if (!FILE) {
  throw new Error('Usage: node scripts/sync-shop-stats-visitors.mjs <shop-stats.xlsx>')
}

function parseCount(value) {
  return Number(String(value ?? '').replace(/\./g, '').replace(/,/g, '')) || 0
}

function parseMoney(value) {
  if (value == null || value === '' || value === '-') return 0
  return Number(String(value).trim().replace(/\./g, '').replace(/,/g, '.')) || 0
}

function metricsFromShopStatsRow(row) {
  const omzet = Math.round(parseMoney(row[1]))
  const pesanan_masuk = parseCount(row[2])
  const produk_diklik = parseCount(row[4])
  const pengunjung_toko = parseCount(row[5])
  const pesanan_batal = parseCount(row[7])
  const omzet_batal = Math.round(parseMoney(row[8]))
  return {
    omzet,
    pesanan_masuk,
    pesanan_batal,
    omzet_batal,
    pengunjung_toko,
    produk_diklik,
    cancel_rate: pesanan_masuk > 0
      ? Number(((pesanan_batal / pesanan_masuk) * 100).toFixed(2))
      : 0,
    aov_order: pesanan_masuk > 0 ? Math.round(omzet / pesanan_masuk) : 0,
    visitor_cvr: pengunjung_toko > 0
      ? Number(((pesanan_masuk / pengunjung_toko) * 100).toFixed(2))
      : 0,
  }
}

function loadSheetDays(file) {
  const sheet = xlsx.readFile(file, { raw: false }).Sheets['Pesanan Siap Dikirim']
  if (!sheet) throw new Error('Sheet "Pesanan Siap Dikirim" tidak ada.')
  const rows = xlsx.utils.sheet_to_json(sheet, { header: 1, raw: false, defval: '' })
  const days = {}
  let period = null
  for (const row of rows) {
    const cell = String(row[0] || '').trim()
    const rangeMatch = cell.match(/^(\d{2})-(\d{2})-(\d{4})-(\d{2})-(\d{2})-(\d{4})$/)
    if (rangeMatch) {
      const start = `${rangeMatch[3]}-${rangeMatch[2]}-${rangeMatch[1]}`
      const end = `${rangeMatch[6]}-${rangeMatch[5]}-${rangeMatch[4]}`
      const metrics = metricsFromShopStatsRow(row)
      if (start === end) days[start] = metrics
      else period = { dateStart: start, dateEnd: end, ...metrics }
      continue
    }
    const dayMatch = cell.match(/^(\d{2})-(\d{2})-(\d{4})$/)
    if (!dayMatch) continue
    days[`${dayMatch[3]}-${dayMatch[2]}-${dayMatch[1]}`] = metricsFromShopStatsRow(row)
  }
  return { days, period }
}

const { days: parsed, period } = loadSheetDays(FILE)
const dates = Object.keys(parsed).sort()
if (!dates.length) throw new Error('Tidak ada baris harian pengunjung di file ini.')

const existing = loadScDailyLock().days || {}
const days = { ...existing }
for (const tanggal of dates) {
  days[tanggal] = { ...existing[tanggal], ...parsed[tanggal] }
}
writeScDailyLock(days)

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
)

let updated = 0
const missing = []
for (const tanggal of dates) {
  const metrics = parsed[tanggal]
  const { data, error } = await supabase
    .from('penjualan_harian')
    .select('id, pesanan_masuk')
    .eq('tanggal', tanggal)
    .eq('channel', 'Shopee')
    .eq('source', 'shopee_api')
    .limit(1)
  if (error) throw error
  const row = data?.[0]
  if (!row?.id) {
    missing.push(tanggal)
    continue
  }
  const pesanan = Number(row.pesanan_masuk) || 0
  const pengunjung = metrics.pengunjung_toko
  const { error: updateError } = await supabase
    .from('penjualan_harian')
    .update({
      pengunjung_toko: pengunjung,
      visitor_cvr: pengunjung > 0
        ? Number(((pesanan / pengunjung) * 100).toFixed(2))
        : 0,
    })
    .eq('id', row.id)
  if (updateError) throw updateError
  updated += 1
}

console.log(JSON.stringify({
  file: FILE,
  period,
  days: Object.fromEntries(dates.map((tanggal) => [tanggal, parsed[tanggal].pengunjung_toko])),
  db_updated: updated,
  db_missing: missing,
}, null, 2))
