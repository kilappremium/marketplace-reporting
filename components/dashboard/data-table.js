'use client'

import { useRef } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { ChevronDown, Search, X } from 'lucide-react'
import { spring } from '../../lib/motion'
import { DataReveal } from '../data-reveal'
import { MotionRow, useRankHighlight } from '../motion-row'
import { useElasticOverscroll } from '../elastic-overscroll'

export function TableScroll({ children, className = '', ...props }) {
  const ref = useRef(null)
  useElasticOverscroll(ref)
  return (
    <div ref={ref} className={`table-scroll ${className}`.trim()} {...props}>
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
  const reduced = useReducedMotion()
  return (
    <motion.span
      className={`sort-mark${active ? ' is-on' : ' is-idle'}`}
      animate={{ rotate: active && dir === 'asc' ? 180 : 0 }}
      transition={reduced ? { duration: 0 } : spring.snappy}
      aria-hidden="true"
    >
      <ChevronDown size={12} />
    </motion.span>
  )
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
  const keys = rows.map((row, index) => String(getRowKey ? getRowKey(row, index) : row.id ?? index))
  const risen = useRankHighlight(keys)
  const animateLayout = rows.length <= 100

  return (
    <TableScroll>
      <DataReveal loading={loading} skeleton={<TableSkeleton cols={Math.max(columns.length, 3)} />}>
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
            ) : (
              <AnimatePresence initial={false}>
                {rows.map((row, index) => {
                  const id = keys[index]
                  return (
                    <MotionRow
                      key={id}
                      id={id}
                      risen={risen.has(id)}
                      animateLayout={animateLayout}
                    >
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
                    </MotionRow>
                  )
                })}
              </AnimatePresence>
            )}
          </tbody>
        </table>
      </DataReveal>
    </TableScroll>
  )
}
