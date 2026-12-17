'use client'
import { useEffect, useState } from 'react'

export default function MigrationIssuesPage() {
  const [rows, setRows] = useState([])
  const [error, setError] = useState('')

  function load() {
    fetch('/api/affiliate-shopee/issues', { cache: 'no-store' })
      .then((res) => res.json())
      .then((json) => {
        if (json.error) throw new Error(json.error)
        setRows(json.rows || [])
      })
      .catch((err) => setError(err.message))
  }

  useEffect(() => { load() }, [])

  return (
    <>
      <h1 className="text-page-title" style={{ margin: '0 0 8px' }}>To-do migrasi</h1>
      <p style={{ margin: '0 0 16px', fontSize: 13, color: 'var(--accent-primary)' }}>
        Data seed yang perlu keputusan admin.
      </p>
      {error ? <p style={{ color: 'var(--status-negative)' }}>{error}</p> : null}
      <div className="aff-sheet-scroller">
        <table className="aff-sheet-table">
          <thead>
            <tr>
              {['Sumber', 'Masalah', 'Nilai', 'Status'].map((label) => <th key={label}>{label}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td>{row.source}</td>
                <td>{row.issue}</td>
                <td>{row.value}</td>
                <td>{row.resolved ? 'Selesai' : 'Open'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}
