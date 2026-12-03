'use client'
import * as xlsx from 'xlsx'
import { saveAs } from 'file-saver'
import { ChevronDown, FileSpreadsheet, FileText } from 'lucide-react'

export function downloadRows({ filename, columns, rows, format = 'xlsx' }) {
  const headers = columns.map((col) => col.label)
  const body = (rows || []).map((row) => columns.map((col) => {
    const value = typeof col.value === 'function' ? col.value(row) : row[col.key]
    if (value == null || value === '') return ''
    return value
  }))
  const sheet = xlsx.utils.aoa_to_sheet([headers, ...body])
  const stamp = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date())
  const base = `${filename}-${stamp}`
  if (format === 'csv') {
    saveAs(new Blob([`\uFEFF${xlsx.utils.sheet_to_csv(sheet)}`], { type: 'text/csv;charset=utf-8' }), `${base}.csv`)
    return
  }
  const wb = xlsx.utils.book_new()
  xlsx.utils.book_append_sheet(wb, sheet, 'Report')
  const buf = xlsx.write(wb, { bookType: 'xlsx', type: 'array' })
  saveAs(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${base}.xlsx`)
}

export function ExportMenu({ filename, columns, rows, disabled, excelHref, csvHref }) {
  const usesHref = Boolean(excelHref || csvHref)
  const empty = Boolean(disabled || (!usesHref && !rows?.length))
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
        className="export-menu-trigger"
        aria-label="Export laporan"
        aria-haspopup="menu"
        aria-disabled={empty || undefined}
      >
        Export
        <ChevronDown size={14} aria-hidden="true" />
      </summary>
      <div className="export-menu-panel" role="menu">
        {excelHref ? (
          <a role="menuitem" href={empty ? undefined : excelHref} className="export-menu-item" aria-disabled={empty || undefined}>
            <FileSpreadsheet size={14} /> Export Excel
          </a>
        ) : (
          <button
            type="button"
            role="menuitem"
            className="export-menu-item"
            disabled={empty}
            onClick={() => downloadRows({ filename, columns, rows, format: 'xlsx' })}
          >
            <FileSpreadsheet size={14} /> Export Excel
          </button>
        )}
        {csvHref ? (
          <a role="menuitem" href={empty ? undefined : csvHref} className="export-menu-item" aria-disabled={empty || undefined}>
            <FileText size={14} /> Export CSV
          </a>
        ) : (
          <button
            type="button"
            role="menuitem"
            className="export-menu-item"
            disabled={empty}
            onClick={() => downloadRows({ filename, columns, rows, format: 'csv' })}
          >
            <FileText size={14} /> Export CSV
          </button>
        )}
      </div>
    </details>
  )
}

export default function ExportButtons({ filename, columns, rows, disabled, excelHref, csvHref }) {
  return (
    <ExportMenu
      filename={filename}
      columns={columns}
      rows={rows}
      disabled={disabled}
      excelHref={excelHref}
      csvHref={csvHref}
    />
  )
}
