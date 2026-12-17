'use client'
import { useEffect, useMemo, useState } from 'react'
import { todayWib } from '../../../../lib/affiliate-shopee/parse'
import { formatDateId } from '../../../../lib/affiliate-shopee/format'
import { FilterPill, FilterSegGroup } from '../../../../components/dashboard/filter-toolbar'
import { PIPELINE_TABS } from '../../../../lib/affiliate-shopee/sheet-tabs'
import SubNav from '../../SubNav'
import { applySheetView, nextSort, uniqueValues } from '../../sheet-utils'

const COLUMNS = [
  { key: 'tanggal', label: 'Tanggal', format: 'date' },
  { key: 'username', label: 'Username' },
  { key: 'program', label: 'Program', filter: true },
  { key: 'kategori', label: 'Kategori', filter: true },
  { key: 'status', label: 'Status', filter: true },
]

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

export default function ReachOutPage() {
  const [tanggal, setTanggal] = useState(todayWib())
  const [text, setText] = useState('')
  const [program, setProgram] = useState('Q3-Q4')
  const [rows, setRows] = useState([])
  const [error, setError] = useState('')
  const [warnings, setWarnings] = useState([])
  const [q, setQ] = useState('')
  const [filters, setFilters] = useState({ program: '' })
  const [sort, setSort] = useState(null)

  function load() {
    fetch('/api/affiliate-shopee/reach-out', { cache: 'no-store' })
      .then((res) => res.json())
      .then((json) => {
        if (json.error) throw new Error(json.error)
        setRows(json.rows || [])
      })
      .catch((err) => setError(err.message))
  }

  useEffect(() => { load() }, [])

  const visible = useMemo(
    () => applySheetView(rows, { q, columns: COLUMNS, filters, sort }),
    [rows, q, filters, sort],
  )

  async function save() {
    setError('')
    const preview = await fetch('/api/affiliate-shopee/reach-out', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ preview: true, text, tanggal, program }),
    }).then((res) => res.json())
    const res = await fetch('/api/affiliate-shopee/reach-out', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rows: preview.rows || [], source: 'paste', program }),
    })
    const json = await res.json()
    if (!res.ok) throw new Error(json.error)
    setWarnings(json.warnings || [])
    setText('')
    load()
  }

  async function setStatus(id, status) {
    await fetch('/api/affiliate-shopee/reach-out', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'status', id, status }),
    })
    load()
  }

  const esaN = rows.filter((row) => row.program === 'ESA').length
  const q3N = rows.filter((row) => row.program === 'Q3-Q4').length

  return (
    <>
      <SubNav items={PIPELINE_TABS} />
      <h1 className="text-page-title" style={{ margin: '0 0 8px' }}>Reach out</h1>
      <p style={{ margin: '0 0 16px', fontSize: 13, color: 'var(--accent-primary)' }}>
        {rows.length.toLocaleString('id-ID')} baris · ESA {esaN.toLocaleString('id-ID')} · Q3-Q4 {q3N.toLocaleString('id-ID')}
        {visible.length !== rows.length ? ` · tampil ${visible.length.toLocaleString('id-ID')}` : ''}
      </p>
      {error ? <p style={{ color: 'var(--status-negative)' }}>{error}</p> : null}
      {warnings.length ? (
        <p style={{ color: 'var(--status-negative)' }}>
          Blacklist: {warnings.map((row) => row.username).join(', ')}
        </p>
      ) : null}

      <h2 className="widget-title aff-section-title" style={{ marginTop: 0 }}>Input tracker</h2>
      <div className="widget-card" style={{ padding: 16, marginBottom: 16 }}>
        <div className="aff-tracker-grid">
          <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)' }}>Tanggal
            <input type="date" value={tanggal} onChange={(e) => setTanggal(e.target.value)} style={{ ...inputStyle, marginTop: 5 }} />
          </label>
          <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)' }}>Program
            <select value={program} onChange={(e) => setProgram(e.target.value)} style={{ ...inputStyle, marginTop: 5 }}>
              <option value="Q3-Q4">Q3-Q4</option>
              <option value="ESA">ESA</option>
            </select>
          </label>
        </div>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="username + tab + kategori, satu baris per kreator"
          rows={4}
          style={{ ...inputStyle, marginTop: 8 }}
        />
        <button type="button" className="filter-toolbar-cta" style={{ marginTop: 8 }} onClick={() => save().catch((err) => setError(err.message))}>
          Simpan reach out
        </button>
      </div>

      <h2 className="widget-title aff-section-title">Report</h2>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '0 0 12px' }}>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Cari username / kategori"
          style={{ ...inputStyle, maxWidth: 260 }}
        />
      </div>
      {COLUMNS.filter((col) => col.filter).map((col) => {
        const options = uniqueValues(rows, col.key)
        if (!options.length) return null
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
            <FilterSegGroup id={`aff-reach-${col.key}`} label={col.label}>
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
                  {col.key === 'program' ? ` · ${rows.filter((row) => row.program === option).length}` : ''}
                </FilterPill>
              ))}
            </FilterSegGroup>
          </div>
        )
      })}
      <div className="aff-sheet-scroller" style={{ marginBottom: 8 }}>
        <table className="aff-sheet-table">
          <thead>
            <tr>
              {COLUMNS.map((col) => (
                <th key={col.key}>
                  <button type="button" className="aff-sort-btn" onClick={() => setSort((prev) => nextSort(prev, col))}>
                    {col.label}
                    {sort?.key === col.key ? (sort.dir === 'asc' ? ' ↑' : ' ↓') : ''}
                  </button>
                </th>
              ))}
              <th />
            </tr>
          </thead>
          <tbody>
            {visible.length ? visible.map((row) => (
              <tr key={row.id}>
                <td>{formatDateId(row.tanggal)}</td>
                <td>{row.username}{row.is_blacklist ? ' ⚠' : ''}</td>
                <td>{row.program || '—'}</td>
                <td>{row.kategori || '—'}</td>
                <td>{row.status}</td>
                <td>
                  <button type="button" className="filter-toolbar-ghost" onClick={() => setStatus(row.id, 'dealing')}>Dealing</button>
                </td>
              </tr>
            )) : (
              <tr>
                <td colSpan={6} className="aff-empty">Belum ada reach out.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  )
}
