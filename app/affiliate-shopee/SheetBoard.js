'use client'

import { useEffect, useMemo, useState } from 'react'
import SubNav from './SubNav'
import { formatDateId, formatRp } from '../../lib/affiliate-shopee/format'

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

  useEffect(() => { load() }, [sheet])

  const visible = useMemo(() => {
    const needle = q.trim().toLowerCase()
    if (!needle) return rows
    return rows.filter((row) => columns.some((col) => String(row[col.key] ?? '').toLowerCase().includes(needle)))
  }, [rows, q, columns])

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
      </p>
      {error ? <p style={{ color: 'var(--status-negative)', fontSize: 13 }}>{error}</p> : null}
      {notif ? <p style={{ color: 'var(--status-positive)', fontSize: 13 }}>{notif}</p> : null}

      <h2 className="widget-title aff-section-title">Report</h2>
      <div style={{ display: 'flex', gap: 8, margin: '0 0 12px' }}>
        <input
          value={q}
          onChange={(event) => setQ(event.target.value)}
          placeholder="Cari di tabel"
          style={{ ...inputStyle, maxWidth: 260 }}
        />
      </div>
      <div className="aff-sheet-scroller">
        <table className="aff-sheet-table">
          <thead>
            <tr>
              {columns.map((col) => <th key={col.key}>{col.label}</th>)}
            </tr>
          </thead>
          <tbody>
            {visible.length ? visible.map((row) => (
              <tr key={row.id || `${row.username}-${row.key || row.judul || row.hari}-${row.minggu_ke || ''}`}>
                {columns.map((col) => (
                  <td
                    key={col.key}
                    style={['notes', 'teks', 'link', 'url', 'sample_text', 'keterangan', 'aktivitas'].includes(col.key)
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

      {canInsert && inputs.length ? (
        <>
          <h2 className="widget-title aff-section-title">Input tracker</h2>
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
    </>
  )
}
