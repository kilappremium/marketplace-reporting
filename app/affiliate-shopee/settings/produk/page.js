'use client'
import { useEffect, useState } from 'react'

export default function ProductSettingsPage() {
  const [rows, setRows] = useState([])
  const [form, setForm] = useState({ nama_produk: '', sku: '', gross_margin_pct: '' })
  const [error, setError] = useState('')

  function load() {
    fetch('/api/affiliate-shopee/products?master=1', { cache: 'no-store' })
      .then((res) => res.json())
      .then((json) => {
        if (json.error) throw new Error(json.error)
        setRows(json.rows || [])
      })
      .catch((err) => setError(err.message))
  }

  useEffect(() => { load() }, [])

  async function save(event) {
    event.preventDefault()
    const res = await fetch('/api/affiliate-shopee/products', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        master: true,
        nama_produk: form.nama_produk,
        sku: form.sku,
        gross_margin_pct: form.gross_margin_pct === '' ? null : Number(form.gross_margin_pct),
      }),
    })
    const json = await res.json()
    if (!res.ok) {
      setError(json.error || 'Gagal simpan')
      return
    }
    setForm({ nama_produk: '', sku: '', gross_margin_pct: '' })
    load()
  }

  async function setMargin(row, value) {
    await fetch('/api/affiliate-shopee/products', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ master: true, id: row.id, nama_produk: row.nama_produk, sku: row.sku, gross_margin_pct: value === '' ? null : Number(value) }),
    })
    load()
  }

  return (
    <>
      <h1 className="text-page-title" style={{ margin: '0 0 8px' }}>Master produk</h1>
      <p style={{ fontSize: 13, color: 'var(--text-secondary)' }}>Gross margin diisi admin. Tanpa margin, net profit produk tampil sebagai –.</p>
      {error ? <p style={{ color: 'var(--status-negative)' }}>{error}</p> : null}
      <form onSubmit={save} className="widget-card" style={{ padding: 16, margin: '16px 0', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 8 }}>
        <input placeholder="Nama produk" value={form.nama_produk} onChange={(e) => setForm({ ...form, nama_produk: e.target.value })} style={{ padding: 8 }} />
        <input placeholder="SKU" value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} style={{ padding: 8 }} />
        <input placeholder="Gross margin %" value={form.gross_margin_pct} onChange={(e) => setForm({ ...form, gross_margin_pct: e.target.value })} style={{ padding: 8 }} />
        <button type="submit" className="filter-toolbar-cta">Tambah produk</button>
      </form>
      <div className="widget-card" style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
          <thead>
            <tr>
              {['Produk', 'SKU', 'Margin %'].map((h) => <th key={h} style={{ textAlign: 'left', padding: 10 }}>{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td style={{ padding: 10 }}>{row.nama_produk}</td>
                <td style={{ padding: 10 }}>{row.sku || '—'}</td>
                <td style={{ padding: 10 }}>
                  <input
                    defaultValue={row.gross_margin_pct ?? ''}
                    onBlur={(e) => setMargin(row, e.target.value)}
                    style={{ width: 80, padding: 6 }}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}
