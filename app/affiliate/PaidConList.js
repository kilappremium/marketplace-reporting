'use client'
import { useState } from 'react'
import { growthToneOf } from '../../components/ui'
import { statusTone } from '../../lib/susi/constants'
import { computePaidCon, formatPaidConValue } from '../../lib/susi/paidCon'

const STATUS_SHORT = {
  'STRONG PAID CANDIDATE': 'Strong',
  'PAID CANDIDATE': 'Candidate',
  MONITOR: 'Monitor',
  'NOT YET': 'Not yet',
}

function compactRp(value) {
  const n = Number(value) || 0
  const abs = Math.abs(n)
  if (abs >= 1e6) {
    return `Rp ${(n / 1e6).toLocaleString('id-ID', { maximumFractionDigits: 1 })} jt`
  }
  return formatPaidConValue('total_gmv', n)
}

function growthLabel(value) {
  const n = Number(value) || 0
  const pct = Math.abs(n) <= 1 ? n * 100 : n
  const sign = pct > 0 ? '+' : ''
  return `${sign}${pct.toFixed(1)}%`
}

function notesOf(row) {
  const existing = String(row.notes || '').trim()
  if (existing) return existing
  return computePaidCon(row).notes || ''
}

function noteColor(part) {
  const text = String(part || '').toLowerCase()
  if (/declining|low /.test(text)) return 'var(--status-negative)'
  if (/needs improvement|moderate/.test(text)) return 'var(--text-secondary)'
  if (/strong|stable gmv|good /.test(text)) return 'var(--status-positive)'
  return 'var(--accent-primary)'
}

function NotesLine({ notes }) {
  const parts = String(notes || '').split(' · ').map((part) => part.trim()).filter(Boolean)
  if (!parts.length) return null
  return (
    <p style={{
      margin: 0,
      fontSize: 12,
      lineHeight: 1.5,
      display: 'flex',
      flexWrap: 'wrap',
      gap: '4px 10px',
    }}>
      {parts.map((part) => (
        <span key={part} style={{ color: noteColor(part), fontWeight: 600 }}>{part}</span>
      ))}
    </p>
  )
}

function PassDot({ ok, label }) {
  const pass = String(ok).toUpperCase() === 'PASS'
  return (
    <span title={`${label}: ${pass ? 'PASS' : 'FAIL'}`} style={{
      width: 8, height: 8, borderRadius: 99, display: 'inline-block',
      background: pass ? 'var(--status-positive)' : 'var(--border-default)',
    }} />
  )
}

export default function PaidConList({ rows, loading, error, onEdit, onRemove }) {
  const [openId, setOpenId] = useState('')

  if (loading) return <p style={{ padding: '28px 8px', color: 'var(--accent-primary)', fontSize: 13 }}>Memuat data...</p>
  if (error) return <p style={{ padding: '28px 8px', color: 'var(--status-negative)', fontSize: 13 }}>{error}</p>
  if (!rows.length) return <p style={{ padding: '28px 8px', color: 'var(--accent-primary)', fontSize: 13 }}>Belum ada data.</p>

  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <style>{`
        .paid-con-row {
          display: grid;
          grid-template-columns: minmax(140px, 1.5fr) 110px 72px 70px 110px 100px;
          gap: 12px;
          align-items: center;
        }
        @media (max-width: 820px) {
          .paid-con-row { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
          .paid-con-head { display: none; }
        }
        @media (max-width: 389px) {
          .paid-con-row { grid-template-columns: minmax(0, 1fr); }
        }
      `}</style>
      <div
        className="paid-con-row paid-con-head"
        style={{
          padding: '8px 16px',
          color: 'var(--accent-primary)',
          fontSize: 11,
          fontWeight: 500,
          letterSpacing: 0,
        }}
      >
        <span>Creator</span>
        <span>Total GMV</span>
        <span>Growth</span>
        <span title="GMV · Productive · Stability">Pass</span>
        <span>Status</span>
        <span>Offer video</span>
      </div>
      {rows.map((row) => {
        const open = openId === row.id
        const tone = statusTone(row.status)
        const growth = Number(row.growth_gmv) || 0
        const notes = notesOf(row)
        return (
          <div key={row.id} className="glass-box" style={{
            overflow: 'hidden',
          }}>
            <button
              type="button"
              onClick={() => setOpenId(open ? '' : row.id)}
              className="paid-con-row"
              style={{
                width: '100%', border: 'none', background: 'transparent', cursor: 'pointer',
                padding: notes ? '14px 16px 6px' : '14px 16px', textAlign: 'left', fontFamily: 'inherit',
              }}
            >
              <div>
                <p style={{ margin: 0, fontWeight: 600, fontSize: 14, color: 'var(--text-primary)' }}>{row.username}</p>
                <p style={{ margin: '3px 0 0', fontSize: 12, color: 'var(--accent-primary)' }}>{row.month || '—'}</p>
              </div>
              <p style={{ margin: 0, fontWeight: 600, fontSize: 14 }}>{compactRp(row.total_gmv)}</p>
              <p style={{
                margin: 0, fontSize: 13, fontWeight: 600,
                color: growthToneOf(growth).color,
              }}>{growthLabel(row.growth_gmv)}</p>
              <div style={{ display: 'flex', gap: 5, alignItems: 'center' }} title="GMV · Productive · Stability">
                <PassDot ok={row.gmv_performance} label="GMV" />
                <PassDot ok={row.productive_content} label="Productive" />
                <PassDot ok={row.gmv_stability} label="Stability" />
                <span style={{ fontSize: 12, color: 'var(--accent-primary)' }}>{row.total_pass || 0}</span>
              </div>
              <span style={{
                fontSize: 11, fontWeight: 600, padding: '4px 8px', borderRadius: 8,
                background: tone.background, color: tone.color, justifySelf: 'start',
              }}>
                {STATUS_SHORT[row.status] || row.status || '—'}
              </span>
              <p style={{ margin: 0, fontSize: 12, color: 'var(--accent-primary)' }}>
                {(row.offer_video || '').replace(' / SOW', '') || '—'}
              </p>
            </button>
            {notes ? (
              <div style={{ padding: open ? '0 16px 8px' : '0 16px 12px' }}>
                <NotesLine notes={notes} />
              </div>
            ) : null}

            {open ? (
              <div style={{
                padding: '0 16px 16px', borderTop: '1px solid var(--border-subtle)',
                display: 'grid', gap: 12,
              }}>
                <div style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 120px), 1fr))',
                  gap: 12, paddingTop: 14, fontSize: 12,
                }}>
                  {[
                    ['GMV bulan 1', compactRp(row.gmv_month_1)],
                    ['GMV bulan 2', compactRp(row.gmv_month_2)],
                    ['Stability', formatPaidConValue('gmv_stability_score', row.gmv_stability_score)],
                    ['Productive', formatPaidConValue('productive_rate', row.productive_rate)],
                    ['Konten', `${row.total_content || 0} · ${row.drive_sales || 0} sales`],
                    ['Avg / konten', compactRp(row.avg_gmv_content)],
                    ['Level', row.benchmark_level || '—'],
                    ['Live', (row.offer_live || '—').replace(' / session', '')],
                  ].map(([label, value]) => (
                    <div key={label}>
                      <p style={{ margin: 0, color: 'var(--accent-primary)' }}>{label}</p>
                      <p style={{ margin: '3px 0 0', fontWeight: 600, color: 'var(--text-primary)' }}>{value}</p>
                    </div>
                  ))}
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" onClick={() => onEdit(row)} style={{
                    border: 'none', background: '#FFF7ED', color: 'var(--text-secondary)',
                    padding: '7px 12px', borderRadius: 8, cursor: 'pointer', fontSize: 12, fontWeight: 600,
                  }}>Ubah</button>
                  <button type="button" onClick={() => onRemove(row)} style={{
                    border: 'none', background: 'transparent', color: 'var(--accent-primary)',
                    padding: '7px 12px', borderRadius: 8, cursor: 'pointer', fontSize: 12,
                  }}>Hapus</button>
                </div>
              </div>
            ) : null}
          </div>
        )
      })}
    </div>
  )
}
