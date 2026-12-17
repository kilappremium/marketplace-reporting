'use client'

import { Suspense, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import dynamic from 'next/dynamic'
import ExportButtons, { SUMMARY_COLUMNS, summaryRow } from '../../../components/ExportButtons'
import { KpiStage } from '../../../components/ui'
import { ChartSkeleton } from '../../../components/dashboard/chart-card'
import { formatCount, formatGrowth, formatRoi, formatRp } from '../../../lib/affiliate-shopee/format'
import { rangeDayCount } from '../../../lib/marketplace/pengunjungPeriode'

const AmsTrendChart = dynamic(
  () => import('../../affiliate/AmsCharts').then((mod) => mod.AmsTrendChart),
  { ssr: false, loading: () => <ChartSkeleton minHeight={320} /> },
)

const CHANNELS = [
  { id: 'AllChannel', label: 'Semua' },
  { id: 'LiveStreaming', label: 'Shopee Live' },
  { id: 'ShopeeVideo', label: 'Shopee Video' },
  { id: 'SocialMedia', label: 'Media Sosial' },
]

const PRESETS = [
  { id: 'today', label: 'Hari ini' },
  { id: 'yesterday', label: 'Kemarin' },
  { id: '7d', label: '7 hari terakhir' },
  { id: '30d', label: '30 hari terakhir' },
  { id: 'this_week', label: 'Minggu ini' },
  { id: 'last_week', label: 'Minggu lalu' },
  { id: 'this_month', label: 'Bulan ini' },
  { id: 'last_month', label: 'Bulan lalu' },
  { id: 'custom', label: 'Custom' },
]

const AMS_METRICS = [
  { id: 'sales', label: 'Penjualan', kind: 'rp' },
  { id: 'items', label: 'Produk Terjual', kind: 'count' },
  { id: 'orders', label: 'Pesanan', kind: 'count' },
  { id: 'clicks', label: 'Klik', kind: 'count' },
  { id: 'commission', label: 'Estimasi Komisi', kind: 'rp' },
  { id: 'roi', label: 'ROI', kind: 'roi' },
  { id: 'buyers', label: 'Total Pembeli', kind: 'count', approx: true },
  { id: 'newBuyers', label: 'Pembeli Baru', kind: 'count', approx: true },
]

const EXTRA_METRICS = [
  { id: 'social_view', label: 'View media sosial', kind: 'count' },
  { id: 'social_gmv', label: 'GMV media sosial', kind: 'rp' },
  { id: 'video_baru_gmv', label: 'GMV video baru', kind: 'rp' },
  { id: 'video_lama_gmv', label: 'GMV video lama', kind: 'rp' },
]

function fmtMetric(kind, value) {
  if (value == null) return '—'
  if (kind === 'rp') return formatRp(value)
  if (kind === 'roi') return Number(value).toLocaleString('id-ID', { maximumFractionDigits: 2 })
  return formatCount(value)
}

function growthPct(curr, prev) {
  if (!prev) return null
  return ((Number(curr) - Number(prev)) / Number(prev)) * 100
}

function heatClass(growth) {
  if (growth == null) return ''
  const n = Number(growth)
  if (!Number.isFinite(n) || n === 0) return ''
  return n > 0 ? 'aff-heat-up' : 'aff-heat-down'
}

function GrowthBoard() {
  const params = useSearchParams()
  const router = useRouter()
  const period = params.get('period') || '7d'
  const channel = CHANNELS.some((item) => item.id === params.get('channel')) ? params.get('channel') : 'AllChannel'
  const grain = ['day', 'week', 'month'].includes(params.get('grain')) ? params.get('grain') : 'day'
  const metric = AMS_METRICS.some((item) => item.id === params.get('metric')) ? params.get('metric') : 'sales'
  const dual = params.get('dual') === '1'
  const table = params.get('table') === 'month' ? 'month' : 'week'
  const from = params.get('from') || ''
  const to = params.get('to') || ''
  const compareStart = params.get('compareStart') || ''
  const compareEnd = params.get('compareEnd') || ''
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [copyOk, setCopyOk] = useState(false)

  function setQuery(next) {
    const search = new URLSearchParams(params.toString())
    for (const [key, value] of Object.entries(next)) {
      if (value == null || value === '') search.delete(key)
      else search.set(key, String(value))
    }
    router.replace(`/affiliate-shopee/growth?${search.toString()}`)
  }

  useEffect(() => {
    setError('')
    const qs = new URLSearchParams({ period, channel, grain, metric })
    if (from && to) {
      qs.set('from', from)
      qs.set('to', to)
    }
    if (compareStart && compareEnd) {
      qs.set('compareStart', compareStart)
      qs.set('compareEnd', compareEnd)
    }
    fetch(`/api/affiliate-shopee/growth?${qs}`, { cache: 'no-store' })
      .then((res) => res.json())
      .then((json) => {
        if (json.error) throw new Error(json.error)
        setData(json)
      })
      .catch((err) => setError(err.message))
  }, [period, channel, grain, metric, from, to, compareStart, compareEnd])

  const metrics = data?.metrics || {}
  const previous = data?.previous || {}
  const days = rangeDayCount(data?.from, data?.to)
  const meta = AMS_METRICS.find((item) => item.id === metric) || AMS_METRICS[0]
  const cards = AMS_METRICS.map((item) => ({
    key: item.id,
    label: item.approx ? `${item.label} ≈` : item.label,
    value: fmtMetric(item.kind, metrics[item.id]),
    growth: growthPct(metrics[item.id], previous[item.id]),
    href: `/affiliate-shopee/growth?${new URLSearchParams({ ...Object.fromEntries(params.entries()), metric: item.id }).toString()}`,
    sub: item.approx ? 'jumlah harian' : null,
  }))

  const chartRows = useMemo(() => {
    const rows = data?.chart || data?.daily || []
    return rows.map((row, index) => ({
      label: row.label || String(row.tanggal || row.periode).slice(5),
      value: Number(row[metric] ?? row.sales) || 0,
      compare: Number(row.compare) || Number(data?.daily?.[index]?.compare) || 0,
      dual: dual ? Number(row.commission || 0) : undefined,
      sumber: row.sumber,
    }))
  }, [data, metric, dual])

  const tableRows = table === 'month' ? (data?.monthly || []) : (data?.weekly || [])

  async function copyTable() {
    const header = ['Metrik', ...tableRows.map((row) => String(row.periode).slice(0, 10))]
    const lines = [header.join('\t')]
    for (const item of AMS_METRICS) {
      lines.push([item.label, ...tableRows.map((row) => `${fmtMetric(item.kind, row[item.id])} ${formatGrowth(growthPct(row[item.id], tableRows[tableRows.indexOf(row) - 1]?.[item.id]) / 100)}`)].join('\t'))
    }
    await navigator.clipboard.writeText(lines.join('\n'))
    setCopyOk(true)
    setTimeout(() => setCopyOk(false), 1500)
  }

  return (
    <>
      <style>{`
        .ams-head { display:flex; justify-content:space-between; align-items:flex-start; gap:16px; flex-wrap:wrap; margin-bottom:16px; }
        .ams-filters { display:flex; gap:10px; flex-wrap:wrap; align-items:stretch; }
        .ams-field { display:flex; flex-direction:column; gap:4px; background:var(--bg-surface); border:1px solid var(--border-default); border-radius:10px; padding:8px 12px; min-width:160px; }
        .ams-field-label { font-size:11px; color:var(--text-muted); font-weight:500; }
        .ams-field select, .ams-field input { border:none; background:transparent; font-size:13px; font-weight:600; color:var(--text-primary); outline:none; }
        .ams-tablist { display:flex; gap:6px; background:var(--border-default); padding:4px; border-radius:10px; flex-wrap:wrap; }
        .ams-tab { border:none; background:transparent; cursor:pointer; font-size:13px; padding:8px 16px; border-radius:8px; color:var(--accent-primary); font-weight:500; }
        .ams-tab.active { background:var(--bg-surface); color:var(--accent-primary); font-weight:600; box-shadow:0 1px 2px rgba(37,10,51,0.06); }
      `}</style>

      <div className="ams-head">
        <div>
          <h1 className="text-page-title" style={{ margin: 0 }}>Growth</h1>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--accent-primary)' }}>
            Metrik AMS Shopee · {data?.from || '—'} — {data?.to || '—'}
          </p>
        </div>
        <div className="ams-filters">
          <label className="ams-field">
            <span className="ams-field-label">Periode ini</span>
            <select value={period} onChange={(e) => setQuery({ period: e.target.value, from: '', to: '' })}>
              {PRESETS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
            </select>
          </label>
          {period === 'custom' ? (
            <label className="ams-field">
              <span className="ams-field-label">Rentang</span>
              <div style={{ display: 'flex', gap: 6 }}>
                <input type="date" value={from} onChange={(e) => setQuery({ from: e.target.value, period: 'custom' })} />
                <input type="date" value={to} onChange={(e) => setQuery({ to: e.target.value, period: 'custom' })} />
              </div>
            </label>
          ) : null}
          <label className="ams-field">
            <span className="ams-field-label">Pembanding</span>
            <div style={{ display: 'flex', gap: 6 }}>
              <input type="date" value={compareStart} onChange={(e) => setQuery({ compareStart: e.target.value })} />
              <input type="date" value={compareEnd} onChange={(e) => setQuery({ compareEnd: e.target.value })} />
            </div>
          </label>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <Link href="/affiliate-shopee/ams" className="filter-toolbar-ghost" style={{ textDecoration: 'none' }}>Input data AMS</Link>
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
        <div className="ams-tablist">
          {CHANNELS.map((item) => (
            <button key={item.id} type="button" className={`ams-tab${channel === item.id ? ' active' : ''}`} onClick={() => setQuery({ channel: item.id })}>
              {item.label}
            </button>
          ))}
        </div>
        <div className="ams-tablist">
          {[
            { id: 'day', label: 'Harian' },
            { id: 'week', label: 'Mingguan' },
            { id: 'month', label: 'Bulanan' },
          ].map((item) => (
            <button key={item.id} type="button" className={`ams-tab${grain === item.id ? ' active' : ''}`} onClick={() => setQuery({ grain: item.id })}>
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {error ? <p style={{ color: 'var(--status-negative)' }}>{error}</p> : null}

      <KpiStage days={days} lead={cards[0]} items={cards.slice(1)} hint={data?.buyers_approx ? 'Total Pembeli & Pembeli Baru ≈ jumlah harian (1 pembeli bisa muncul di beberapa hari).' : null} />

      {data?.missing?.length ? (
        <p className="widget-card aff-empty" style={{ margin: '12px 0' }}>
          {data.missing.length} hari belum ada data AMS → <Link href="/affiliate-shopee/ams">Input / Import</Link>
        </p>
      ) : null}
      {data?.sourceMix ? (
        <p style={{ margin: '0 0 12px', fontSize: 12, color: 'var(--text-muted)' }}>
          API {data.sourceMix.api || 0} hari · Import {data.sourceMix.import || 0} hari · Manual {data.sourceMix.manual || 0} hari
        </p>
      ) : null}

      <AmsTrendChart
        title={`${meta.label} tren`}
        data={chartRows}
        metricKey="value"
        compareKey="compare"
        dualKey={dual ? 'dual' : undefined}
        metricLabel={meta.label}
        dualLabel="Estimasi Komisi"
        formatValue={(value) => fmtMetric(meta.kind, value)}
        empty={!chartRows.length}
        legend={(
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <select value={metric} onChange={(e) => setQuery({ metric: e.target.value })} style={{ fontSize: 13 }}>
              {AMS_METRICS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
            </select>
            <button type="button" className="filter-toolbar-ghost" onClick={() => setQuery({ dual: dual ? '' : '1' })}>
              {dual ? '1 metrik' : 'Tampil 2 metrik'}
            </button>
            <ExportButtons
              filename={`growth-ams-${data?.from || ''}-${data?.to || ''}`}
              sheets={[
                {
                  name: 'Ringkasan',
                  columns: SUMMARY_COLUMNS,
                  rows: cards.map((card) => summaryRow(card.label, metrics[card.key], previous[card.key], card.growth)),
                },
                {
                  name: table === 'month' ? 'Bulanan' : 'Mingguan',
                  columns: [{ key: 'periode', label: 'Periode' }, ...AMS_METRICS.map((item) => ({ key: item.id, label: item.label }))],
                  rows: tableRows,
                },
              ]}
              disabled={!data}
            />
            <button type="button" className="filter-toolbar-ghost" onClick={copyTable}>{copyOk ? 'Tersalin' : 'Copy tabel'}</button>
          </div>
        )}
      />

      <section className="ds-table-card" style={{ marginTop: 12 }}>
        <header className="ds-table-head" style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
          <h2 className="widget-title">Tabel growth</h2>
          <div className="ams-tablist">
            <button type="button" className={`ams-tab${table === 'week' ? ' active' : ''}`} onClick={() => setQuery({ table: 'week' })}>Per Minggu</button>
            <button type="button" className={`ams-tab${table === 'month' ? ' active' : ''}`} onClick={() => setQuery({ table: 'month' })}>Per Bulan</button>
          </div>
        </header>
        <div className="aff-heat-wrap">
          <table className="aff-heat">
            <thead>
              <tr>
                <th>Metrik</th>
                {tableRows.map((row) => (
                  <th key={row.periode}>{String(row.periode).slice(0, 10)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {AMS_METRICS.map((item) => (
                <tr key={item.id}>
                  <td>{item.approx ? `${item.label} ≈` : item.label}</td>
                  {tableRows.map((row, index) => {
                    const growth = growthPct(row[item.id], tableRows[index - 1]?.[item.id])
                    return (
                      <td key={row.periode} className={heatClass(growth)}>
                        <span className="aff-heat-cell">
                          <small>{fmtMetric(item.kind, row[item.id])}</small>
                          <strong>{growth == null ? '—' : `${growth > 0 ? '+' : ''}${growth.toFixed(1)}%`}</strong>
                        </span>
                      </td>
                    )
                  })}
                </tr>
              ))}
              {EXTRA_METRICS.map((item) => (
                <tr key={item.id}>
                  <td>{item.label}</td>
                  {(data?.extra_rows || []).map((row) => (
                    <td key={row.periode}>
                      <small>{fmtMetric(item.kind, row[item.id])}</small>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {!tableRows.length ? <p className="aff-empty">Belum ada data AMS.</p> : null}
        </div>
      </section>
    </>
  )
}

export default function GrowthPage() {
  return (
    <Suspense fallback={<p className="aff-empty">Memuat growth…</p>}>
      <GrowthBoard />
    </Suspense>
  )
}
