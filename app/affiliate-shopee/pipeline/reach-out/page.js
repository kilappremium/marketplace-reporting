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
  const [saving, setSaving] = useState(false)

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
    if (!text.trim()) {
      setError('Tempel daftar username dulu')
      return
    }
    setSaving(true)
    try {
      const preview = await fetch('/api/affiliate-shopee/reach-out', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ preview: true, text, tanggal, program }),
      }).then((res) => res.json())
      if (preview.error) throw new Error(preview.error)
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
    } catch (err) {
      setError(err.message)
    }
    setSaving(false)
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
  const fmt = (n) => n.toLocaleString('id-ID')

  return (
    <div className="aff-sheet-page">
      <SubNav items={PIPELINE_TABS} />
      <header className="aff-sheet-head">
        <h1 className="text-page-title">Reach out</h1>
        <p className="aff-sheet-meta">
          <span>{fmt(rows.length)} baris</span>
          <span>{fmt(esaN)} ESA</span>
          <span>{fmt(q3N)} Q3-Q4</span>
          {visible.length !== rows.length ? <span>Tampil {fmt(visible.length)}</span> : null}
        </p>
      </header>
      {error ? <p className="aff-sheet-error">{error}</p> : null}
      {warnings.length ? (
        <p className="aff-sheet-warn">
          Blacklist {warnings.map((row) => row.username).join(', ')}
        </p>
      ) : null}

      <section className="aff-input-panel">
        <h2 className="widget-title">Input</h2>
        <div className="aff-tracker-grid">
          <label className="aff-field">
            Tanggal
            <input type="date" value={tanggal} onChange={(e) => setTanggal(e.target.value)} />
          </label>
          <label className="aff-field">
            Program
            <select value={program} onChange={(e) => setProgram(e.target.value)}>
              <option value="Q3-Q4">Q3-Q4</option>
              <option value="ESA">ESA</option>
            </select>
          </label>
        </div>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Username, tab, kategori"
          rows={4}
        />
        <button type="button" className="aff-save" disabled={saving} onClick={() => save()}>
          {saving ? 'Menyimpan' : 'Simpan'}
        </button>
      </section>

      <section>
        <h2 className="widget-title">Daftar</h2>
        <div className="aff-sheet-tools">
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Cari"
            aria-label="Cari username atau kategori"
          />
          {COLUMNS.filter((col) => col.filter).map((col) => {
            const options = uniqueValues(rows, col.key)
            if (!options.length) return null
            if (options.length > 10) {
              return (
                <label key={col.key} className="aff-field aff-field-inline">
                  {col.label}
                  <select
                    value={filters[col.key] || ''}
                    onChange={(event) => setFilters((prev) => ({ ...prev, [col.key]: event.target.value }))}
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
              <FilterSegGroup key={col.key} id={`aff-reach-${col.key}`} label={col.label}>
                <FilterPill
                  active={!filters[col.key]}
                  onClick={() => setFilters((prev) => ({ ...prev, [col.key]: '' }))}
                >
                  Semua
                </FilterPill>
                {options.map((option) => (
                  <FilterPill
                    key={option}
                    active={filters[col.key] === option}
                    onClick={() => setFilters((prev) => ({ ...prev, [col.key]: option }))}
                  >
                    {option}
                    {col.key === 'program' ? ` ${fmt(rows.filter((row) => row.program === option).length)}` : ''}
                  </FilterPill>
                ))}
              </FilterSegGroup>
            )
          })}
        </div>
        <div className="aff-sheet-scroller">
          <table className="aff-sheet-table">
            <thead>
              <tr>
                {COLUMNS.map((col) => (
                  <th key={col.key}>
                    <button type="button" className="aff-sort-btn" onClick={() => setSort((prev) => nextSort(prev, col))}>
                      {col.label}
                      {sort?.key === col.key ? (
                        <span className="aff-sort-mark">{sort.dir === 'asc' ? 'asc' : 'desc'}</span>
                      ) : null}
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
                  <td>
                    {row.username}
                    {row.is_blacklist ? <span className="aff-flag">Blacklist</span> : null}
                  </td>
                  <td>{row.program || '—'}</td>
                  <td>{row.kategori || '—'}</td>
                  <td>{row.status}</td>
                  <td>
                    <button type="button" className="filter-toolbar-ghost" onClick={() => setStatus(row.id, 'dealing')}>
                      Dealing
                    </button>
                  </td>
                </tr>
              )) : (
                <tr>
                  <td colSpan={6} className="aff-empty">Belum ada reach out</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}
