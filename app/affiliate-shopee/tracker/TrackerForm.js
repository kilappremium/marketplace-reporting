'use client'
import { useEffect, useState } from 'react'
import { yesterdayWib } from '../../../lib/affiliate-shopee/parse'
import { formatDateId, formatRp } from '../../../lib/affiliate-shopee/format'
import SubNav from '../SubNav'

const TRACKER_TABS = [
  { href: '/affiliate-shopee/tracker/dashboard', label: 'Dashboard AMS' },
  { href: '/affiliate-shopee/tracker/produk', label: 'Produk' },
  { href: '/affiliate-shopee/tracker/video', label: 'Video' },
]

export default function TrackerForm({
  title,
  hint,
  endpoint,
  columns,
  extra = null,
  listKey = 'rows',
  statusTabs = null,
}) {
  const [tanggal, setTanggal] = useState(yesterdayWib())
  const [paste, setPaste] = useState('')
  const [preview, setPreview] = useState([])
  const [rows, setRows] = useState([])
  const [missing, setMissing] = useState([])
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [status, setStatus] = useState(statusTabs ? statusTabs[0].id : '')
  const [form, setForm] = useState({})

  function load() {
    const qs = new URLSearchParams()
    if (status) qs.set('status', status)
    fetch(`${endpoint}?${qs}`, { cache: 'no-store' })
      .then((res) => res.json())
      .then((json) => {
        if (json.error) throw new Error(json.error)
        setRows(json[listKey] || json.rows || [])
        setMissing(json.missing || [])
      })
      .catch((err) => setError(err.message))
  }

  useEffect(() => { load() }, [endpoint, status])

  async function runPreview() {
    setError('')
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ preview: true, text: paste, tanggal }),
    })
    const json = await res.json()
    if (!res.ok) throw new Error(json.error || 'Gagal parse.')
    setPreview(json.rows || [])
  }

  async function savePreview() {
    const valid = preview.filter((row) => !row.error)
    if (!valid.length) return
    setSaving(true)
    setError('')
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rows: valid, source: 'paste' }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Gagal simpan.')
      setPreview([])
      setPaste('')
      load()
    } catch (err) {
      setError(err.message)
    }
    setSaving(false)
  }

  async function saveForm(event) {
    event.preventDefault()
    setSaving(true)
    setError('')
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tanggal, ...form, source: 'form' }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Gagal simpan.')
      setForm({})
      load()
    } catch (err) {
      setError(err.message)
    }
    setSaving(false)
  }

  return (
    <>
      <SubNav items={TRACKER_TABS} />
      <h1 className="text-page-title" style={{ margin: '0 0 8px' }}>{title}</h1>
      <p style={{ margin: '0 0 16px', fontSize: 13, color: 'var(--text-secondary)' }}>{hint}</p>
      {error ? <p style={{ color: 'var(--status-negative)' }}>{error}</p> : null}
      {missing.length ? (
        <p style={{ fontSize: 13, marginBottom: 12 }}>Tanggal belum diisi bulan ini: {missing.join(', ')}</p>
      ) : null}
      {statusTabs ? (
        <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
          {statusTabs.map((tab) => (
            <button key={tab.id} type="button" className={status === tab.id ? 'filter-toolbar-cta' : 'filter-toolbar-ghost'} onClick={() => setStatus(tab.id)}>
              {tab.label}
            </button>
          ))}
        </div>
      ) : null}

      <div className="widget-card" style={{ padding: 16, marginBottom: 16 }}>
        <form onSubmit={saveForm} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10, marginBottom: 12 }}>
          <label style={{ fontSize: 12 }}>
            Tanggal
            <input type="date" value={tanggal} onChange={(e) => setTanggal(e.target.value)} style={{ display: 'block', width: '100%', marginTop: 4, padding: '8px 10px' }} />
          </label>
          {extra}
          {columns.filter((col) => col.input).map((col) => (
            <label key={col.key} style={{ fontSize: 12 }}>
              {col.label}
              <input
                value={form[col.key] || ''}
                onChange={(e) => setForm((prev) => ({ ...prev, [col.key]: e.target.value }))}
                style={{ display: 'block', width: '100%', marginTop: 4, padding: '8px 10px' }}
              />
            </label>
          ))}
          <div style={{ display: 'flex', alignItems: 'end' }}>
            <button type="submit" className="filter-toolbar-cta" disabled={saving}>{saving ? 'Menyimpan…' : 'Simpan baris'}</button>
          </div>
        </form>
        <textarea
          value={paste}
          onChange={(e) => setPaste(e.target.value)}
          placeholder="Paste TSV dari AMS / sheet di sini"
          rows={5}
          style={{ width: '100%', padding: 10, borderRadius: 8, border: '1px solid var(--border-default)', background: 'var(--bg-surface)', color: 'var(--text-primary)' }}
        />
        <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
          <button type="button" className="filter-toolbar-ghost" onClick={() => runPreview().catch((err) => setError(err.message))}>Preview paste</button>
          {preview.length ? (
            <button type="button" className="filter-toolbar-cta" disabled={saving} onClick={savePreview}>Simpan paste</button>
          ) : null}
        </div>
      </div>

      {preview.length ? (
        <div className="widget-card" style={{ overflowX: 'auto', marginBottom: 16 }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
            <thead>
              <tr>{preview[0] && Object.keys(preview[0]).filter((k) => k !== 'index').map((k) => <th key={k} style={{ textAlign: 'left', padding: 8 }}>{k}</th>)}</tr>
            </thead>
            <tbody>
              {preview.map((row) => (
                <tr key={row.index} style={{ background: row.error ? 'rgba(239,68,68,.12)' : undefined }}>
                  {Object.entries(row).filter(([k]) => k !== 'index').map(([k, v]) => (
                    <td key={k} style={{ padding: 8 }}>{String(v ?? '')}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      <div className="widget-card" style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
          <thead>
            <tr>
              {columns.map((col) => (
                <th key={col.key} style={{ textAlign: 'left', padding: '10px 12px', borderBottom: '1px solid var(--border-subtle)' }}>{col.label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length ? rows.map((row) => (
              <tr key={row.id}>
                {columns.map((col) => (
                  <td key={col.key} style={{ padding: '10px 12px' }}>
                    {col.format === 'rp' ? formatRp(row[col.key]) : col.format === 'date' ? formatDateId(row[col.key] || row.periode_start || row.tanggal) : (row[col.key] ?? '—')}
                  </td>
                ))}
              </tr>
            )) : (
              <tr><td colSpan={columns.length} style={{ padding: 16, color: 'var(--text-muted)' }}>Belum ada data.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  )
}
