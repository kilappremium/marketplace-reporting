import XLSX from 'xlsx'
import {
  isAmbiguousMoney,
  normalizeContact,
  normalizePlatform,
  normalizeUsername,
  normalizeVideoLink,
  parseCount,
  parseDateId,
  parseMoneyField,
  parseSow,
  splitUsernames,
} from '../lib/affiliate-shopee/parse.js'
import { BASELINES } from './migration-map.js'

const MONTH_ID = { 8: 'agu', 9: 'sep', 10: 'okt', 11: 'nov', 12: 'des' }

export function colIndex(letter) {
  let n = 0
  for (const ch of String(letter)) n = n * 26 + (ch.toUpperCase().charCodeAt(0) - 64)
  return n - 1
}

export function cellOf(sheet, r, c) {
  return sheet[XLSX.utils.encode_cell({ r, c })] || null
}

export function cellAddr(r, c) {
  return XLSX.utils.encode_cell({ r, c })
}

export function cellText(cell) {
  if (!cell) return ''
  if (cell.v instanceof Date) return parseDateId(cell.v) || ''
  if (cell.v != null && cell.v !== '') return String(cell.v)
  if (cell.w != null) return String(cell.w)
  return ''
}

export function cellContact(cell) {
  if (!cell) return ''
  if (cell.f) return normalizeContact(`=${cell.f}`)
  return normalizeContact(cellText(cell))
}

export function cellMoney(cell) {
  if (!cell) return { value: null, error: '' }
  if (typeof cell.v === 'number' && Number.isFinite(cell.v)) return { value: cell.v, error: '' }
  const raw = cell.v != null ? String(cell.v) : String(cell.w || '')
  if (isAmbiguousMoney(raw)) return { value: null, error: `Angka tidak valid: ${raw}` }
  return parseMoneyField(raw)
}

export function cellBool(cell) {
  if (!cell) return null
  if (typeof cell.v === 'boolean') return cell.v
  const text = String(cell.v ?? cell.w ?? '').trim().toLowerCase()
  if (!text) return null
  if (['true', 'yes', 'y', 'done post', 'done', '1'].includes(text)) return true
  if (['false', 'no', 'n', '0'].includes(text)) return false
  return null
}

function sheetOf(wb, name) {
  const sheet = wb.Sheets[name]
  if (!sheet) return { missing: true, sheet: null, range: null }
  return { missing: false, sheet, range: XLSX.utils.decode_range(sheet['!ref'] || 'A1') }
}

function monthFromCell(cell) {
  const iso = parseDateId(cell?.v instanceof Date ? cell.v : cellText(cell))
  if (!iso) return { iso: '', key: '', start: '' }
  const month = Number(iso.slice(5, 7))
  return { iso, key: MONTH_ID[month] || iso.slice(0, 7), start: `${iso.slice(0, 7)}-01` }
}

function sourceOf(tab, addr) {
  return `migrasi:${tab}!${addr}`
}

function normProgress(value) {
  const t = String(value || '').trim().toLowerCase()
  if (!t) return ''
  if (t === 'deal') return 'Deal'
  if (t === 'hold') return 'Hold'
  if (t === 'denied') return 'Denied'
  if (t === 'no reply' || t === 'no_reply') return 'No Reply'
  return String(value).trim()
}

function normReachStatus(value) {
  const t = String(value || '').trim().toLowerCase()
  if (t === 'dealing') return 'dealing'
  if (t === 'rejected' || t === 'denied') return 'rejected'
  if (t.includes('no reply')) return 'no_reply'
  return 'reach'
}

function productNames(text) {
  return String(text || '')
    .split(/[\n&]+/)
    .map((part) => part.replace(/\s*\d+\s*ml\b/ig, '').replace(/\s+/g, ' ').trim())
    .filter((part) => part && !/^false$/i.test(part))
}

export function readWorkbook(file) {
  return XLSX.readFile(file, { cellFormula: true, cellDates: true })
}

export function extractEsaReachOut(wb) {
  const tab = '(ESA) REACH OUT'
  const { missing, sheet, range } = sheetOf(wb, tab)
  if (missing) return { tab, missing: true, rows: [], errors: [], skipped: [], kategori: {}, stats: {} }
  const rows = []
  const errors = []
  const skipped = []
  const kategori = {}
  const dates = []
  for (let r = 2; r <= range.e.r; r += 1) {
    const username = normalizeUsername(cellText(cellOf(sheet, r, colIndex('C'))))
    if (!username) {
      if (cellText(cellOf(sheet, r, colIndex('B')))) skipped.push({ row: r + 1, reason: 'username kosong' })
      continue
    }
    const tanggal = parseDateId(cellOf(sheet, r, colIndex('B'))?.v) || parseDateId(cellText(cellOf(sheet, r, colIndex('B'))))
    const kat = cellText(cellOf(sheet, r, colIndex('E'))).replace(/\r/g, '').trim()
    if (kat) kategori[kat] = (kategori[kat] || 0) + 1
    if (tanggal) dates.push(tanggal)
    rows.push({
      tanggal,
      username,
      kontak: cellContact(cellOf(sheet, r, colIndex('D'))),
      kategori: kat,
      program: 'ESA',
      status: 'reach',
      source: sourceOf(tab, `C${r + 1}`),
    })
  }
  dates.sort()
  return {
    tab, rows, errors, skipped, kategori,
    stats: { rows: rows.length, from: dates[0] || '', to: dates[dates.length - 1] || '' },
  }
}

export function extractReachOutQ3(wb) {
  const tab = 'REACH OUT Q3 - Q4'
  const { missing, sheet, range } = sheetOf(wb, tab)
  if (missing) return { tab, missing: true, rows: [], errors: [], skipped: [], byMonth: {}, stats: {} }
  const blocks = [
    { col: 'B' }, { col: 'H' }, { col: 'N' }, { col: 'T' }, { col: 'Z' },
  ]
  const rows = []
  const skipped = []
  const byMonth = {}
  for (const block of blocks) {
    const base = colIndex(block.col)
    const month = monthFromCell(cellOf(sheet, 0, base))
    const bucket = byMonth[month.key] || { rows: 0, reach: 0, dealing: 0 }
    for (let r = 2; r <= range.e.r; r += 1) {
      const username = normalizeUsername(cellText(cellOf(sheet, r, base)))
      if (!username) continue
      const status = normReachStatus(cellText(cellOf(sheet, r, base + 1)))
      const tanggalRaw = cellOf(sheet, r, base + 3)
      const tanggal = parseDateId(tanggalRaw?.v) || parseDateId(cellText(tanggalRaw))
      if (!tanggal && !cellText(cellOf(sheet, r, base + 1))) {
        skipped.push({ row: r + 1, reason: 'blok kosong (hanya tanggal/header)' })
        continue
      }
      rows.push({
        tanggal: tanggal || month.start,
        username,
        status,
        kontak: cellContact(cellOf(sheet, r, base + 2)),
        program: 'Q3-Q4',
        bulan: month.start,
        source: sourceOf(tab, `${cellAddr(r, base)}`),
      })
      bucket.rows += 1
      if (status === 'dealing') bucket.dealing += 1
      else bucket.reach += 1
    }
    byMonth[month.key] = bucket
  }
  return { tab, rows, skipped, errors: [], byMonth, stats: { rows: rows.length, byMonth } }
}

export function extractDealing(wb) {
  const tab = 'DEALING Q3 - Q4'
  const { missing, sheet, range } = sheetOf(wb, tab)
  if (missing) return { tab, missing: true, rows: [], errors: [], byMonth: {} }
  const blocks = [
    { col: 'B', hasDone: true },
    { col: 'J', hasDone: true },
    { col: 'R', hasDone: true },
    { col: 'Z', hasDone: true },
    { col: 'AH', hasDone: false },
  ]
  const rows = []
  const byMonth = {}
  for (const block of blocks) {
    const base = colIndex(block.col)
    const month = monthFromCell(cellOf(sheet, 0, base))
    const bucket = byMonth[month.key] || { rows: 0, done_post: 0 }
    for (let r = 2; r <= range.e.r; r += 1) {
      const username = normalizeUsername(cellText(cellOf(sheet, r, base)))
      if (!username) continue
      const sow = parseSow(cellText(cellOf(sheet, r, base + 3)))
      const done = block.hasDone ? cellBool(cellOf(sheet, r, base + 5)) : null
      const tanggal = parseDateId(cellOf(sheet, r, base + 4)?.v) || parseDateId(cellText(cellOf(sheet, r, base + 4)))
      rows.push({
        username,
        bulan: month.start,
        tanggal,
        penerima: cellText(cellOf(sheet, r, base + 1)),
        sample_text: cellText(cellOf(sheet, r, base + 2)),
        products: productNames(cellText(cellOf(sheet, r, base + 2))),
        sow: sow.sow,
        sow_qty: sow.sow_qty,
        sow_format: sow.sow_format,
        done_post: done,
        status: done ? 'posted' : 'dealing',
        source: sourceOf(tab, cellAddr(r, base)),
      })
      bucket.rows += 1
      if (done) bucket.done_post += 1
    }
    byMonth[month.key] = bucket
  }
  return { tab, rows, errors: [], skipped: [], byMonth, stats: { rows: rows.length, byMonth } }
}

export function extractSample(wb) {
  const tab = '(ESA) SAMPLE'
  const { missing, sheet, range } = sheetOf(wb, tab)
  if (missing) return { tab, missing: true, rows: [], skipped: [], stats: {} }
  const rows = []
  const skipped = []
  let hpp = 0
  let ongkir = 0
  for (let r = 3; r <= range.e.r; r += 1) {
    const akun = cellText(cellOf(sheet, r, colIndex('C'))).replace(/\r/g, '').trim()
    if (!akun) {
      if (cellOf(sheet, r, colIndex('F'))) skipped.push({ row: r + 1, reason: 'qty tanpa akun' })
      continue
    }
    const hppCell = cellMoney(cellOf(sheet, r, colIndex('G')))
    const ongkirCell = cellMoney(cellOf(sheet, r, colIndex('H')))
    hpp += Number(hppCell.value) || 0
    ongkir += Number(ongkirCell.value) || 0
    const tanggal = parseDateId(cellOf(sheet, r, colIndex('B'))?.v) || parseDateId(cellText(cellOf(sheet, r, colIndex('B'))))
    rows.push({
      tanggal,
      akun_shopee: akun,
      marketplace: cellText(cellOf(sheet, r, colIndex('D'))),
      sku_text: cellText(cellOf(sheet, r, colIndex('E'))),
      products: productNames(cellText(cellOf(sheet, r, colIndex('E')))),
      qty: parseCount(cellText(cellOf(sheet, r, colIndex('F')))) || 1,
      hpp: hppCell.value,
      ongkir: ongkirCell.value,
      source: sourceOf(tab, `C${r + 1}`),
    })
  }
  return { tab, rows, skipped, errors: [], stats: { rows: rows.length, hpp, ongkir } }
}

export function extractLink(wb) {
  const tab = 'LINK Q3 - Q4'
  const { missing, sheet, range } = sheetOf(wb, tab)
  if (missing) return { tab, missing: true, rows: [], byMonth: {}, platforms: {} }
  const blocks = [{ col: 'B' }, { col: 'J' }, { col: 'R' }, { col: 'Z' }]
  const rows = []
  const byMonth = {}
  const platforms = {}
  for (const block of blocks) {
    const base = colIndex(block.col)
    const month = monthFromCell(cellOf(sheet, 0, base))
    const bucket = byMonth[month.key] || { rows: 0 }
    for (let r = 2; r <= range.e.r; r += 1) {
      const username = normalizeUsername(cellText(cellOf(sheet, r, base)))
      if (!username) continue
      const platformRaw = cellText(cellOf(sheet, r, base + 3))
      const platform = normalizePlatform(platformRaw) || platformRaw
      const done = cellBool(cellOf(sheet, r, base + 5))
      const tanggal = parseDateId(cellOf(sheet, r, base + 4)?.v) || parseDateId(cellText(cellOf(sheet, r, base + 4)))
      const link = normalizeVideoLink(cellText(cellOf(sheet, r, base + 1)))
      rows.push({
        username,
        bulan: month.start,
        tanggal_post: tanggal,
        link,
        sample_text: cellText(cellOf(sheet, r, base + 2)),
        products: productNames(cellText(cellOf(sheet, r, base + 2))),
        platform,
        done_post: done == null ? true : done,
        source: sourceOf(tab, cellAddr(r, base)),
      })
      bucket.rows += 1
      if (month.key === 'sep') platforms[platform || platformRaw] = (platforms[platform || platformRaw] || 0) + 1
    }
    byMonth[month.key] = bucket
  }
  return { tab, rows, errors: [], skipped: [], byMonth, platforms, stats: { rows: rows.length, byMonth, sep_platform: platforms } }
}

export function extractDashboard(wb) {
  const tab = 'DASHBOARD'
  const { missing, sheet, range } = sheetOf(wb, tab)
  if (missing) return { tab, missing: true, rows: [], blocks: {} }
  const spec = [
    { col: 'B', platformCol: 'C' },
    { col: 'J', platformCol: 'K' },
    { col: 'R', platformCol: 'S' },
    { col: 'Z', platformCol: 'AA' },
    { col: 'AH', platformCol: 'AI' },
    { col: 'AP', platformCol: 'AQ' },
  ]
  const rows = []
  const blocks = {}
  const errors = []
  for (const block of spec) {
    const base = colIndex(block.col)
    const month = monthFromCell(cellOf(sheet, 0, base))
    const platform = normalizePlatform(cellText(cellOf(sheet, 0, colIndex(block.platformCol)))) || 'facebook'
    const key = `${month.key}_${platform}_${block.col.toLowerCase()}`
    const bucket = { rows: 0, with_view: 0, gmv: 0 }
    for (let r = 2; r <= range.e.r; r += 1) {
      const username = normalizeUsername(cellText(cellOf(sheet, r, base)))
      if (!username) continue
      const link = normalizeVideoLink(cellText(cellOf(sheet, r, base + 1)))
      const viewRaw = cellText(cellOf(sheet, r, base + 3))
      const view = parseCount(viewRaw)
      const gmv = cellMoney(cellOf(sheet, r, base + 4))
      if (gmv.error) errors.push({ row: r + 1, error: gmv.error, source: sourceOf(tab, cellAddr(r, base)) })
      const terjual = parseCount(cellText(cellOf(sheet, r, base + 5)))
      const hasNumbers = (view != null && view > 0) || (gmv.value != null && gmv.value > 0) || (terjual != null && terjual > 0)
      rows.push({
        username,
        link,
        products: productNames(cellText(cellOf(sheet, r, base + 2))),
        view,
        gmv: gmv.value,
        produk_terjual: terjual,
        platform,
        periode_type: 'month',
        periode_start: month.start,
        has_perf: hasNumbers,
        source: sourceOf(tab, cellAddr(r, base)),
      })
      bucket.rows += 1
      if (view != null && view > 0) bucket.with_view += 1
      bucket.gmv += Number(gmv.value) || 0
    }
    blocks[key] = bucket
  }
  return { tab, rows, errors, skipped: [], blocks, stats: { rows: rows.length, blocks } }
}

export function extractTopCreator(wb) {
  const tab = 'DATA TOP CREATOR'
  const { missing, sheet, range } = sheetOf(wb, tab)
  if (missing) return { tab, missing: true, rows: [] }
  const rows = []
  for (let r = 1; r <= range.e.r; r += 1) {
    const names = splitUsernames(cellText(cellOf(sheet, r, colIndex('B'))))
    if (!names.length) continue
    rows.push({
      username: names[0],
      aliases: names.slice(1),
      kontak: cellContact(cellOf(sheet, r, colIndex('C'))),
      channel: cellText(cellOf(sheet, r, colIndex('D'))),
      alamat: cellText(cellOf(sheet, r, colIndex('E'))),
      sample_text: cellText(cellOf(sheet, r, colIndex('F'))),
      is_top_creator: true,
      campaign: 'TOP CREATOR SEEDING',
      source: sourceOf(tab, `B${r + 1}`),
    })
  }
  return { tab, rows, errors: [], skipped: [], stats: { rows: rows.length } }
}

export function extractRate(wb) {
  const tab = 'RATE'
  const { missing, sheet, range } = sheetOf(wb, tab)
  if (missing) return { tab, missing: true, left: [], right: [] }
  const left = []
  const right = []
  for (let r = 2; r <= range.e.r; r += 1) {
    const username = normalizeUsername(cellText(cellOf(sheet, r, colIndex('B'))))
    if (username) {
      left.push({
        username,
        rate: cellMoney(cellOf(sheet, r, colIndex('C'))).value,
        notes: cellText(cellOf(sheet, r, colIndex('D'))),
        take_it: cellBool(cellOf(sheet, r, colIndex('E'))) || false,
        source: sourceOf(tab, `B${r + 1}`),
      })
    }
    const top = normalizeUsername(cellText(cellOf(sheet, r, colIndex('H'))))
    if (top) {
      right.push({
        username: top,
        alamat: cellText(cellOf(sheet, r, colIndex('I'))),
        ulang_tahun: parseDateId(cellOf(sheet, r, colIndex('J'))?.v) || parseDateId(cellText(cellOf(sheet, r, colIndex('J')))),
        is_top_creator: true,
        source: sourceOf(tab, `H${r + 1}`),
      })
    }
  }
  return { tab, left, right, rows: [...left, ...right], errors: [], skipped: [], stats: { left: left.length, right: right.length } }
}

export function extractRecovery(wb) {
  const tab = 'RECOVERY'
  const { missing, sheet, range } = sheetOf(wb, tab)
  if (missing) return { tab, missing: true, recovery: [], trial: [] }
  const recovery = []
  const trial = []
  for (let r = 1; r <= range.e.r; r += 1) {
    const userL = normalizeUsername(cellText(cellOf(sheet, r, colIndex('B'))))
    if (userL) {
      recovery.push({
        username: userL,
        kontak: cellContact(cellOf(sheet, r, colIndex('C'))),
        platform: cellText(cellOf(sheet, r, colIndex('D'))),
        notes: cellText(cellOf(sheet, r, colIndex('E'))),
        jenis: 'recovery',
        source: sourceOf(tab, `B${r + 1}`),
      })
    }
    const userR = normalizeUsername(cellText(cellOf(sheet, r, colIndex('H'))))
    if (userR) {
      trial.push({
        username: userR,
        kontak: cellContact(cellOf(sheet, r, colIndex('I'))),
        checklist: cellBool(cellOf(sheet, r, colIndex('J'))) || false,
        jenis: 'trial_live_q4',
        source: sourceOf(tab, `H${r + 1}`),
      })
    }
  }
  return {
    tab, recovery, trial, rows: [...recovery, ...trial], errors: [], skipped: [],
    stats: { recovery: recovery.length, trial_live: trial.length },
  }
}

export function extractGraphene(wb) {
  const tab = 'GRAPHENE X GD'
  const { missing, sheet, range } = sheetOf(wb, tab)
  if (missing) return { tab, missing: true, rows: [] }
  const rows = []
  const skipped = []
  for (let r = 1; r <= range.e.r; r += 1) {
    const username = normalizeUsername(cellText(cellOf(sheet, r, colIndex('B'))))
    if (!username) {
      if (cellBool(cellOf(sheet, r, colIndex('G'))) === false) skipped.push({ row: r + 1, reason: 'hanya FALSE' })
      continue
    }
    rows.push({
      username,
      kontak: cellContact(cellOf(sheet, r, colIndex('C'))),
      alamat: cellText(cellOf(sheet, r, colIndex('D'))),
      platform: cellText(cellOf(sheet, r, colIndex('E'))),
      sample_text: cellText(cellOf(sheet, r, colIndex('F'))),
      diterima: cellBool(cellOf(sheet, r, colIndex('G'))) || false,
      campaign: 'GRAPHENE X GD',
      source: sourceOf(tab, `B${r + 1}`),
    })
  }
  return { tab, rows, skipped, errors: [], stats: { rows: rows.length } }
}

export function extractBlacklist(wb) {
  const tab = 'BLACKLIST'
  const { missing, sheet, range } = sheetOf(wb, tab)
  if (missing) return { tab, missing: true, rows: [] }
  const rows = []
  for (let r = 1; r <= range.e.r; r += 1) {
    const username = normalizeUsername(cellText(cellOf(sheet, r, colIndex('B'))))
    if (!username) continue
    rows.push({
      username,
      kontak: cellContact(cellOf(sheet, r, colIndex('C'))),
      blacklist_alasan: cellText(cellOf(sheet, r, colIndex('D'))),
      alamat: cellText(cellOf(sheet, r, colIndex('E'))),
      is_blacklist: true,
      source: sourceOf(tab, `B${r + 1}`),
    })
  }
  return { tab, rows, errors: [], skipped: [], stats: { rows: rows.length } }
}

export function extractDataPaid(wb) {
  const tab = 'DATA PAID'
  const { missing, sheet, range } = sheetOf(wb, tab)
  if (missing) return { tab, missing: true, rows: [] }
  const rows = []
  for (let r = 1; r <= range.e.r; r += 1) {
    const username = normalizeUsername(cellText(cellOf(sheet, r, colIndex('B'))))
    if (!username) continue
    const sow = parseSow(cellText(cellOf(sheet, r, colIndex('C'))))
    rows.push({
      username,
      jenis: 'paid',
      sow: sow.sow,
      rate: cellMoney(cellOf(sheet, r, colIndex('D'))).value,
      payment_info: cellText(cellOf(sheet, r, colIndex('E'))),
      shipping_info: cellText(cellOf(sheet, r, colIndex('F'))),
      source: sourceOf(tab, `B${r + 1}`),
    })
  }
  return { tab, rows, errors: [], skipped: [], stats: { rows: rows.length } }
}

function extractWeeklyBlock(sheet, startRow, endRow, weekStarts, bulan, tab, errors, cols = {}) {
  const rows = []
  const userCol = colIndex(cols.username || 'A')
  const statusCol = colIndex(cols.status || 'B')
  const sowCol = colIndex(cols.sow || 'C')
  const rateCol = colIndex(cols.rate || 'D')
  const mouCol = colIndex(cols.mou || 'E')
  const payCol = cols.payment ? colIndex(cols.payment) : null
  for (let r = startRow - 1; r <= endRow - 1; r += 1) {
    const username = normalizeUsername(cellText(cellOf(sheet, r, userCol)))
    if (!username || username === 'username') continue
    const status = cellText(cellOf(sheet, r, statusCol))
    const sow = cellText(cellOf(sheet, r, sowCol))
    const rate = cellMoney(cellOf(sheet, r, rateCol))
    const mou = cellText(cellOf(sheet, r, mouCol))
    const payment = payCol == null ? '' : cellText(cellOf(sheet, r, payCol))
    weekStarts.forEach((letter, index) => {
      const base = colIndex(letter)
      const gmv = cellMoney(cellOf(sheet, r, base))
      const komisi = cellMoney(cellOf(sheet, r, base + 1))
      if (komisi.error) errors.push({ row: r + 1, col: letter, error: komisi.error, username })
      const item = parseCount(cellText(cellOf(sheet, r, base + 2)))
      const video = parseCount(cellText(cellOf(sheet, r, base + 3)))
      const roiSheet = cellMoney(cellOf(sheet, r, base + 4)).value
      const has = gmv.value != null || komisi.value != null || item != null || video != null
      if (!has) return
      rows.push({
        username,
        status,
        sow,
        ratecard: rate.value,
        mou_file: mou,
        payment_info: payment,
        bulan,
        minggu_ke: index + 1,
        gmv: gmv.value || 0,
        komisi: komisi.error ? null : (komisi.value || 0),
        item_sold: item || 0,
        video: video || 0,
        roi_sheet: roiSheet,
        source: sourceOf(tab, `${cellAddr(r, userCol)}:W${index + 1}`),
      })
    })
  }
  return rows
}

export function extractKontrak(wb) {
  const tab = 'KONTRAK'
  const { missing, sheet } = sheetOf(wb, tab)
  if (missing) return { tab, missing: true, rows: [], errors: [], deals: [] }
  const errors = []
  const cols = { username: 'A', status: 'B', sow: 'C', rate: 'D', mou: 'E', payment: 'F' }
  const sept = extractWeeklyBlock(sheet, 10, 12, ['G', 'L', 'Q', 'V'], '2026-09-01', tab, errors, cols)
  const okt = extractWeeklyBlock(sheet, 18, 20, ['G', 'L', 'Q', 'V'], '2026-10-01', tab, errors, cols)
  const rows = [...sept, ...okt].map((row) => ({ ...row, jenis: 'kontrak' }))
  const septGmv = sept.filter((row) => row.minggu_ke <= 4).reduce((sum, row) => sum + (Number(row.gmv) || 0), 0)
  const aa13 = cellMoney(cellOf(sheet, 12, colIndex('AA')))
  return {
    tab, rows, errors, skipped: [{ reason: 'skip draft baris 1–6' }, { reason: 'skip total baris 13 & 21' }],
    stats: { rows: rows.length, sept_gmv_total: septGmv, aa13: aa13.value },
  }
}

export function extractPaidGmv(wb) {
  const tab = 'PAID GMV'
  const { missing, sheet } = sheetOf(wb, tab)
  if (missing) return { tab, missing: true, rows: [], weeks: {} }
  const errors = []
  const cols = { username: 'B', status: 'C', sow: 'D', rate: 'E', mou: 'E' }
  const okt = extractWeeklyBlock(sheet, 3, 4, ['F', 'K', 'P', 'U', 'Z'], '2026-10-01', tab, errors, cols)
  const nov = extractWeeklyBlock(sheet, 11, 12, ['F', 'K', 'P', 'U', 'Z'], '2026-11-01', tab, errors, cols)
  const rows = [...okt, ...nov]
  const weeks = {}
  for (const row of okt) {
    const key = `okt_w${row.minggu_ke}`
    weeks[key] = (weeks[key] || 0) + (Number(row.gmv) || 0)
  }
  return {
    tab, rows, errors, skipped: [{ reason: 'skip total baris 6 dan kolom AF–AJ' }],
    stats: { rows: rows.length, ...weeks },
  }
}

export function extractPaidCon(wb) {
  const tab = 'PAID CON'
  const { missing, sheet, range } = sheetOf(wb, tab)
  if (missing) return { tab, missing: true, rows: [] }
  const rows = []
  for (let r = 2; r <= range.e.r; r += 1) {
    const username = normalizeUsername(cellText(cellOf(sheet, r, colIndex('B'))))
    if (!username) continue
    const periode = cellText(cellOf(sheet, r, colIndex('U')))
    const months = parsePaidConMonths(periode)
    rows.push({
      username,
      periode_label: periode,
      bulan_1: months[0],
      bulan_2: months[1],
      gmv_bulan_1: cellMoney(cellOf(sheet, r, colIndex('C'))).value,
      gmv_bulan_2: cellMoney(cellOf(sheet, r, colIndex('D'))).value,
      total_content: parseCount(cellText(cellOf(sheet, r, colIndex('H')))),
      drive_sales: parseCount(cellText(cellOf(sheet, r, colIndex('I')))),
      sheet_snapshot: {
        total_gmv: cellMoney(cellOf(sheet, r, colIndex('E'))).value,
        growth: cellOf(sheet, r, colIndex('F'))?.v ?? null,
        stability: cellOf(sheet, r, colIndex('G'))?.v ?? null,
        productive: cellOf(sheet, r, colIndex('J'))?.v ?? null,
        pass_gmv: cellText(cellOf(sheet, r, colIndex('L'))),
        pass_productive: cellText(cellOf(sheet, r, colIndex('M'))),
        pass_stability: cellText(cellOf(sheet, r, colIndex('N'))),
        total_pass: cellOf(sheet, r, colIndex('O'))?.v ?? null,
        final_status: cellText(cellOf(sheet, r, colIndex('P'))),
        level: cellText(cellOf(sheet, r, colIndex('Q'))),
        notes: cellText(cellOf(sheet, r, colIndex('T'))),
      },
      source: sourceOf(tab, `B${r + 1}`),
    })
  }
  return { tab, rows, errors: [], skipped: [], stats: { rows: rows.length } }
}

function parsePaidConMonths(label) {
  const map = {
    januari: '01', februari: '02', maret: '03', april: '04', mei: '05', juni: '06',
    juli: '07', agustus: '08', september: '09', oktober: '10', november: '11', desember: '12',
  }
  const text = String(label || '').toLowerCase()
  const year = (text.match(/20\d{2}/) || ['2026'])[0]
  const names = Object.keys(map).filter((name) => text.includes(name))
  const months = names.map((name) => `${year}-${map[name]}-01`)
  if (months.length >= 2) return months.slice(0, 2)
  if (months.length === 1) return [months[0], months[0]]
  return ['2026-06-01', '2026-07-01']
}

export function extractSpending(wb) {
  const tab = 'SPENDING'
  const { missing, sheet, range } = sheetOf(wb, tab)
  if (missing) return { tab, missing: true, rows: [] }
  const rows = []
  let nominal = 0
  let fee = 0
  let campaign = 0
  for (let r = 1; r <= range.e.r; r += 1) {
    const ket = cellText(cellOf(sheet, r, colIndex('E')))
    const kat = cellText(cellOf(sheet, r, colIndex('D')))
    if (!kat && !ket) continue
    const nom = cellMoney(cellOf(sheet, r, colIndex('G')))
    nominal += Number(nom.value) || 0
    if (/partnership|fee/i.test(kat)) fee += 1
    if (/campaign/i.test(kat)) campaign += 1
    const tanggal = parseDateId(cellOf(sheet, r, colIndex('C'))?.v) || parseDateId(cellText(cellOf(sheet, r, colIndex('C'))))
    const mention = (ket.match(/@([a-z0-9._]+)/i) || [])[1]
    rows.push({
      bulan_label: cellText(cellOf(sheet, r, colIndex('B'))),
      tanggal,
      bulan: tanggal ? `${tanggal.slice(0, 7)}-01` : null,
      kategori: kat,
      keterangan: ket,
      rek_tujuan: cellText(cellOf(sheet, r, colIndex('F'))),
      nominal: nom.value,
      konfirmasi: cellBool(cellOf(sheet, r, colIndex('H'))) || false,
      username: mention ? normalizeUsername(mention) : '',
      source: sourceOf(tab, `C${r + 1}`),
    })
  }
  return { tab, rows, errors: [], skipped: [], stats: { rows: rows.length, nominal, fee, campaign } }
}

export function extractMcn(wb) {
  const tab = 'MCN'
  const { missing, sheet, range } = sheetOf(wb, tab)
  if (missing) return { tab, missing: true, rows: [] }
  const rows = []
  const progress = {}
  for (let r = 1; r <= range.e.r; r += 1) {
    const nama = cellText(cellOf(sheet, r, colIndex('B'))).replace(/\r/g, '').trim()
    if (!nama) continue
    const prog = normProgress(cellText(cellOf(sheet, r, colIndex('E'))))
    progress[prog] = (progress[prog] || 0) + 1
    rows.push({
      tipe: 'mcn',
      nama,
      kontak: cellText(cellOf(sheet, r, colIndex('C'))),
      pic: cellText(cellOf(sheet, r, colIndex('D'))),
      progress: prog,
      platform: cellText(cellOf(sheet, r, colIndex('F'))),
      paid_barter: cellText(cellOf(sheet, r, colIndex('G'))),
      date_deal: parseDateId(cellOf(sheet, r, colIndex('H'))?.v) || parseDateId(cellText(cellOf(sheet, r, colIndex('H')))),
      sku_text: cellText(cellOf(sheet, r, colIndex('I'))),
      link: cellText(cellOf(sheet, r, colIndex('J'))),
      room_campaign: cellText(cellOf(sheet, r, colIndex('K'))),
      notes: cellText(cellOf(sheet, r, colIndex('L'))),
      source: sourceOf(tab, `B${r + 1}`),
    })
  }
  return { tab, rows, errors: [], skipped: [], stats: { rows: rows.length, progress } }
}

export function extractClipper(wb) {
  const tab = 'CLIPPER'
  const { missing, sheet, range } = sheetOf(wb, tab)
  if (missing) return { tab, missing: true, rows: [] }
  const rows = []
  const progress = {}
  for (let r = 1; r <= range.e.r; r += 1) {
    const nama = cellText(cellOf(sheet, r, colIndex('B'))).replace(/\r/g, '').trim()
    if (!nama) continue
    const prog = normProgress(cellText(cellOf(sheet, r, colIndex('F'))))
    progress[prog] = (progress[prog] || 0) + 1
    rows.push({
      tipe: 'clipper',
      nama,
      kontak: cellText(cellOf(sheet, r, colIndex('C'))),
      pic: cellText(cellOf(sheet, r, colIndex('C'))),
      pricelist: cellText(cellOf(sheet, r, colIndex('D'))),
      notes: cellText(cellOf(sheet, r, colIndex('E'))),
      progress: prog,
      source: sourceOf(tab, `B${r + 1}`),
    })
  }
  return { tab, rows, errors: [], skipped: [], stats: { rows: rows.length, progress } }
}

export function extractFormat(wb) {
  const tab = 'FORMAT'
  const { missing, sheet, range } = sheetOf(wb, tab)
  if (missing) return { tab, missing: true, templates: [], links: [], schedule: [] }
  const templates = []
  const links = []
  const schedule = []
  let mode = 'template'
  let hari = ''
  let jamCol = 0
  let actCol = 1
  for (let r = 0; r <= Math.min(range.e.r, 80); r += 1) {
    const a = cellText(cellOf(sheet, r, 0)).trim()
    const b = cellText(cellOf(sheet, r, 1)).trim()
    const d = cellText(cellOf(sheet, r, 3)).trim()
    const e = cellText(cellOf(sheet, r, 4)).trim()
    const dayNames = ['SENIN', 'SELASA', 'RABU', 'KAMIS', 'JUMAT', 'JUMAT', 'SABTU']
    if (dayNames.includes(a.toUpperCase())) {
      mode = 'jadwal'
      hari = a
      jamCol = 0
      actCol = 1
      continue
    }
    if (dayNames.includes(d.toUpperCase())) {
      mode = 'jadwal'
      hari = d
      jamCol = 3
      actCol = 4
      continue
    }
    if (a === 'Details') {
      mode = 'links'
      continue
    }
    if (mode === 'template' && a && b && a !== 'Konteks') {
      templates.push({ konteks: a, teks: b, source: sourceOf(tab, `A${r + 1}`) })
    } else if (mode === 'links' && a && b && a !== 'Details') {
      links.push({ judul: a, url: b, source: sourceOf(tab, `A${r + 1}`) })
    } else if (mode === 'jadwal') {
      const jam = cellText(cellOf(sheet, r, jamCol)).trim()
      const aktivitas = cellText(cellOf(sheet, r, actCol)).trim()
      if (jam && aktivitas && jam !== 'Waktu') {
        schedule.push({ hari, jam, aktivitas, source: sourceOf(tab, `${cellAddr(r, jamCol)}`) })
      }
      const jam2 = cellText(cellOf(sheet, r, 3)).trim()
      const act2 = cellText(cellOf(sheet, r, 4)).trim()
      if (jamCol === 0 && jam2 && act2 && jam2 !== 'Waktu' && !dayNames.includes(jam2.toUpperCase())) {
        const hariKanan = hari === 'SENIN' ? 'KAMIS' : hari
        schedule.push({ hari: hariKanan, jam: jam2, aktivitas: act2, source: sourceOf(tab, `D${r + 1}`) })
      }
    }
  }
  return {
    tab, templates, links, schedule, rows: [...templates, ...links, ...schedule],
    errors: [], skipped: [],
    stats: { templates: templates.length, links: links.length, schedule: schedule.length },
  }
}

export function extractAll(wb) {
  return {
    ESA_REACH_OUT: extractEsaReachOut(wb),
    REACH_OUT_Q3Q4: extractReachOutQ3(wb),
    DEALING_Q3Q4: extractDealing(wb),
    ESA_SAMPLE: extractSample(wb),
    LINK_Q3Q4: extractLink(wb),
    DASHBOARD: extractDashboard(wb),
    TOP_CREATOR: extractTopCreator(wb),
    RATE: extractRate(wb),
    RECOVERY: extractRecovery(wb),
    GRAPHENE: extractGraphene(wb),
    BLACKLIST: extractBlacklist(wb),
    DATA_PAID: extractDataPaid(wb),
    KONTRAK: extractKontrak(wb),
    PAID_GMV: extractPaidGmv(wb),
    PAID_CON: extractPaidCon(wb),
    SPENDING: extractSpending(wb),
    MCN: extractMcn(wb),
    CLIPPER: extractClipper(wb),
    FORMAT: extractFormat(wb),
  }
}

function cmp(got, want) {
  if (want == null) return { ok: true, got, want }
  if (typeof want === 'number') {
    const close = Math.abs(Number(got) - want) < 1
    return { ok: close, got, want }
  }
  return { ok: got === want, got, want }
}

export function compareBaselines(extracted) {
  const lines = []
  const diffs = []
  function check(label, got, want) {
    const result = cmp(got, want)
    const row = { label, ...result }
    lines.push(row)
    if (!result.ok) diffs.push(row)
  }
  const esa = extracted.ESA_REACH_OUT
  const b1 = BASELINES.ESA_REACH_OUT
  check('(ESA) REACH OUT baris', esa.stats.rows, b1.rows)
  for (const [kat, n] of Object.entries(b1.kategori)) check(`  kategori ${kat}`, esa.kategori[kat] || 0, n)
  const q = extracted.REACH_OUT_Q3Q4.byMonth || {}
  const b2 = BASELINES.REACH_OUT_Q3Q4
  check('REACH OUT Agu', q.agu?.rows || 0, b2.agu)
  check('REACH OUT Sep', q.sep?.rows || 0, b2.sep)
  check('REACH OUT Okt', q.okt?.rows || 0, b2.okt)
  check('REACH OUT Nov', q.nov?.rows || 0, b2.nov)
  check('REACH OUT Des', q.des?.rows || 0, b2.des)
  check('REACH OUT Agu reach', q.agu?.reach || 0, b2.agu_reach)
  check('REACH OUT Agu dealing', q.agu?.dealing || 0, b2.agu_dealing)
  const d = extracted.DEALING_Q3Q4.byMonth || {}
  const b3 = BASELINES.DEALING_Q3Q4
  check('DEALING Agu', d.agu?.rows || 0, b3.agu)
  check('DEALING Sep', d.sep?.rows || 0, b3.sep)
  check('DEALING Okt', d.okt?.rows || 0, b3.okt)
  check('DEALING Nov', d.nov?.rows || 0, b3.nov)
  check('DEALING Des', d.des?.rows || 0, b3.des)
  check('DEALING done Agu', d.agu?.done_post || 0, b3.done_post.agu)
  check('DEALING done Sep', d.sep?.done_post || 0, b3.done_post.sep)
  check('DEALING done Okt', d.okt?.done_post || 0, b3.done_post.okt)
  check('DEALING done Nov', d.nov?.done_post || 0, b3.done_post.nov)
  const link = extracted.LINK_Q3Q4
  const b4 = BASELINES.LINK_Q3Q4
  check('LINK Sep', link.byMonth?.sep?.rows || 0, b4.sep)
  check('LINK Okt', link.byMonth?.okt?.rows || 0, b4.okt)
  check('LINK Nov', link.byMonth?.nov?.rows || 0, b4.nov)
  check('LINK Des', link.byMonth?.des?.rows || 0, b4.des)
  check('LINK Sep shopee_video', link.platforms?.shopee_video || 0, b4.sep_platform.shopee_video)
  check('LINK Sep shopee_live', link.platforms?.shopee_live || 0, b4.sep_platform.shopee_live)
  check('LINK Sep facebook', link.platforms?.facebook || 0, b4.sep_platform.facebook)
  check('LINK Sep instagram', link.platforms?.instagram || 0, b4.sep_platform.instagram)
  check('LINK Sep twitter', link.platforms?.twitter || 0, b4.sep_platform.twitter)
  const dash = extracted.DASHBOARD.blocks || {}
  const b5 = BASELINES.DASHBOARD
  check('DASHBOARD Agu FB', dash.agu_facebook_b?.rows || 0, b5.agu_fb)
  check('DASHBOARD Agu FB view', dash.agu_facebook_b?.with_view || 0, b5.agu_fb_with_view)
  check('DASHBOARD Agu IG', dash.agu_instagram_j?.rows || 0, b5.agu_ig)
  check('DASHBOARD Sep FB AP', dash.sep_facebook_ap?.rows || 0, b5.sep_fb)
  check('DASHBOARD GMV Agu FB', Math.round(dash.agu_facebook_b?.gmv || 0), b5.gmv_agu_fb)
  check('DASHBOARD GMV Agu IG', Math.round(dash.agu_instagram_j?.gmv || 0), b5.gmv_agu_ig)
  const sam = extracted.ESA_SAMPLE.stats
  check('SAMPLE baris', sam.rows, BASELINES.ESA_SAMPLE.rows)
  check('SAMPLE HPP', Math.round(sam.hpp || 0), BASELINES.ESA_SAMPLE.hpp)
  check('SAMPLE Ongkir', Math.round(sam.ongkir || 0), BASELINES.ESA_SAMPLE.ongkir)
  const sp = extracted.SPENDING.stats
  check('SPENDING baris', sp.rows, BASELINES.SPENDING.rows)
  check('SPENDING nominal', Math.round(sp.nominal || 0), BASELINES.SPENDING.nominal)
  check('SPENDING fee', sp.fee, BASELINES.SPENDING.fee)
  check('SPENDING campaign', sp.campaign, BASELINES.SPENDING.campaign)
  const pg = extracted.PAID_GMV.stats
  check('PAID GMV Okt W1', Math.round(pg.okt_w1 || 0), BASELINES.PAID_GMV.okt_w1)
  check('PAID GMV Okt W2', Math.round(pg.okt_w2 || 0), BASELINES.PAID_GMV.okt_w2)
  check('PAID GMV Okt W3', Math.round(pg.okt_w3 || 0), BASELINES.PAID_GMV.okt_w3)
  check('PAID GMV Okt W4', Math.round(pg.okt_w4 || 0), BASELINES.PAID_GMV.okt_w4)
  check('KONTRAK AA13 (sel total sheet)', Math.round(extracted.KONTRAK.stats.aa13 || 0), BASELINES.KONTRAK.sept_gmv_total)
  check('PAID CON baris', extracted.PAID_CON.stats.rows, BASELINES.PAID_CON.rows)
  check('RECOVERY', extracted.RECOVERY.stats.recovery, BASELINES.RECOVERY.recovery)
  check('TRIAL LIVE', extracted.RECOVERY.stats.trial_live, BASELINES.RECOVERY.trial_live)
  const mcn = extracted.MCN
  check('MCN baris', mcn.stats.rows, BASELINES.MCN.rows)
  check('MCN Deal', mcn.stats.progress?.Deal || 0, BASELINES.MCN.deal)
  check('MCN Hold', mcn.stats.progress?.Hold || 0, BASELINES.MCN.hold)
  check('MCN Denied', mcn.stats.progress?.Denied || 0, BASELINES.MCN.denied)
  const cl = extracted.CLIPPER
  check('CLIPPER baris', cl.stats.rows, BASELINES.CLIPPER.rows)
  check('CLIPPER Deal', cl.stats.progress?.Deal || 0, BASELINES.CLIPPER.deal)
  check('CLIPPER Hold', cl.stats.progress?.Hold || 0, BASELINES.CLIPPER.hold)
  check('CLIPPER Denied', cl.stats.progress?.Denied || 0, BASELINES.CLIPPER.denied)
  check('CLIPPER No Reply', cl.stats.progress?.['No Reply'] || 0, BASELINES.CLIPPER.no_reply)
  check('TOP CREATOR', extracted.TOP_CREATOR.stats.rows, 9)
  check('GRAPHENE', extracted.GRAPHENE.stats.rows, 10)
  check('DATA PAID', extracted.DATA_PAID.stats.rows, 2)
  check('BLACKLIST', extracted.BLACKLIST.stats.rows, 1)
  check('RATE kiri', extracted.RATE.stats.left, 2)
  check('RATE kanan', extracted.RATE.stats.right, 1)
  return { lines, diffs }
}
