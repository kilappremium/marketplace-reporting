#!/usr/bin/env node
/**
 * Dry-run / apply migrasi TRACKER KILAP SHOPEE → kilap_affiliate.
 *   node scripts/migrate-affiliate.mjs --file /path/to.xlsx
 *   node scripts/migrate-affiliate.mjs --file /path/to.xlsx --apply
 */
import fs from 'node:fs'
import path from 'node:path'
import XLSX from 'xlsx'
import { BASELINES, KNOWN_ISSUES, TAB_MAP } from './migration-map.js'
import {
  isAmbiguousMoney,
  normalizeContact,
  normalizePlatform,
  normalizeUsername,
  parseDateId,
  parseMoneyField,
  parseSow,
  splitUsernames,
} from '../lib/affiliate-shopee/parse.js'

const args = process.argv.slice(2)
const fileArg = args[args.indexOf('--file') + 1]
const apply = args.includes('--apply')
const file = fileArg && !fileArg.startsWith('--')
  ? fileArg
  : path.join(process.cwd(), 'data', 'TRACKER KILAP SHOPEE - SUSI.xlsx')

function colIndex(letter) {
  let n = 0
  for (const ch of String(letter)) n = n * 26 + (ch.toUpperCase().charCodeAt(0) - 64)
  return n - 1
}

function shiftCol(letter, offset) {
  return colIndex(letter) + offset
}

function cellOf(sheet, r, c) {
  const addr = XLSX.utils.encode_cell({ r, c })
  return sheet[addr] || null
}

function cellText(cell) {
  if (!cell) return ''
  if (cell.f) return `=${String(cell.f).replace(/^=/, '')}`
  if (cell.w != null) return String(cell.w)
  if (cell.v == null) return ''
  return String(cell.v)
}

function cellContact(cell) {
  if (!cell) return ''
  if (cell.f) return normalizeContact(`=${cell.f}`)
  return normalizeContact(cellText(cell))
}

function moneyOf(cell) {
  const raw = cellText(cell)
  if (isAmbiguousMoney(raw)) return { value: null, error: `Angka tidak valid: ${raw}` }
  return parseMoneyField(raw)
}

function sheetRows(wb, name) {
  const sheet = wb.Sheets[name]
  if (!sheet) return { missing: true, sheet: null, range: null }
  const ref = sheet['!ref']
  const range = XLSX.utils.decode_range(ref || 'A1')
  return { missing: false, sheet, range }
}

function extractEsaReachOut(wb) {
  const spec = TAB_MAP.ESA_REACH_OUT
  const { missing, sheet, range } = sheetRows(wb, spec.sheet)
  if (missing) return { tab: spec.sheet, missing: true, rows: [], errors: [] }
  const rows = []
  const errors = []
  const kategori = {}
  for (let r = spec.startRow - 1; r <= range.e.r; r += 1) {
    const username = normalizeUsername(cellText(cellOf(sheet, r, colIndex('C'))))
    if (!username) continue
    const tanggal = parseDateId(cellText(cellOf(sheet, r, colIndex('B'))))
    const kat = cellText(cellOf(sheet, r, colIndex('E'))).trim()
    kategori[kat] = (kategori[kat] || 0) + 1
    rows.push({
      tanggal,
      username,
      kontak: cellContact(cellOf(sheet, r, colIndex('D'))),
      kategori: kat,
      program: 'ESA',
      source: `migrasi:${spec.sheet}!C${r + 1}`,
    })
  }
  return { tab: spec.sheet, rows, errors, kategori }
}

function extractGenericCount(wb, sheetName, startRow, col) {
  const { missing, sheet, range } = sheetRows(wb, sheetName)
  if (missing) return { missing: true, rows: 0 }
  let n = 0
  for (let r = startRow - 1; r <= range.e.r; r += 1) {
    if (cellText(cellOf(sheet, r, colIndex(col))).trim()) n += 1
  }
  return { missing: false, rows: n }
}

function reportLine(ok, label, got, want) {
  const match = want == null || got === want
  return `${ok && match ? 'OK' : 'DIFF'}  ${label}: ${got}${want == null ? '' : ` (baseline ${want})`}`
}

function main() {
  console.log(apply ? 'APPLY' : 'DRY-RUN', file)
  if (!fs.existsSync(file)) {
    console.error('File xlsx tidak ditemukan. Kirim --file path.xlsx')
    console.error('Baseline 8.4 (harus sama setelah ekstrak):')
    console.log(JSON.stringify(BASELINES, null, 2))
    process.exit(1)
  }
  const wb = XLSX.readFile(file, { cellFormula: true, cellDates: true })
  console.log('Sheets:', wb.SheetNames.join(' | '))
  const esa = extractEsaReachOut(wb)
  const lines = []
  if (!esa.missing) {
    lines.push(reportLine(true, '(ESA) REACH OUT baris', esa.rows.length, BASELINES.ESA_REACH_OUT.rows))
    for (const [kat, n] of Object.entries(BASELINES.ESA_REACH_OUT.kategori)) {
      lines.push(reportLine(true, `  kategori ${kat}`, esa.kategori[kat] || 0, n))
    }
  } else {
    lines.push('SKIP  (ESA) REACH OUT — tab tidak ada di file ini')
  }
  for (const [key, spec] of Object.entries(TAB_MAP)) {
    if (key === 'ESA_REACH_OUT') continue
    const found = wb.SheetNames.includes(spec.sheet)
    lines.push(found ? `OK    tab ${spec.sheet}` : `MISS  tab ${spec.sheet}`)
  }
  console.log(lines.join('\n'))
  console.log('\nMasalah data yang wajib ditangani:')
  for (const item of KNOWN_ISSUES) console.log(' -', item)
  if (apply) {
    console.log('\n--apply belum menulis DB di langkah ini. Jalankan lagi setelah dry-run angka 8.4 cocok.')
  }
}

main()
