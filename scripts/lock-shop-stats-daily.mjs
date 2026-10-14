import { createClient } from '@supabase/supabase-js'
import { readdirSync, statSync } from 'fs'
import xlsx from 'xlsx'
import { loadScDailyLock, writeScDailyLock } from '../lib/marketplace/scDailyLock.js'

const UPLOAD_ROOT = '/root/.cursor/projects/var-www-marketplace-reporting/uploads'

function parseMoney(value) {
  if (value == null || value === '' || value === '-') return 0
  return Number(String(value).trim().replace(/\./g, '').replace(/,/g, '.')) || 0
}

function parseCount(value) {
  return Number(String(value ?? '').replace(/\./g, '').replace(/,/g, '')) || 0
}

function findShopStatsFiles() {
  return readdirSync(UPLOAD_ROOT, { withFileTypes: true })
    .flatMap((dir) => {
      if (!dir.isDirectory()) return []
      return readdirSync(`${UPLOAD_ROOT}/${dir.name}`)
        .filter((name) => name.includes('shop-stats') && name.endsWith('.xlsx'))
        .map((name) => `${UPLOAD_ROOT}/${dir.name}/${name}`)
    })
    .sort((a, b) => statSync(a).mtimeMs - statSync(b).mtimeMs)
}

function metricsFromShopStatsRow(row) {
  const omzet = Math.round(parseMoney(row[1]))
  const pesanan_masuk = parseCount(row[2])
  const pengunjung_toko = parseCount(row[5])
  const pesanan_batal = parseCount(row[7])
  const omzet_batal = Math.round(parseMoney(row[8]))
  return {
    omzet,
    pesanan_masuk,
    pesanan_batal,
    omzet_batal,
    pengunjung_toko,
    cancel_rate: pesanan_masuk > 0
      ? Number(((pesanan_batal / pesanan_masuk) * 100).toFixed(2))
      : 0,
    aov_order: pesanan_masuk > 0 ? Math.round(omzet / pesanan_masuk) : 0,
    visitor_cvr: pengunjung_toko > 0
      ? Number(((pesanan_masuk / pengunjung_toko) * 100).toFixed(2))
      : 0,
  }
}

function loadShopStatsDays() {
  const days = {}
  for (const file of findShopStatsFiles()) {
    const sheet = xlsx.readFile(file, { raw: false }).Sheets['Pesanan Siap Dikirim']
    if (!sheet) continue
    const rows = xlsx.utils.sheet_to_json(sheet, { header: 1, raw: false, defval: '' })
    for (const row of rows) {
      const cell = String(row[0] || '').trim()
      const rangeMatch = cell.match(/^(\d{2})-(\d{2})-(\d{4})-(\d{2})-(\d{2})-(\d{4})$/)
      if (rangeMatch) {
        const start = `${rangeMatch[3]}-${rangeMatch[2]}-${rangeMatch[1]}`
        const end = `${rangeMatch[6]}-${rangeMatch[5]}-${rangeMatch[4]}`
        if (start === end) days[start] = metricsFromShopStatsRow(row)
        continue
      }
      const dayMatch = cell.match(/^(\d{2})-(\d{2})-(\d{4})$/)
      if (!dayMatch) continue
      days[`${dayMatch[3]}-${dayMatch[2]}-${dayMatch[1]}`] = metricsFromShopStatsRow(row)
    }
  }
  return days
}

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
)

const parsed = loadShopStatsDays()
const days = { ...loadScDailyLock().days, ...parsed }
const requested = process.argv.slice(2).filter((value) => /^\d{4}-\d{2}-\d{2}$/.test(value))
const dates = (requested.length ? requested : Object.keys(parsed)).sort()
if (dates.length === 0) {
  throw new Error('Tidak ada hari shop-stats yang bisa dikunci.')
}

let updated = 0
let missing = []
for (const tanggal of dates) {
  const metrics = days[tanggal]
  if (!metrics) {
    missing.push(tanggal)
    continue
  }
  const { omzet_batal, ...dbMetrics } = metrics
  const { data, error } = await supabase
    .from('penjualan_harian')
    .select('id')
    .eq('tanggal', tanggal)
    .eq('channel', 'Shopee')
    .eq('source', 'shopee_api')
    .limit(1)
  if (error) throw error
  const id = data?.[0]?.id
  if (!id) {
    missing.push(tanggal)
    continue
  }
  const { error: updateError } = await supabase
    .from('penjualan_harian')
    .update(dbMetrics)
    .eq('id', id)
  if (updateError) throw updateError
  updated += 1
}

writeScDailyLock(days)

console.log(JSON.stringify({
  locked_days: Object.keys(days).length,
  updated,
  missing,
  updated_dates: dates,
  from: Object.keys(days).sort()[0],
  to: Object.keys(days).sort().at(-1),
}, null, 2))
