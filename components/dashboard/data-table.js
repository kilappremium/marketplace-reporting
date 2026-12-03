'use client'

import { ChevronDown, ChevronUp, Search, X } from 'lucide-react'

export function TableScroll({ children, className = '' }) {
  return (
    <div className={`table-scroll ${className}`.trim()}>
      {children}
    </div>
  )
}

export function TableSkeleton({ rows = 6, cols = 5 }) {
  return (
    <div className="table-skeleton" role="status" aria-live="polite" aria-label="Memuat tabel">
      {Array.from({ length: rows }).map((_, row) => (
        <div
          key={row}
          className="table-skeleton-row"
          style={{ gridTemplateColumns: `1.4fr repeat(${Math.max(cols - 1, 1)}, minmax(0, 1fr))` }}
        >
          {Array.from({ length: cols }).map((__, col) => (
            <span key={col} className="table-skeleton-cell" />
          ))}
        </div>
      ))}
    </div>
  )
}

export function SearchField({ value, onChange, placeholder = 'Cari', onClear }) {
  return (
    <label className="table-search">
      <Search size={14} aria-hidden="true" />
      <input
        type="search"
        value={value}
        placeholder={placeholder}
        onChange={onChange}
      />
      {value ? (
        <button
          type="button"
          className="table-search-clear"
          aria-label="Hapus pencarian"
          onClick={onClear || (() => onChange({ target: { value: '' } }))}
        >
          <X size={12} />
        </button>
      ) : null}
    </label>
  )
}

export function SortMark({ active, dir }) {
  if (!active) return <ChevronDown size={12} className="sort-mark is-idle" aria-hidden="true" />
  return dir === 'asc'
    ? <ChevronUp size={12} className="sort-mark is-on" aria-hidden="true" />
    : <ChevronDown size={12} className="sort-mark is-on" aria-hidden="true" />
}

export function PaginationBar({ children }) {
  return <div className="table-pagination">{children}</div>
}

export function DataTable({
  columns = [],
  rows = [],
  loading = false,
  emptyMessage = 'Belum ada data.',
  getRowKey,
}) {
  return (
    <TableScroll>
      {loading ? (
        <TableSkeleton cols={Math.max(columns.length, 3)} />
      ) : (
        <table className="data-table">
          <thead>
            <tr>
              {columns.map((column) => (
                <th
                  key={column.key}
                  className={column.align === 'right' || column.numeric ? 'is-num' : undefined}
                >
                  {column.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="table-empty">{emptyMessage}</td>
              </tr>
            ) : rows.map((row, index) => (
              <tr key={getRowKey ? getRowKey(row, index) : row.id ?? index}>
                {columns.map((column) => (
                  <td
                    key={column.key}
                    className={[
                      (column.align === 'right' || column.numeric) && 'is-num',
                      column.tone === 'negative' && 'is-neg',
                      column.tone === 'positive' && 'is-pos',
                    ].filter(Boolean).join(' ') || undefined}
                  >
                    {column.render ? column.render(row) : row[column.key] ?? '—'}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </TableScroll>
  )
}
