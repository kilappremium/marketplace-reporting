'use client'
import { useEffect, useState } from 'react'
import { formatGrowth, formatPct, formatRp } from '../../../lib/affiliate-shopee/format'

const PERIODS = [
  { id: 'this_week', label: 'Minggu ini' },
  { id: 'last_week', label: 'Minggu lalu' },
  { id: 'this_month', label: 'Bulan ini' },
  { id: 'last_month', label: 'Bulan lalu' },
]

function Kpi({ label, value, growth }) {
  return (
    <div className="widget-card" style={{ padding: 16 }}>
      <p style={{ margin: 0, fontSize: 12, color: 'var(--text-secondary)' }}>{label}</p>
      <p style={{ margin: '6px 0 0', fontSize: 22, fontWeight: 600 }}>{value}</p>
      <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--text-muted)' }}>{formatGrowth(growth)}</p>
    </div>
  )
}

export default function OverviewPage() {
  const [period, setPeriod] = useState('this_month')
  const [data, setData] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    setError('')
    fetch(`/api/affiliate-shopee/overview?period=${period}`, { cache: 'no-store' })
      .then((res) => res.json())
      .then((json) => {
        if (json.error) throw new Error(json.error)
        setData(json)
      })
      .catch((err) => setError(err.message))
  }, [period])

  const kpi = data?.kpi || {}
  const missing = data?.integrity?.missing_dashboard || []
  const recon = data?.integrity?.recon_pct

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
        <h1 className="text-page-title" style={{ margin: 0 }}>Overview Affiliate Shopee</h1>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {PERIODS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={period === item.id ? 'filter-toolbar-cta' : 'filter-toolbar-ghost'}
              onClick={() => setPeriod(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>
      {error ? <p style={{ color: 'var(--status-negative)' }}>{error}</p> : null}
      {missing.length ? (
        <p className="widget-card" style={{ padding: 12, marginBottom: 16, color: 'var(--status-warning, #EEB146)' }}>
          Dashboard AMS belum lengkap: {missing.join(', ')}
        </p>
      ) : null}
      {recon != null && recon > 0.05 ? (
        <p className="widget-card" style={{ padding: 12, marginBottom: 16 }}>
          Rekonsiliasi GMV produk vs dashboard {formatPct(recon)} (ambang 5%).
        </p>
      ) : null}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12 }}>
        <Kpi label="GMV" value={formatRp(kpi.gmv)} growth={data?.growth?.gmv} />
        <Kpi label="Pesanan" value={kpi.pesanan ?? '—'} growth={data?.growth?.pesanan} />
        <Kpi label="Komisi" value={formatRp(kpi.komisi)} growth={data?.growth?.komisi} />
        <Kpi label="ROI" value={kpi.roi == null ? '—' : kpi.roi.toFixed(2)} />
        <Kpi label="Net Profit" value={formatRp(kpi.net_profit)} />
        <Kpi label="Klik" value={kpi.klik ?? '—'} growth={data?.growth?.klik} />
        <Kpi label="CVR" value={formatPct(kpi.cvr)} />
        <Kpi label="AOV" value={formatRp(kpi.aov)} />
        <Kpi label="Affiliate aktif" value={kpi.affiliate_aktif ?? '—'} />
      </div>
      <p style={{ marginTop: 12, fontSize: 12, color: 'var(--text-muted)' }}>
        Coverage margin: {kpi.margin_coverage == null ? '—' : formatPct(kpi.margin_coverage)}.
        Funnel: reach {data?.funnel?.reach || 0} → dealing {data?.funnel?.dealing || 0} → posted {data?.funnel?.posted || 0} → video sales {data?.funnel?.video_sales || 0}.
      </p>
    </>
  )
}
