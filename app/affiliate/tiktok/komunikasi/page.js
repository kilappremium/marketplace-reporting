'use client'
import { useEffect, useState } from 'react'
import TiktokNav from '../../TiktokNav'
import { KpiStage, fmt, pageShellStyle } from '../TiktokAffiliateUi'
import ExportButtons, { SUMMARY_COLUMNS, summaryRow } from '../../../../components/ExportButtons'

export default function TiktokKomunikasiPage() {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [q, setQ] = useState('')

  useEffect(() => {
    fetch('/api/tiktok-affiliate-conversations')
      .then((res) => res.json())
      .then((json) => {
        if (json.error) throw new Error(json.error)
        setData(json)
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false))
  }, [])

  const rows = (data?.conversations || []).filter((row) => (
    !q || String(row.username || '').toLowerCase().includes(q.toLowerCase())
  ))

  return (
    <div className="ds-page" style={pageShellStyle()}>
      <TiktokNav />
      <div className="glass-box" style={{
        padding: '16px 18px', marginBottom: 16,
        display: 'flex', justifyContent: 'flex-end', gap: 12, flexWrap: 'wrap',
        alignItems: 'center',
      }}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Cari username kreator"
            style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid var(--border-default)', fontSize: 12, minWidth: 220 }}
          />
          <ExportButtons
            filename="tiktok-affiliate-komunikasi"
            sheets={[
              {
                name: 'Ringkasan',
                columns: SUMMARY_COLUMNS,
                rows: [
                  summaryRow('Percakapan', Number(data?.total) || 0),
                  summaryRow('Belum dibaca', Number(data?.unread) || 0),
                ],
              },
              {
                name: 'Percakapan',
                columns: [
                  { label: 'Username', key: 'username' },
                  { label: 'ID percakapan', key: 'id' },
                  { label: 'Belum dibaca', value: (row) => Number(row.unread) || 0 },
                ],
                rows: rows,
              },
            ]}
            disabled={loading}
          />
        </div>
      </div>

      {error ? <p style={{ color: 'var(--status-negative)', fontSize: 13 }}>{error}</p> : null}

      <KpiStage
        lead={{ label: 'Percakapan', value: fmt(data?.total || 0) }}
        items={[
          { label: 'Belum dibaca', value: fmt(data?.unread || 0), sub: 'Unread Affiliate Center' },
        ]}
      />

      <div className="glass-box" style={{ padding: 8 }}>
        {loading ? (
          <p style={{ padding: 16, color: 'var(--accent-primary)', fontSize: 13 }}>Memuat percakapan...</p>
        ) : rows.length === 0 ? (
          <p style={{ padding: 16, color: 'var(--accent-primary)', fontSize: 13 }}>Tidak ada percakapan.</p>
        ) : rows.map((row) => (
          <div key={row.id} style={{
            display: 'flex', alignItems: 'center', gap: 12,
            padding: '10px 12px', borderBottom: '1px solid #FFF1F3',
          }}>
            {row.avatar ? (
              <img src={row.avatar} alt="" width={40} height={40}
                style={{ borderRadius: 99, objectFit: 'cover', background: 'var(--bg-elevated)' }} />
            ) : (
              <div style={{
                width: 40, height: 40, borderRadius: 99, background: 'var(--status-negative-bg)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                color: '#FE2C55', fontWeight: 600,
              }}>{(row.username || '?').slice(0, 1).toUpperCase()}</div>
            )}
            <div style={{ flex: 1, minWidth: 0 }}>
              <p style={{ margin: 0, fontWeight: 600, fontSize: 13 }}>{row.username || 'Kreator'}</p>
              <p style={{ margin: '2px 0 0', fontSize: 11, color: 'var(--accent-primary)' }}>ID percakapan {row.id}</p>
            </div>
            {row.unread > 0 ? (
              <span style={{
                minWidth: 22, height: 22, borderRadius: 99, background: '#FE2C55', color: 'var(--primary-foreground)',
                fontSize: 11, fontWeight: 600, display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                padding: '0 6px',
              }}>{row.unread}</span>
            ) : (
              <span style={{ fontSize: 11, color: 'var(--accent-primary)' }}>Dibaca</span>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
