'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ANALYSIS_ROLES } from '../../../lib/ai/roles.js'

function money(value) {
  const n = Number(value) || 0
  return `US$ ${n.toFixed(2)}`
}

function when(iso) {
  if (!iso) return '—'
  const date = new Date(iso.includes('T') ? iso : `${iso.replace(' ', 'T')}Z`)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleString('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function period(start, end) {
  if (!start || !end) return '—'
  return `${start} — ${end}`
}

function roleTitle(role) {
  return ANALYSIS_ROLES[role]?.title || 'Analisis website'
}

export default function AiUsagePage() {
  const [usage, setUsage] = useState(null)
  const [history, setHistory] = useState([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    Promise.all([
      fetch('/api/analysis/usage').then((res) => res.json().then((json) => ({ ok: res.ok, json }))),
      fetch('/api/analysis/history').then((res) => res.json().then((json) => ({ ok: res.ok, json }))),
    ])
      .then(([usageRes, historyRes]) => {
        if (cancelled) return
        if (!usageRes.ok) throw new Error(usageRes.json.error || 'Gagal memuat pemakaian AI.')
        if (!historyRes.ok) throw new Error(historyRes.json.error || 'Gagal memuat riwayat.')
        setUsage(usageRes.json)
        setHistory(historyRes.json.rows || [])
        setError('')
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || 'Gagal memuat pemakaian AI.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => { cancelled = true }
  }, [])

  const spent = Number(usage?.spent_usd) || 0
  const budget = Number(usage?.budget_usd) || 0
  const remaining = Number(usage?.remaining_usd) || 0
  const pct = budget > 0 ? Math.min(100, Math.round((spent / budget) * 100)) : 0

  return (
    <div className="page-stack" style={{ maxWidth: 880, margin: '0 auto', padding: '8px 0 40px' }}>
      <p style={{ margin: '0 0 16px', fontSize: 13, color: 'var(--text-muted)' }}>
        Jatah kredit tim. Semua anggota bisa melihat supaya pemakaian tidak habis di tengah bulan.{' '}
        <Link href="/website-sales" style={{ color: 'var(--accent-primary)' }}>Buka Website Report</Link>
      </p>

      {error ? <p className="ask-ai-error">{error}</p> : null}

      <div className="widget-card" style={{ padding: 24, marginBottom: 16 }}>
        <h2 className="text-panel-title" style={{ margin: '0 0 16px' }}>Bulan {usage?.month || '—'}</h2>
        {loading ? (
          <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>Memuat…</p>
        ) : (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 10, marginBottom: 16 }}>
              {[
                { label: 'Terpakai', value: money(spent) },
                { label: 'Batas bulan ini', value: money(budget) },
                { label: 'Sisa', value: money(remaining) },
                { label: 'Jumlah analisa', value: String(usage?.analyses ?? 0) },
              ].map((item) => (
                <div key={item.label} style={{ padding: '10px 14px', background: 'var(--bg-elevated)', borderRadius: 8, border: '1px solid var(--border-subtle)' }}>
                  <p style={{ margin: '0 0 2px', fontSize: 11, color: 'var(--text-muted)', fontWeight: 500 }}>{item.label}</p>
                  <p style={{ margin: 0, fontSize: 18, color: 'var(--text-primary)', fontWeight: 600 }}>{item.value}</p>
                </div>
              ))}
            </div>
            <div style={{ height: 8, borderRadius: 99, background: 'var(--bg-elevated)', overflow: 'hidden', border: '1px solid var(--border-subtle)' }}>
              <div style={{ width: `${pct}%`, height: '100%', background: 'var(--accent-primary)' }} />
            </div>
            <p style={{ margin: '8px 0 0', fontSize: 12, color: 'var(--text-muted)' }}>{pct}% dari batas US$ {budget.toFixed(0)}</p>
          </>
        )}
      </div>

      <div className="widget-card" style={{ padding: 24, marginBottom: 16 }}>
        <h2 className="text-panel-title" style={{ margin: '0 0 16px' }}>Per anggota</h2>
        {loading ? (
          <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>Memuat…</p>
        ) : !(usage?.by_user || []).length ? (
          <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>Belum ada analisa bulan ini.</p>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Anggota</th>
                <th className="is-num">Analisa</th>
              </tr>
            </thead>
            <tbody>
              {usage.by_user.map((row) => (
                <tr key={row.label}>
                  <td>{row.mine ? <strong>{row.label}</strong> : row.label}</td>
                  <td className="is-num">{row.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="widget-card" style={{ padding: 24 }}>
        <h2 className="text-panel-title" style={{ margin: '0 0 16px' }}>Riwayat (20 terakhir)</h2>
        {loading ? (
          <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>Memuat…</p>
        ) : !history.length ? (
          <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>Belum ada hasil tersimpan.</p>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Waktu</th>
                <th>Peran</th>
                <th>Jenis</th>
                <th>Periode</th>
                <th>Pembanding</th>
                <th>Model</th>
              </tr>
            </thead>
            <tbody>
              {history.map((row) => (
                <tr key={row.id}>
                  <td>{when(row.createdAt)}{row.mine ? ' · Anda' : ''}</td>
                  <td>{roleTitle(row.role)}</td>
                  <td>{row.kind === 'monthly' ? 'Monthly' : 'Weekly'}</td>
                  <td>{period(row.curStart, row.curEnd)}</td>
                  <td>{period(row.prevStart, row.prevEnd)}</td>
                  <td>{row.model || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
