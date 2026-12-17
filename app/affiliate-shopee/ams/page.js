'use client'
import { useState } from 'react'
import Link from 'next/link'
import { AMS_FORM_COLUMNS } from '../../../lib/affiliate-shopee/ams-import-map'
import { yesterdayWib } from '../../../lib/affiliate-shopee/parse'
import { formatRp } from '../../../lib/affiliate-shopee/format'

const inputStyle = {
  width: '100%',
  padding: '9px 12px',
  borderRadius: 8,
  border: '1px solid var(--border-default)',
  fontSize: 13,
  background: 'var(--bg-surface)',
  color: 'var(--text-primary)',
}

export default function AmsInputPage() {
  const [tanggal, setTanggal] = useState(yesterdayWib())
  const [form, setForm] = useState({})
  const [paste, setPaste] = useState('')
  const [preview, setPreview] = useState([])
  const [unknown, setUnknown] = useState([])
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function saveManual(event) {
    event.preventDefault()
    setSaving(true)
    setError('')
    setMsg('')
    try {
      const res = await fetch('/api/affiliate-shopee/ams', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tanggal, ...form, sumber: 'manual' }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Gagal simpan.')
      setMsg(json.summary || 'Tersimpan.')
      setForm({})
    } catch (err) {
      setError(err.message)
    }
    setSaving(false)
  }

  async function previewPaste() {
    setError('')
    const res = await fetch('/api/affiliate-shopee/ams', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ preview: true, text: paste, tanggal }),
    })
    const json = await res.json()
    if (!res.ok) {
      setError(json.error || 'Gagal parse.')
      return
    }
    setPreview(json.rows || [])
  }

  async function savePreview() {
    const valid = preview.filter((row) => !row.error)
    if (!valid.length) return
    setSaving(true)
    setError('')
    try {
      const res = await fetch('/api/affiliate-shopee/ams', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rows: valid, sumber: 'manual' }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Gagal simpan.')
      setMsg(json.summary || 'Tersimpan.')
      setPreview([])
      setPaste('')
    } catch (err) {
      setError(err.message)
    }
    setSaving(false)
  }

  async function importFile(event) {
    const file = event.target.files?.[0]
    if (!file) return
    setSaving(true)
    setError('')
    setMsg('')
    try {
      const body = new FormData()
      body.set('file', file)
      const res = await fetch('/api/affiliate-shopee/ams', { method: 'POST', body })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Gagal import.')
      setUnknown(json.unknown || [])
      setMsg(json.summary || 'Import selesai.')
    } catch (err) {
      setError(err.message)
    }
    setSaving(false)
    event.target.value = ''
  }

  return (
    <>
      <h1 className="text-page-title" style={{ margin: '0 0 8px' }}>Input data AMS</h1>
      <p style={{ margin: '0 0 16px', fontSize: 13, color: 'var(--accent-primary)' }}>
        Masuk ke tabel API Affiliate Shopee yang sudah ada. Prioritas: manual &gt; import &gt; API.{' '}
        <Link href="/affiliate-shopee/growth">Kembali ke Growth</Link>
      </p>
      {error ? <p style={{ color: 'var(--status-negative)' }}>{error}</p> : null}
      {msg ? <p style={{ color: 'var(--status-positive)' }}>{msg}</p> : null}
      {unknown.length ? (
        <p className="widget-card aff-empty">Kolom tidak dikenali: {unknown.join(', ')}</p>
      ) : null}

      <form onSubmit={saveManual} className="widget-card" style={{ padding: 16, marginBottom: 16, display: 'grid', gap: 10, gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }}>
        <label>
          <span style={{ fontSize: 12, fontWeight: 600 }}>Tanggal</span>
          <input type="date" value={tanggal} onChange={(e) => setTanggal(e.target.value)} style={inputStyle} />
        </label>
        {AMS_FORM_COLUMNS.filter((col) => col.key !== 'tanggal').map((col) => (
          <label key={col.key}>
            <span style={{ fontSize: 12, fontWeight: 600 }}>{col.label}</span>
            <input
              value={form[col.key] || ''}
              onChange={(e) => setForm((prev) => ({ ...prev, [col.key]: e.target.value }))}
              style={inputStyle}
              placeholder={col.kind === 'rp' ? 'Rp' : ''}
            />
          </label>
        ))}
        <div style={{ gridColumn: '1 / -1' }}>
          <button type="submit" disabled={saving} className="filter-toolbar-ghost">{saving ? 'Menyimpan…' : 'Simpan manual'}</button>
        </div>
      </form>

      <section className="widget-card" style={{ padding: 16, marginBottom: 16 }}>
        <p style={{ margin: '0 0 8px', fontWeight: 600 }}>Paste dari tabel AMS</p>
        <textarea value={paste} onChange={(e) => setPaste(e.target.value)} rows={6} style={{ ...inputStyle, fontFamily: 'inherit' }} placeholder="Tanggal · Penjualan · Produk Terjual · Pesanan · Klik · Estimasi Komisi · Total Pembeli · Pembeli Baru" />
        <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
          <button type="button" className="filter-toolbar-ghost" onClick={previewPaste}>Preview</button>
          <button type="button" className="filter-toolbar-ghost" disabled={!preview.length || saving} onClick={savePreview}>Simpan paste</button>
        </div>
        {preview.length ? (
          <div className="aff-sheet-scroller" style={{ marginTop: 12 }}>
            <table className="aff-sheet-table">
              <thead>
                <tr>{['Tanggal', 'Penjualan', 'Status'].map((label) => <th key={label}>{label}</th>)}</tr>
              </thead>
              <tbody>
                {preview.map((row) => (
                  <tr key={`${row.tanggal}-${row.index}`} style={row.error ? { background: 'var(--status-negative-soft, #fde8e8)' } : undefined}>
                    <td>{row.tanggal}</td>
                    <td>{formatRp(row.gmv)}</td>
                    <td>{row.error || 'OK'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>

      <section className="widget-card" style={{ padding: 16 }}>
        <p style={{ margin: '0 0 8px', fontWeight: 600 }}>Import file ekspor AMS (CSV / XLSX)</p>
        <input type="file" accept=".csv,.xlsx,.xls" onChange={importFile} disabled={saving} />
      </section>
    </>
  )
}
