import { readFileSync } from 'fs'
import { randomUUID } from 'crypto'
import { SUSI_FIELDS, SUSI_PAGE_SIZE, SUSI_SHEETS, SUSI_STATUSES, SUSI_TABLE_COLUMNS } from './constants.js'
import { susiExcelPath } from './excelPath.js'
import { parseSusiWorkbook } from './parseExcel.js'
import { computePaidCon, parseAmount } from './paidCon.js'
import { countRows, deleteRow, insertRow, listRows, replaceAllRows, replaceSheetRows, updateRow, uploadSourceExcel } from './store.js'
import { exportFilename, fileDownload, workbookBuffer } from '../exportWorkbook.js'

const EXCEL_PATH = susiExcelPath()

function badRequest(message) {
  const err = new Error(message)
  err.status = 400
  return err
}

function trimText(value) {
  return String(value || '').trim()
}

export function publicRow(row) {
  const fields = row.fields && typeof row.fields === 'object' ? row.fields : {}
  return {
    id: row.id,
    sheet: row.sheet,
    periode: row.periode || fields.periode || '',
    sort_no: Number(row.sort_no) || 0,
    username: row.username || fields.username || fields.mcn || fields.agensi || fields.konteks || fields.indikator || '',
    status: row.status || fields.status || '',
    ...fields,
    username: row.username || fields.username || fields.mcn || fields.agensi || fields.konteks || fields.indikator || '',
    status: row.status || fields.status || '',
    created_at: row.created_at,
    updated_at: row.updated_at,
    created_by_email: row.created_by_email || '',
    updated_by_email: row.updated_by_email || '',
  }
}

export function validateSusiFields(sheet, input = {}) {
  const spec = SUSI_SHEETS.find((row) => row.id === sheet)
  if (!spec) throw badRequest('Sheet tracker tidak valid.')
  const schema = SUSI_FIELDS[sheet] || []
  const fields = {}
  for (const field of schema) {
    let value = input[field.key]
    if (field.type === 'computed') {
      continue
    }
    if (field.type === 'bool') {
      if (value === true || value === 'true' || value === '1' || value === 'on') value = true
      else if (value === false || value === 'false' || value === '0') value = false
      else value = false
    } else if (field.type === 'number') {
      const raw = trimText(value)
      if (raw === '') {
        value = ''
      } else {
        const n = parseAmount(raw)
        value = Number.isFinite(n) ? n : ''
      }
    } else {
      value = trimText(value)
    }
    if (field.required && (value === '' || value == null)) {
      throw badRequest(`${field.label} wajib diisi.`)
    }
    if (field.type === 'status' && value) {
      const allowed = SUSI_STATUSES[sheet]
      if (allowed?.length && !allowed.includes(value)) {
        throw badRequest(`Status harus salah satu: ${allowed.join(', ')}.`)
      }
    }
    fields[field.key] = value
  }
  if (sheet === 'paid_con') {
    const computed = computePaidCon(fields)
    Object.assign(fields, computed)
    fields.notes = computed.notes
    fields.username = trimText(fields.username)
    fields.month = trimText(fields.month)
  }
  const username = trimText(fields.username || fields.mcn || fields.agensi)
  return {
    sheet,
    periode: trimText(fields.periode || fields.month || input.periode),
    sort_no: Number(input.sort_no) || 0,
    username,
    status: trimText(fields.status),
    fields,
  }
}

const ALLOWED_SHEETS = new Set(SUSI_SHEETS.map((row) => row.id))

function requireSheet(sheet) {
  const id = trimText(sheet) || 'reach_out'
  if (!ALLOWED_SHEETS.has(id)) throw badRequest('Tracker hanya MCN, Clipper, Reach Out, dan Paid Consideration.')
  return id
}

function excelSortNo(row) {
  const n = Number(row.sort_no)
  if (Number.isFinite(n) && n > 0) return n
  const parts = String(row.excel_key || '').split('|')
  const fromKey = Number(parts[row.sheet === 'reach_out' ? 2 : 1])
  if (Number.isFinite(fromKey) && fromKey > 0 && fromKey < 100000) return fromKey
  return Number.MAX_SAFE_INTEGER
}

function filterRows(all, params) {
  const sheet = requireSheet(params.sheet)
  const q = trimText(params.q).toLowerCase()
  const status = trimText(params.status)
  const periode = trimText(params.periode)
  return all.filter((row) => {
    if (row.sheet !== sheet) return false
    if (status && String(row.status || '') !== status) return false
    if (periode && String(row.periode || '') !== periode) return false
    if (!q) return true
    return JSON.stringify(publicRow(row)).toLowerCase().includes(q)
  }).sort((a, b) => {
    if (sheet === 'paid_con') return excelSortNo(a) - excelSortNo(b)
    const periodeCmp = String(a.periode || '').localeCompare(String(b.periode || ''))
    if (periodeCmp) return periodeCmp
    return excelSortNo(a) - excelSortNo(b)
  })
}

function countsFor(rows) {
  const counts = {}
  for (const row of rows) {
    const key = row.status || '(kosong)'
    counts[key] = (counts[key] || 0) + 1
  }
  return counts
}

function paidConNeedsRefresh(rows) {
  if (!rows.length) return true
  return rows.some((row) => (
    String(row.username || '').includes('\r')
    || ['PASS', 'FAIL'].includes(String(row.fields?.gmv_stability_score || ''))
    || row.fields?.gmv_month_1 == null
  ))
}

export async function importSusiSheet(sheet, { user } = {}) {
  const id = requireSheet(sheet)
  const buffer = readFileSync(EXCEL_PATH)
  await uploadSourceExcel(buffer)
  const at = new Date().toISOString()
  const parsed = parseSusiWorkbook(buffer)
    .filter((row) => row.sheet === id)
    .map((row) => ({
      id: row.id,
      sheet: row.sheet,
      periode: row.periode,
      sort_no: row.sort_no,
      username: row.username,
      status: row.status,
      excel_key: row.excel_key || null,
      fields: row.fields,
      created_by_email: user?.email || 'excel-import',
      updated_by_email: user?.email || 'excel-import',
      created_at: at,
      updated_at: at,
    }))
  const imported = await replaceSheetRows(id, parsed)
  return { imported, sheet: id, message: `Imported ${imported} baris ${id} dari Excel.` }
}

export async function listSusi(params = {}) {
  if ((await countRows()) === 0) {
    await importSusiExcel({ user: { email: 'excel-import' } })
  }
  const sheet = trimText(params.sheet)
  if (sheet === 'paid_con') {
    const current = (await listRows()).filter((row) => row.sheet === 'paid_con')
    if (paidConNeedsRefresh(current)) {
      await importSusiSheet('paid_con', { user: { email: 'excel-import' } })
    }
  }
  const all = await listRows()
  const matched = filterRows(all, params)
  const page = Math.max(1, Number(params.page) || 1)
  const pageSize = params.export
    ? matched.length || 1
    : Math.min(100, Math.max(10, Number(params.pageSize) || SUSI_PAGE_SIZE))
  const from = params.export ? 0 : (page - 1) * pageSize
  return {
    sheet: requireSheet(params.sheet),
    rows: matched.slice(from, from + pageSize).map(publicRow),
    total: matched.length,
    page,
    pageSize,
    counts: countsFor(filterRows(all, { sheet: params.sheet, periode: params.periode })),
    periodes: [...new Set(
      filterRows(all, { sheet: params.sheet }).map((row) => row.periode).filter(Boolean),
    )].sort(),
  }
}

export function exportSusiFile(result, format = 'xlsx') {
  const sheet = result.sheet || 'tracker'
  const keys = SUSI_TABLE_COLUMNS[sheet] || Object.keys(result.rows[0] || {}).filter((key) => !['id', 'fields'].includes(key))
  const labels = {
    periode: 'Periode',
    username: 'Username',
    status: 'Status',
    kontak: 'Kontak',
    tanggal: 'Tanggal',
    mcn: 'MCN',
    platform: 'Platform',
    paid_barter: 'Paid / Barter',
    date_deal: 'Date Deal',
    sku: 'SKU',
    link: 'Link',
    pic: 'PIC',
    notes: 'Notes',
    agensi: 'Agensi / Komunitas',
    month: 'Month',
    gmv_month_1: 'GMV Month 1',
    gmv_month_2: 'GMV Month 2',
    total_gmv: 'Total GMV',
    growth_gmv: 'Growth GMV',
    gmv_stability_score: 'GMV Stability',
    total_content: 'Total Content',
    drive_sales: 'Drive Sales',
    productive_rate: 'Productive Rate',
    avg_gmv_content: 'Avg GMV / Content',
    gmv_performance: 'GMV Performance',
    productive_content: 'Productive Content',
    gmv_stability: 'GMV Stability Status',
    total_pass: 'Total Pass',
    benchmark_level: 'Benchmark Level',
    offer_video: 'Offer Range / Video',
    offer_live: 'Offer Range / Live Ses',
  }
  const columns = keys.map((key) => ({
    key,
    label: (SUSI_FIELDS[sheet] || []).find((field) => field.key === key)?.label || labels[key] || key,
  }))
  const buffer = workbookBuffer({
    sheetName: sheet,
    columns,
    rows: result.rows,
    format,
  })
  return fileDownload(buffer, exportFilename(`tracker-${sheet}`, format), format)
}

export async function createSusi({ fields, user }) {
  const now = new Date().toISOString()
  let sortNo = Number(fields.sort_no) || 0
  if (!sortNo) {
    const all = await listRows()
    sortNo = all
      .filter((row) => row.sheet === fields.sheet && (!fields.periode || row.periode === fields.periode))
      .reduce((max, row) => Math.max(max, excelSortNo(row) === Number.MAX_SAFE_INTEGER ? 0 : excelSortNo(row)), 0) + 1
  }
  const row = await insertRow({
    id: randomUUID(),
    sheet: fields.sheet,
    periode: fields.periode,
    sort_no: sortNo,
    username: fields.username,
    status: fields.status,
    fields: fields.fields,
    created_by_email: user?.email || '',
    updated_by_email: user?.email || '',
    created_at: now,
    updated_at: now,
  })
  return publicRow(row)
}

export async function updateSusi({ id, fields, user }) {
  const patch = {
    sheet: fields.sheet,
    periode: fields.periode,
    username: fields.username,
    status: fields.status,
    fields: fields.fields,
    updated_by_email: user?.email || '',
  }
  if (Number(fields.sort_no) > 0) patch.sort_no = Number(fields.sort_no)
  return publicRow(await updateRow(id, patch))
}

export async function deleteSusi(id) {
  await deleteRow(id)
}

export async function importSusiExcel({ force = false, user } = {}) {
  if (!force && (await countRows()) > 0) {
    const skipped = await countRows()
    return { imported: 0, skipped, message: 'Data tracker sudah ada.' }
  }
  const buffer = readFileSync(EXCEL_PATH)
  await uploadSourceExcel(buffer)
  const at = new Date().toISOString()
  const parsed = parseSusiWorkbook(buffer).map((row) => ({
    id: row.id,
    sheet: row.sheet,
    periode: row.periode,
    sort_no: row.sort_no,
    username: row.username,
    status: row.status,
    excel_key: row.excel_key || null,
    fields: row.fields,
    created_by_email: user?.email || 'excel-import',
    updated_by_email: user?.email || 'excel-import',
    created_at: at,
    updated_at: at,
  }))
  const imported = await replaceAllRows(parsed)
  return { imported, skipped: 0, message: `Imported ${imported} baris dari Excel.` }
}

export async function summarySusi() {
  if ((await countRows()) === 0) {
    await importSusiExcel({ user: { email: 'excel-import' } })
  }
  const all = await listRows()
  const bySheet = {}
  for (const row of all) {
    if (!ALLOWED_SHEETS.has(row.sheet)) continue
    if (!bySheet[row.sheet]) bySheet[row.sheet] = { total: 0, status: {} }
    bySheet[row.sheet].total += 1
    const key = row.status || '(kosong)'
    bySheet[row.sheet].status[key] = (bySheet[row.sheet].status[key] || 0) + 1
  }
  return bySheet
}
