'use client'
import { useEffect, useState } from 'react'
import { formatGrowth, formatRp } from '../../../lib/affiliate-shopee/format'

export default function GrowthPage() {
  const [grain, setGrain] = useState('week')
  const [rows, setRows] = useState([])
  const [error, setError] = useState('')

  useEffect(() => {
    fetch(`/api/affiliate-shopee/growth?grain=${grain}`, { cache: 'no-store' })
      .then((res) => res.json())
      .then((json) => {
        if (json.error) throw new Error(json.error)
        setRows(json.rows || [])
      })
      .catch((err) => setError(err.message))
  }, [grain])

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, marginBottom: 16 }}>
        <h1 className="text-page-title" style={{ margin: 0 }}>Growth</h1>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className={grain === 'week' ? 'filter-toolbar-cta' : 'filter-toolbar-ghost'} onClick={() => setGrain('week')}>Per minggu</button>
          <button type="button" className={grain === 'month' ? 'filter-toolbar-cta' : 'filter-toolbar-ghost'} onClick={() => setGrain('month')}>Per bulan</button>
        </div>
      </div>
      {error ? <p style={{ color: 'var(--status-negative)' }}>{error}</p> : null}
      <div className="widget-card" style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
          <thead>
            <tr>
              {['Periode', 'GMV', 'WoW/MoM', 'Pesanan', 'Komisi'].map((h) => (
                <th key={h} style={{ textAlign: 'left', padding: '10px 12px', borderBottom: '1px solid var(--border-subtle)' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length ? rows.map((row) => (
              <tr key={row.periode}>
                <td style={{ padding: '10px 12px' }}>{String(row.periode).slice(0, 10)}</td>
                <td style={{ padding: '10px 12px' }}>{formatRp(row.gmv)}</td>
                <td style={{ padding: '10px 12px' }}>{formatGrowth(row.gmv_growth)}</td>
                <td style={{ padding: '10px 12px' }}>{row.pesanan}</td>
                <td style={{ padding: '10px 12px' }}>{formatRp(row.komisi)}</td>
              </tr>
            )) : (
              <tr><td colSpan={5} style={{ padding: 16, color: 'var(--text-muted)' }}>Belum ada data harian.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  )
}
