'use client'

import { useEffect, useMemo, useState } from 'react'
import SubNav from './SubNav'
import { formatDateId, formatRp } from '../../lib/affiliate-shopee/format'
import { FilterPill, FilterSegGroup } from '../../components/dashboard/filter-toolbar'
import { applySheetView, nextSort, uniqueValues, WRAP_KEYS } from './sheet-utils'

const inputStyle = {
  width: '100%',
  padding: '9px 12px',
  borderRadius: 8,
  border: '1px solid var(--border-default)',
  fontSize: 13,
  color: 'var(--text-primary)',
  background: 'var(--bg-surface)',
  boxSizing: 'border-box',
}

function cellValue(col, row) {
  const value = row[col.key]
  if (col.format === 'rp') return formatRp(value)
  if (col.format === 'date') return formatDateId(value)
  if (typeof value === 'boolean') return value ? 'Ya' : 'Tidak'
  if (value == null || value === '') return '—'
  return String(value)
}

export default function SheetBoard({ sheet, tabs }) {
  const [rows, setRows] = useState([])
  const [columns, setColumns] = useState([])
  const [title, setTitle] = useState('')
  const [hint, setHint] = useState('')
  const [canInsert, setCanInsert] = useState(false)
  const [form, setForm] = useState({})
  const [q, setQ] = useState('')
  const [filters, setFilters] = useState({})
  const [sort, setSort] = useState(null)
  const [error, setError] = useState('')
  const [notif, setNotif] = useState('')
  const [saving, setSaving] = useState(false)

  function load() {
    fetch(`/api/affiliate-shopee/sheets?sheet=${sheet}`, { cache: 'no-store' })
      .then((res) => res.json())
      .then((json) => {
        if (json.error) throw new Error(json.error)
        setRows(json.rows || [])
        setColumns(json.columns || [])
        setTitle(json.title || '')
        setHint(json.hint || '')
        setCanInsert(Boolean(json.canInsert))
        setError('')
      })
      .catch((err) => setError(err.message))
  }

  useEffect(() => {
    setQ('')
    setFilters({})
    setSort(null)
    setForm({})
    load()
  }, [sheet])

  const filterCols = columns.filter((col) => col.filter)
  const visible = useMemo(
    () => applySheetView(rows, { q, columns, filters, sort }),
    [rows, q, columns, filters, sort],
  )
  const inputs = columns.filter((col) => col.input)

  async function save(event) {
    event.preventDefault()
    setSaving(true)
    setError('')
    setNotif('')
    try {
      const res = await fetch('/api/affiliate-shopee/sheets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sheet, ...form }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Gagal simpan.')
      setForm({})
      setNotif('Tersimpan.')
      load()
    } catch (err) {
      setError(err.message)
    }
    setSaving(false)
  }

  return (
    <>
      {tabs ? <SubNav items={tabs} /> : null}
      <h1 className="text-page-title" style={{ margin: '0 0 4px' }}>{title}</h1>
      <p style={{ margin: '0 0 16px', fontSize: 13, color: 'var(--accent-primary)' }}>
        {hint} {rows.length ? `· ${rows.length.toLocaleString('id-ID')} baris` : ''}
        {visible.length !== rows.length ? ` · tampil ${visible.length.toLocaleString('id-ID')}` : ''}
      </p>
      {error ? <p style={{ color: 'var(--status-negative)', fontSize: 13 }}>{error}</p> : null}
      {notif ? <p style={{ color: 'var(--status-positive)', fontSize: 13 }}>{notif}</p> : null}

      {canInsert && inputs.length ? (
        <>
          <h2 className="widget-title aff-section-title" style={{ marginTop: 0 }}>Input tracker</h2>
          <form onSubmit={save} className="glass-box aff-tracker-form">
            <div className="aff-tracker-grid">
              {inputs.map((col) => (
                <label key={col.key} style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)' }}>
                  {col.label}
                  <input
                    type={col.format === 'date' ? 'date' : 'text'}
                    value={form[col.key] || ''}
                    onChange={(event) => setForm((prev) => ({ ...prev, [col.key]: event.target.value }))}
                    style={{ ...inputStyle, marginTop: 5 }}
                  />
                </label>
              ))}
            </div>
            <button type="submit" className="filter-toolbar-cta" disabled={saving} style={{ marginTop: 14 }}>
              {saving ? 'Menyimpan…' : 'Simpan'}
            </button>
          </form>
        </>
      ) : null}

      <h2 className="widget-title aff-section-title">Report</h2>
      <div style={{ display: 'flex', gap: 8, margin: '0 0 12px', flexWrap: 'wrap', alignItems: 'center' }}>
        <input
          value={q}
          onChange={(event) => setQ(event.target.value)}
          placeholder="Cari di tabel"
          style={{ ...inputStyle, maxWidth: 260 }}
        />
      </div>
      {filterCols.map((col) => {
        const options = uniqueValues(rows, col.key)
        if (options.length < 2) return null
        if (options.length > 10) {
          return (
            <label key={col.key} style={{ display: 'inline-block', margin: '0 8px 10px 0', fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)' }}>
              {col.label}
              <select
                value={filters[col.key] || ''}
                onChange={(event) => setFilters((prev) => ({ ...prev, [col.key]: event.target.value }))}
                style={{ ...inputStyle, marginTop: 5, minWidth: 180 }}
              >
                <option value="">Semua</option>
                {options.map((option) => (
                  <option key={option} value={option}>{option}</option>
                ))}
              </select>
            </label>
          )
        }
        return (
          <div key={col.key} style={{ margin: '0 0 10px' }}>
            <FilterSegGroup id={`aff-sheet-${sheet}-${col.key}`} label={col.label}>
              <FilterPill
                active={!filters[col.key]}
                onClick={() => setFilters((prev) => ({ ...prev, [col.key]: '' }))}
              >
                Semua {col.label.toLowerCase()}
              </FilterPill>
              {options.map((option) => (
                <FilterPill
                  key={option}
                  active={filters[col.key] === option}
                  onClick={() => setFilters((prev) => ({ ...prev, [col.key]: option }))}
                >
                  {option}
                </FilterPill>
              ))}
            </FilterSegGroup>
          </div>
        )
      })}
      <div className="aff-sheet-scroller">
        <table className="aff-sheet-table">
          <thead>
            <tr>
              {columns.map((col) => (
                <th key={col.key}>
                  <button type="button" className="aff-sort-btn" onClick={() => setSort((prev) => nextSort(prev, col))}>
                    {col.label}
                    {sort?.key === col.key ? (sort.dir === 'asc' ? ' ↑' : ' ↓') : ''}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.length ? visible.map((row) => (
              <tr key={row.id || `${row.username}-${row.key || row.judul || row.hari}-${row.minggu_ke || ''}`}>
                {columns.map((col) => (
                  <td
                    key={col.key}
                    style={WRAP_KEYS.includes(col.key)
                      ? { whiteSpace: 'pre-wrap', maxWidth: 320 }
                      : undefined}
                  >
                    {cellValue(col, row)}
                  </td>
                ))}
              </tr>
            )) : (
              <tr>
                <td colSpan={Math.max(columns.length, 1)} className="aff-empty">Belum ada data sheet ini.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  )
}
