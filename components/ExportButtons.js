'use client'
import * as xlsx from 'xlsx'
import { saveAs } from 'file-saver'
import { useRef, useState } from 'react'
import { motion } from 'motion/react'
import { Check, ChevronDown, FileCode, FileSpreadsheet, FileText } from 'lucide-react'
import { pressProps } from '../lib/motion'
import { MorphIcon, PRESSABLE_CLASS } from './motion-ui'
import { releaseAnimatedNumbers, snapAnimatedNumbers } from './animated-number'

export const SUMMARY_COLUMNS = [
  { key: 'metrik', label: 'Metrik' },
  { key: 'nilai', label: 'Nilai' },
  { key: 'pembanding', label: 'Pembanding' },
  { key: 'growth', label: 'Growth %' },
]

function numericOrText(value) {
  if (value == null || value === '') return ''
  if (typeof value === 'number' && Number.isFinite(value)) return value
  const n = Number(value)
  if (typeof value === 'boolean') return value
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(n) && String(value).trim() === String(n)) {
    return n
  }
  return value
}

export function summaryRow(metrik, nilai, pembanding = '', growth = '') {
  const growthNum = Number(growth)
  return {
    metrik,
    nilai: numericOrText(nilai),
    pembanding: numericOrText(pembanding),
    growth: growth == null || growth === '' || !Number.isFinite(growthNum) ? '' : Number(growthNum.toFixed(2)),
  }
}

function cellOf(column, row, index) {
  const value = typeof column.value === 'function' ? column.value(row, index) : row?.[column.key]
  if (value == null || value === '') return ''
  return value
}

function sheetRows(spec) {
  const headers = (spec.columns || []).map((col) => col.label)
  const body = (spec.rows || []).map((row, index) => (
    (spec.columns || []).map((col) => cellOf(col, row, index))
  ))
  return [headers, ...body]
}

function sheetFromSpec(spec) {
  return xlsx.utils.aoa_to_sheet(sheetRows(spec))
}

function csvFromSheets(list) {
  return list.map((spec) => {
    const sheet = xlsx.utils.aoa_to_sheet([[spec.name || 'Report'], ...sheetRows(spec)])
    return xlsx.utils.sheet_to_csv(sheet)
  }).join('\n')
}

function markdownCell(value) {
  return String(value ?? '')
    .replace(/\|/g, '\\|')
    .replace(/\r?\n/g, ' ')
}

function markdownFromSheets(list) {
  return list.map((spec) => {
    const [headers, ...body] = sheetRows(spec)
    const head = `| ${headers.map(markdownCell).join(' | ')} |`
    const rule = `| ${headers.map(() => '---').join(' | ')} |`
    const lines = body.map((row) => `| ${row.map(markdownCell).join(' | ')} |`)
    return `## ${spec.name || 'Report'}\n\n${[head, rule, ...lines].join('\n')}`
  }).join('\n\n')
}

function resolveSheets({ columns, rows, sheets }) {
  if (Array.isArray(sheets) && sheets.length) {
    return sheets.filter((sheet) => sheet?.columns?.length && (sheet.rows?.length || sheet.keepEmpty))
  }
  if (columns?.length) return [{ name: 'Report', columns, rows: rows || [] }]
  return []
}

export function downloadRows({ filename, columns, rows, sheets, format = 'xlsx' }) {
  snapAnimatedNumbers()
  const list = resolveSheets({ columns, rows, sheets })
  if (!list.length) {
    releaseAnimatedNumbers()
    return
  }
  const stamp = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date())
  const base = `${filename}-${stamp}`
  if (format === 'csv') {
    saveAs(new Blob([`\uFEFF${csvFromSheets(list)}`], { type: 'text/csv;charset=utf-8' }), `${base}.csv`)
    queueMicrotask(releaseAnimatedNumbers)
    return
  }
  if (format === 'md') {
    saveAs(new Blob([markdownFromSheets(list)], { type: 'text/markdown;charset=utf-8' }), `${base}.md`)
    queueMicrotask(releaseAnimatedNumbers)
    return
  }
  const wb = xlsx.utils.book_new()
  const used = new Set()
  list.forEach((spec, index) => {
    let name = String(spec.name || `Sheet${index + 1}`).replace(/[\\/?*[\]]/g, ' ').slice(0, 31).trim() || `Sheet${index + 1}`
    if (used.has(name)) name = `${name.slice(0, 28)} ${index + 1}`.slice(0, 31)
    used.add(name)
    xlsx.utils.book_append_sheet(wb, sheetFromSpec(spec), name)
  })
  const buf = xlsx.write(wb, { bookType: 'xlsx', type: 'array' })
  saveAs(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${base}.xlsx`)
  queueMicrotask(releaseAnimatedNumbers)
}

export function ExportMenu({ filename, columns, rows, sheets, disabled, excelHref, csvHref, mdHref, beforeDownload }) {
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const doneTimer = useRef(null)
  const usesHref = Boolean(excelHref || csvHref || mdHref)
  const hasRows = Boolean(rows?.length || sheets?.some((sheet) => sheet?.rows?.length) || beforeDownload)
  const empty = Boolean(disabled || busy || (!usesHref && !hasRows))

  function markDone() {
    setDone(true)
    clearTimeout(doneTimer.current)
    doneTimer.current = setTimeout(() => setDone(false), 1500)
  }

  async function save(format) {
    if (empty) return
    setBusy(true)
    try {
      let nextSheets = sheets
      if (typeof beforeDownload === 'function') {
        const extra = await beforeDownload()
        if (Array.isArray(extra) && extra.length) nextSheets = [...(sheets || []), ...extra]
      }
      downloadRows({ filename, columns, rows, sheets: nextSheets, format })
      markDone()
    } finally {
      setBusy(false)
    }
  }
  return (
    <details
      className="export-menu"
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return
        const root = event.currentTarget
        if (root.open) {
          root.open = false
          event.stopPropagation()
        }
      }}
    >
      <summary
        className={`export-menu-trigger ${PRESSABLE_CLASS}`}
        aria-label="Export laporan"
        aria-haspopup="menu"
        aria-disabled={empty || undefined}
      >
        Export
        <MorphIcon icon={done ? Check : ChevronDown} iconKey={done ? 'ok' : 'export'} size={14} />
      </summary>
      <div className="export-menu-panel" role="menu">
        {excelHref ? (
          <a role="menuitem" href={empty ? undefined : excelHref} className="export-menu-item" aria-disabled={empty || undefined} onClick={empty ? undefined : markDone}>
            <FileSpreadsheet size={14} /> Export Excel
          </a>
        ) : (
          <motion.button
            type="button"
            role="menuitem"
            className={`export-menu-item ${PRESSABLE_CLASS}`}
            disabled={empty}
            onClick={() => save('xlsx')}
            {...(empty ? {} : pressProps('button'))}
          >
            <FileSpreadsheet size={14} /> Export Excel
          </motion.button>
        )}
        {csvHref ? (
          <a role="menuitem" href={empty ? undefined : csvHref} className="export-menu-item" aria-disabled={empty || undefined} onClick={empty ? undefined : markDone}>
            <FileText size={14} /> Export CSV
          </a>
        ) : (
          <motion.button
            type="button"
            role="menuitem"
            className={`export-menu-item ${PRESSABLE_CLASS}`}
            disabled={empty}
            onClick={() => save('csv')}
            {...(empty ? {} : pressProps('button'))}
          >
            <FileText size={14} /> Export CSV
          </motion.button>
        )}
        {mdHref ? (
          <a role="menuitem" href={empty ? undefined : mdHref} className="export-menu-item" aria-disabled={empty || undefined} onClick={empty ? undefined : markDone}>
            <FileCode size={14} /> Export Markdown
          </a>
        ) : (
          <motion.button
            type="button"
            role="menuitem"
            className={`export-menu-item ${PRESSABLE_CLASS}`}
            disabled={empty}
            onClick={() => save('md')}
            {...(empty ? {} : pressProps('button'))}
          >
            <FileCode size={14} /> Export Markdown
          </motion.button>
        )}
      </div>
    </details>
  )
}

export default function ExportButtons({ filename, columns, rows, sheets, disabled, excelHref, csvHref, mdHref, beforeDownload }) {
  return (
    <ExportMenu
      filename={filename}
      columns={columns}
      rows={rows}
      sheets={sheets}
      disabled={disabled}
      excelHref={excelHref}
      csvHref={csvHref}
      mdHref={mdHref}
      beforeDownload={beforeDownload}
    />
  )
}
