/**
 * Bangun kalender host TikTok Shop 2026 dari spreadsheet daily report.
 * Usage: node scripts/build-tiktok-shop-host-calendar.mjs [path.xlsx]
 */
import { mkdirSync, writeFileSync } from 'fs'
import path from 'path'
import xlsx from 'xlsx'

const SRC = process.argv[2]
  || '/root/.cursor/projects/var-www-marketplace-reporting/uploads/2f575b21-991c-47cd-9345-9ebf7700ee46/Purwarupa Livestream Daily Report (Responses) (1).xlsx'
const OUT_JSON = path.join(process.cwd(), 'data', 'tiktok-shop-host-calendar.json')
const OUT_JS = path.join(process.cwd(), 'lib', 'tiktokShopHostCalendar.js')

function parseDate(value) {
  const text = String(value || '').trim()
  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (iso) return text.slice(0, 10)
  const match = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/)
  if (!match) return ''
  let year = Number(match[3])
  if (year < 100) year += 2000
  return `${year}-${String(match[1]).padStart(2, '0')}-${String(match[2]).padStart(2, '0')}`
}

function money(value) {
  const n = Number(String(value || '0').replace(/[^0-9.-]/g, ''))
  return Number.isFinite(n) ? n : 0
}

function normalizeHostName(value) {
  let text = String(value || '').trim().replace(/\s+/g, ' ')
  if (!text) return ''
  const lower = text.toLowerCase()
  if (lower === 'salman') return 'Salman'
  if (lower === 'aldy' || lower === 'aldi') return 'Aldy'
  if (lower === 'sale') return 'Sale'
  if (lower === 'afi') return 'Afi'
  if (lower.startsWith('host pu')) return 'Host Purfress'
  if (lower === 'elsa intern' || lower === 'elsa (magang)') return 'Elsa'
  text = text.replace(/\(.*?\)/g, '').trim()
  if (!text) return ''
  return text.replace(/\b\w/g, (char) => char.toUpperCase())
}

function normalizeShift(value) {
  const text = String(value || '').replace(/\s+/g, ' ').trim()
  if (/TIKTOK BAWAH.*Shift 1/i.test(text)) return 'TIKTOK BAWAH | Shift 1 (11.00 - 15.00)'
  if (/TIKTOK BAWAH.*Shift 2/i.test(text)) return 'TIKTOK BAWAH | Shift 2 (18.00 - 22.00)'
  if (/TIKTOK \| Shift 1/i.test(text)) return 'TIKTOK | Shift 1 (06.00 - 12.00)'
  if (/TIKTOK \| Shift 2/i.test(text)) return 'TIKTOK | Shift 2 (12.00 - 18.00)'
  if (/TIKTOK \| Shift 3/i.test(text)) return 'TIKTOK | Shift 3 (18.00 - 00.00)'
  if (/TIKTOK \| Shift 4/i.test(text)) return 'TIKTOK | Shift 4 (00.00 - 06.00)'
  return ''
}

function accountOf(brand) {
  const text = String(brand || '').toLowerCase()
  if (text.includes('purfress') || text.includes('pufress')) return ''
  if (text.includes('pusat') || text.includes('pengkilap')) return 'kilappremium.id'
  if (text.includes('affiliate')) return 'zonakilap'
  if (text.includes('kilap')) return 'kilappremium'
  return ''
}

const workbook = xlsx.readFile(SRC, { cellDates: true })
const sheet = workbook.Sheets['Livestream V.1.4'] || workbook.Sheets[workbook.SheetNames[0]]
const rows = xlsx.utils.sheet_to_json(sheet, { defval: '', raw: false })
const calendar = {}

for (const row of rows) {
  if (!/tiktok/i.test(String(row.Channel || ''))) continue
  const date = parseDate(row['Tanggal Livestream'] || row.Timestamp)
  if (!date.startsWith('2026')) continue
  const shift = normalizeShift(row.Jadwal)
  const account = accountOf(row.Brand)
  const host = normalizeHostName(row.Officer)
  if (!shift || !account || !host) continue
  if (account === 'kilappremium' && !shift.startsWith('TIKTOK |')) continue
  if (account !== 'kilappremium' && !shift.startsWith('TIKTOK BAWAH')) continue
  const gmv = money(row['Omzet (GMV)'] || row['Total Omzet'])
  calendar[account] ||= {}
  calendar[account][shift] ||= {}
  const previous = calendar[account][shift][date]
  if (!previous || gmv >= (previous.gmv || 0)) {
    calendar[account][shift][date] = { host, gmv }
  }
}

const output = {}
for (const [account, shifts] of Object.entries(calendar)) {
  output[account] = {}
  for (const [shift, days] of Object.entries(shifts)) {
    output[account][shift] = {}
    for (const [date, record] of Object.entries(days)) {
      output[account][shift][date] = record.host
    }
  }
}

mkdirSync(path.dirname(OUT_JSON), { recursive: true })
writeFileSync(OUT_JSON, `${JSON.stringify(output)}\n`)
writeFileSync(OUT_JS, `const HOST_CALENDAR = ${JSON.stringify(output)}\nexport default HOST_CALENDAR\n`)
console.log(`Wrote ${OUT_JSON}`)
console.log(`Wrote ${OUT_JS}`)
