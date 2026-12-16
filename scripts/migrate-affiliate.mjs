#!/usr/bin/env node
/**
 * Dry-run / apply migrasi TRACKER KILAP SHOPEE → kilap_affiliate.
 *   node scripts/migrate-affiliate.mjs --file /path/to.xlsx
 *   node scripts/migrate-affiliate.mjs --file /path/to.xlsx --apply
 */
import fs from 'node:fs'
import path from 'node:path'
import { KNOWN_ISSUES } from './migration-map.js'
import { compareBaselines, extractAll, readWorkbook } from './affiliate-xlsx.mjs'

const args = process.argv.slice(2)
const fileArg = args.includes('--file') ? args[args.indexOf('--file') + 1] : ''
const apply = args.includes('--apply')
const file = fileArg && !fileArg.startsWith('--')
  ? fileArg
  : '/root/.cursor/projects/root/uploads/TRACKER_KILAP_SHOPEE_-_SUSI__1__1b7c.xlsx'

function loadEnv() {
  for (const candidate of ['.env.production', '.env']) {
    const full = path.resolve(process.cwd(), candidate)
    if (!fs.existsSync(full)) continue
    for (const line of fs.readFileSync(full, 'utf8').split('\n')) {
      const match = line.match(/^([A-Z0-9_]+)=(.*)$/)
      if (match && !process.env[match[1]]) process.env[match[1]] = match[2]
    }
  }
}

function printCompare(extracted) {
  const { lines, diffs } = compareBaselines(extracted)
  for (const row of lines) {
    const mark = row.ok ? 'OK  ' : 'DIFF'
    console.log(`${mark}  ${row.label}: ${row.got}${row.want == null ? '' : ` (baseline ${row.want})`}`)
  }
  const errors = []
  for (const [key, pack] of Object.entries(extracted)) {
    for (const err of pack.errors || []) errors.push({ tab: key, ...err })
  }
  if (errors.length) {
    console.log('\nError data:')
    for (const err of errors) console.log(' -', err.tab, err.username || '', err.error || err.reason, err.source || '')
  }
  console.log('\nMasalah yang sudah ditangani:')
  for (const item of KNOWN_ISSUES) console.log(' -', item)
  return diffs
}

function writeReport(extracted, diffs, applied) {
  const lines = ['# Laporan migrasi Affiliate Shopee', '', `File: TRACKER KILAP SHOPEE - SUSI (xlsx). Apply: ${applied ? 'ya' : 'dry-run'}.`, '']
  lines.push('## Baseline 8.4')
  const { lines: cmp } = compareBaselines(extracted)
  for (const row of cmp) {
    lines.push(`- ${row.ok ? 'OK' : 'DIFF'} ${row.label}: ${row.got}${row.want == null ? '' : ` (harus ${row.want})`}`)
  }
  lines.push('', '## Skip / error')
  for (const [key, pack] of Object.entries(extracted)) {
    for (const skip of pack.skipped || []) lines.push(`- ${key}: ${skip.reason}${skip.row ? ` (baris ${skip.row})` : ''}`)
    for (const err of pack.errors || []) lines.push(`- ${key}: ${err.error || ''} ${err.username || ''} ${err.source || ''}`)
  }
  if (diffs.length) {
    lines.push('', '## Selisih vs baseline')
    for (const row of diffs) lines.push(`- ${row.label}: dapat ${row.got}, baseline ${row.want}`)
  }
  const out = path.resolve(process.cwd(), 'migration_report.md')
  fs.writeFileSync(out, `${lines.join('\n')}\n`)
  console.log('\nTulis', out)
}

async function applyAll(extracted) {
  loadEnv()
  const { applyMigration } = await import('./affiliate-apply.mjs')
  return applyMigration(extracted)
}

async function main() {
  console.log(apply ? 'APPLY' : 'DRY-RUN', file)
  if (!fs.existsSync(file)) {
    console.error('File xlsx tidak ditemukan.')
    process.exit(1)
  }
  const wb = readWorkbook(file)
  console.log('Sheets:', wb.SheetNames.join(' | '))
  const extracted = extractAll(wb)
  const diffs = printCompare(extracted)
  writeReport(extracted, diffs, false)
  if (!apply) {
    if (diffs.length) console.log(`\n${diffs.length} selisih vs baseline — cek migration_report.md`)
    else console.log('\nBaseline 8.4 cocok. Jalankan --apply untuk menulis DB.')
    return
  }
  const result = await applyAll(extracted)
  console.log('\nDB:', result)
  writeReport(extracted, diffs, true)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
