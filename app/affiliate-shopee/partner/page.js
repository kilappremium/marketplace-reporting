'use client'

import { Suspense, useEffect, useMemo, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { FilterPill, FilterSegGroup } from '../../../components/dashboard/filter-toolbar'
import { formatDateId } from '../../../lib/affiliate-shopee/format'
import { SUSI_STATUS_TONE } from '../../../lib/susi/constants'

const TYPES = [
  { id: 'mcn', label: 'MCN' },
  { id: 'clipper', label: 'Clipper' },
]

const COLUMNS = {
  mcn: [
    { key: 'nama', label: 'MCN' },
    { key: 'progress', label: 'Progress' },
    { key: 'platform', label: 'Platform' },
    { key: 'paid_barter', label: 'Paid / Barter' },
    { key: 'date_deal', label: 'Date deal' },
    { key: 'sku', label: 'SKU' },
    { key: 'link', label: 'Link' },
    { key: 'pic', label: 'PIC' },
    { key: 'notes', label: 'Notes' },
  ],
  clipper: [
    { key: 'nama', label: 'Agensi / Komunitas' },
    { key: 'progress', label: 'Status' },
    { key: 'pic', label: 'Kontak & PIC' },
    { key: 'pricelist', label: 'Pricelist' },
    { key: 'notes', label: 'Notes' },
  ],
}

function partnerTone(status) {
  const raw = String(status || '').trim()
  if (!raw) return { background: 'var(--bg-elevated)', color: 'var(--text-secondary)' }
  return SUSI_STATUS_TONE[raw]
    || SUSI_STATUS_TONE[raw.toUpperCase()]
    || SUSI_STATUS_TONE[raw.replace(/\b\w/g, (ch) => ch.toUpperCase())]
    || { background: 'var(--bg-elevated)', color: 'var(--text-secondary)' }
}

function Chip({ children, tone }) {
  return (
    <span className="aff-chip" style={{ background: tone.background, color: tone.color }}>
      {children}
    </span>
  )
}

function Cell({ column, row }) {
  const value = row[column.key]
  if (column.key === 'progress') {
    return value ? <Chip tone={partnerTone(value)}>{value}</Chip> : '—'
  }
  if (column.key === 'date_deal') return formatDateId(value)
  if (column.key === 'link') {
    const text = String(value || '').trim()
    if (!text) return '—'
    const href = text.split(/\s+/)[0]
    if (/^https?:\/\//i.test(href)) {
      return (
        <a href={href} target="_blank" rel="noreferrer" style={{ color: 'var(--text-secondary)' }}>
          {text}
        </a>
      )
    }
    return text
  }
  return value || '—'
}

function PartnerBoard() {
  const router = useRouter()
  const params = useSearchParams()
  const tipe = params.get('tipe') === 'clipper' ? 'clipper' : 'mcn'
  const [rows, setRows] = useState([])
  const [totals, setTotals] = useState({ mcn: 0, clipper: 0 })
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    fetch('/api/affiliate-shopee/partners', { cache: 'no-store' })
      .then((res) => res.json())
      .then((json) => {
        if (json.error) throw new Error(json.error)
        setRows(json.rows || [])
        setTotals(json.totals || { mcn: 0, clipper: 0 })
      })
      .catch((err) => setError(err.message))
  }, [])

  function setTipe(next) {
    setStatus('')
    setQ('')
    router.replace(`/affiliate-shopee/partner?tipe=${next}`)
  }

  const typed = useMemo(() => rows.filter((row) => row.tipe === tipe), [rows, tipe])
  const counts = useMemo(() => {
    const next = {}
    for (const row of typed) {
      const key = row.progress || '(kosong)'
      next[key] = (next[key] || 0) + 1
    }
    return next
  }, [typed])
  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return typed.filter((row) => {
      if (status && String(row.progress || '') !== status) return false
      if (!needle) return true
      return [row.nama, row.pic, row.notes, row.sku, row.platform]
        .some((value) => String(value || '').toLowerCase().includes(needle))
    })
  }, [typed, q, status])
  const columns = COLUMNS[tipe]

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, alignItems: 'flex-end', marginBottom: 16, flexWrap: 'wrap' }}>
        <div>
          <h1 className="text-page-title" style={{ margin: '0 0 4px' }}>
            {tipe === 'clipper' ? 'Clipper' : 'MCN'}
          </h1>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--accent-primary)' }}>
            {totals.mcn} MCN · {totals.clipper} Clipper · sama dengan spreadsheet 17 Des
          </p>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {Object.entries(counts).map(([key, value]) => (
            <Chip key={key} tone={partnerTone(key === '(kosong)' ? '' : key)}>
              {key}: {value}
            </Chip>
          ))}
        </div>
      </div>
      {error ? <p style={{ color: 'var(--status-negative)' }}>{error}</p> : null}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 16 }}>
        <FilterSegGroup id="aff-partner-type" label="Tipe partner">
          {TYPES.map((item) => (
            <FilterPill key={item.id} active={tipe === item.id} onClick={() => setTipe(item.id)}>
              {item.label} ({item.id === 'mcn' ? totals.mcn : totals.clipper})
            </FilterPill>
          ))}
        </FilterSegGroup>
        <input
          value={q}
          onChange={(event) => setQ(event.target.value)}
          placeholder={tipe === 'clipper' ? 'Cari agensi' : 'Cari MCN'}
          style={{
            padding: '8px 12px',
            borderRadius: 8,
            border: '1px solid var(--border-default)',
            background: 'var(--bg-surface)',
            color: 'var(--text-primary)',
            fontSize: 13,
            minWidth: 200,
          }}
        />
        <select
          value={status}
          onChange={(event) => setStatus(event.target.value)}
          style={{
            padding: '8px 12px',
            borderRadius: 8,
            border: '1px solid var(--border-default)',
            background: 'var(--bg-surface)',
            color: 'var(--text-primary)',
            fontSize: 13,
          }}
        >
          <option value="">Semua status</option>
          {Object.keys(counts).filter((key) => key !== '(kosong)').map((key) => (
            <option key={key} value={key}>{key}</option>
          ))}
        </select>
      </div>
      <div className="aff-sheet-scroller">
        <table className="aff-sheet-table">
          <thead>
            <tr>
              {columns.map((column) => <th key={column.key}>{column.label}</th>)}
            </tr>
          </thead>
          <tbody>
            {filtered.length ? filtered.map((row) => (
              <tr key={row.id}>
                {columns.map((column) => (
                  <td
                    key={column.key}
                    style={['notes', 'link', 'pic', 'pricelist', 'sku'].includes(column.key)
                      ? { whiteSpace: 'pre-wrap', maxWidth: 280 }
                      : undefined}
                  >
                    <Cell column={column} row={row} />
                  </td>
                ))}
              </tr>
            )) : (
              <tr>
                <td colSpan={columns.length} className="aff-empty">Belum ada data {tipe === 'clipper' ? 'clipper' : 'MCN'}.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  )
}

export default function PartnerPage() {
  return (
    <Suspense fallback={<p className="aff-empty">Memuat partner…</p>}>
      <PartnerBoard />
    </Suspense>
  )
}
