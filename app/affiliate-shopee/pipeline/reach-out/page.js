'use client'
import { useEffect, useState } from 'react'
import { todayWib } from '../../../../lib/affiliate-shopee/parse'
import { formatDateId } from '../../../../lib/affiliate-shopee/format'
import SubNav from '../../SubNav'

const TABS = [
  { href: '/affiliate-shopee/pipeline/reach-out', label: 'Reach out' },
  { href: '/affiliate-shopee/pipeline/dealing', label: 'Dealing' },
  { href: '/affiliate-shopee/pipeline/sample-order', label: 'Sample' },
  { href: '/affiliate-shopee/pipeline/posting', label: 'Posting' },
]

export default function ReachOutPage() {
  const [tanggal, setTanggal] = useState(todayWib())
  const [text, setText] = useState('')
  const [rows, setRows] = useState([])
  const [error, setError] = useState('')
  const [warnings, setWarnings] = useState([])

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

  async function save() {
    setError('')
    const preview = await fetch('/api/affiliate-shopee/reach-out', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ preview: true, text, tanggal }),
    }).then((res) => res.json())
    const res = await fetch('/api/affiliate-shopee/reach-out', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rows: preview.rows || [], source: 'paste' }),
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

  return (
    <>
      <SubNav items={TABS} />
      <h1 className="text-page-title" style={{ margin: '0 0 8px' }}>Reach out</h1>
      <p style={{ margin: '0 0 16px', fontSize: 13, color: 'var(--accent-primary)' }}>
        {rows.length.toLocaleString('id-ID')} baris dari spreadsheet.
      </p>
      {error ? <p style={{ color: 'var(--status-negative)' }}>{error}</p> : null}
      {warnings.length ? (
        <p style={{ color: 'var(--status-negative)' }}>
          Blacklist: {warnings.map((row) => row.username).join(', ')}
        </p>
      ) : null}
      <h2 className="widget-title aff-section-title">Report</h2>
      <div className="aff-sheet-scroller" style={{ marginBottom: 8 }}>
        <table className="aff-sheet-table">
          <thead>
            <tr>
              {['Tanggal', 'Username', 'Kategori', 'Status', ''].map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td>{formatDateId(row.tanggal)}</td>
                <td>{row.username}{row.is_blacklist ? ' ⚠' : ''}</td>
                <td>{row.kategori || '—'}</td>
                <td>{row.status}</td>
                <td>
                  <button type="button" className="filter-toolbar-ghost" onClick={() => setStatus(row.id, 'dealing')}>Dealing</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h2 className="widget-title aff-section-title">Input tracker</h2>
      <div className="widget-card" style={{ padding: 16, marginBottom: 16 }}>
        <label style={{ fontSize: 12 }}>Tanggal
          <input type="date" value={tanggal} onChange={(e) => setTanggal(e.target.value)} style={{ display: 'block', marginTop: 4, padding: 8 }} />
        </label>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="username + tab + kategori, satu baris per kreator"
          rows={4}
          style={{ width: '100%', marginTop: 8, padding: 10, borderRadius: 8 }}
        />
        <button type="button" className="filter-toolbar-cta" style={{ marginTop: 8 }} onClick={() => save().catch((err) => setError(err.message))}>
          Simpan reach out
        </button>
      </div>
    </>
  )
}
