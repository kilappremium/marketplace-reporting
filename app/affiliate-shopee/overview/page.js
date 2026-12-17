'use client'

import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  ChartCard,
  CHART_AXIS,
  CHART_GRID,
  CHART_LEGEND_PROPS,
  CHART_LINE_CURSOR,
  CHART_MARGIN,
  CHART_TICK,
  CHART_TOOLTIP_PROPS,
  chartBarProps,
  chartLineProps,
  formatChartAxis,
} from '../../../components/dashboard/chart-card'
import { DataTable, FilterPill, FilterSegGroup, FilterToolbar, FilterToolbarRow, KpiCard } from '../../../components/dashboard'
import { formatCount, formatGrowth, formatPct, formatRoi, formatRp } from '../../../lib/affiliate-shopee/format'

const PERIODS = [
  { id: 'this_week', label: 'Minggu ini' },
  { id: 'last_week', label: 'Minggu lalu' },
  { id: 'this_month', label: 'Bulan ini' },
  { id: 'last_month', label: 'Bulan lalu' },
]

function Spark({ values }) {
  if (!values?.length) return null
  const max = Math.max(...values, 1)
  const min = Math.min(...values, 0)
  const span = max - min || 1
  const pts = values.map((value, index) => {
    const x = (index / Math.max(values.length - 1, 1)) * 64
    const y = 20 - ((value - min) / span) * 18
    return `${x},${y}`
  }).join(' ')
  return (
    <svg className="aff-spark" width="64" height="22" aria-hidden="true">
      <polyline fill="none" stroke="currentColor" strokeWidth="1.5" points={pts} />
    </svg>
  )
}

function emptyLabel(kind) {
  return `Belum ada ${kind} untuk periode ini → Input sekarang`
}

function CompletenessCard({ item }) {
  if (!item) return null
  return (
    <Link href={item.href} className="widget-card aff-pipeline-item" style={{ textDecoration: 'none', color: 'inherit' }}>
      <p className="aff-pipe-label">{item.label}</p>
      <p className="aff-pipe-value" style={{ fontSize: 16 }}>
        {item.last ? `Terakhir ${item.last.slice(8, 10)}/${item.last.slice(5, 7)}` : 'Belum diisi'}
      </p>
      <p className="aff-pipe-label">{item.empty_this_week} hari kosong minggu ini</p>
    </Link>
  )
}

export default function OverviewPage() {
  const [period, setPeriod] = useState('this_month')
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    setLoading(true)
    setError('')
    fetch(`/api/affiliate-shopee/overview?period=${period}`, { cache: 'no-store' })
      .then((res) => res.json())
      .then((json) => {
        if (json.error) throw new Error(json.error)
        setData(json)
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false))
  }, [period])

  const kpi = data?.kpi || {}
  const spark = data?.spark || []
  const hasApi = Boolean(data?.has_api ?? data?.has_ams)
  const completeness = data?.completeness || data?.integrity?.completeness

  const trend = useMemo(() => {
    const prev = data?.series?.daily_prev || []
    return (data?.series?.daily || []).map((row, index) => ({
      label: String(row.tanggal).slice(5),
      gmv: Number(row.gmv) || 0,
      komisi: Number(row.komisi) || 0,
      prev: Number(prev[index]?.gmv) || 0,
    }))
  }, [data])

  const videoBars = useMemo(() => {
    const byPeriod = {}
    for (const row of data?.series?.video_weekly || []) {
      const key = String(row.periode).slice(0, 10)
      if (!byPeriod[key]) byPeriod[key] = { label: key.slice(5), baru: 0, lama: 0, none: 0 }
      const status = row.status === 'baru' ? 'baru' : row.status === 'lama' ? 'lama' : 'none'
      byPeriod[key][status] += Number(row.gmv) || 0
    }
    return Object.values(byPeriod)
  }, [data])

  const funnelBars = [
    { name: 'Reach', value: data?.funnel?.reach || 0 },
    { name: 'Dealing', value: data?.funnel?.dealing || 0 },
    { name: 'Sample', value: data?.funnel?.sample_sent || 0 },
    { name: 'Posted', value: data?.funnel?.posted || 0 },
    { name: 'Video sales', value: data?.funnel?.video_sales || 0 },
  ]

  return (
    <>
      <FilterToolbar stacked>
        <FilterToolbarRow>
          <div style={{ flex: 1, minWidth: 220 }}>
            <h1 className="text-page-title" style={{ margin: 0 }}>Overview</h1>
            <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--accent-primary)' }}>
              Rekapan seluruh tracker Affiliate Shopee.
            </p>
          </div>
          <FilterSegGroup id="aff-ov-period" label="Periode">
            {PERIODS.map((item) => (
              <FilterPill key={item.id} active={period === item.id} onClick={() => setPeriod(item.id)}>
                {item.label}
              </FilterPill>
            ))}
          </FilterSegGroup>
        </FilterToolbarRow>
      </FilterToolbar>
      {error ? <p style={{ color: 'var(--status-negative)' }}>{error}</p> : null}

      {!hasApi && !loading ? (
        <p className="widget-card aff-empty">
          Belum ada data API Affiliate Shopee untuk periode ini.
        </p>
      ) : null}
      <div className="aff-kpi-row">
        <KpiCard label="GMV toko" value={hasApi || loading ? formatRp(kpi.gmv) : '—'} growth={data?.growth?.gmv} href="/affiliate-shopee/growth?metric=gmv" sub={<Spark values={spark} />} />
        <KpiCard label="Komisi" value={hasApi || loading ? formatRp(kpi.komisi) : '—'} growth={data?.growth?.komisi} href="/affiliate-shopee/growth?metric=komisi" />
        <KpiCard label="ROI" value={formatRoi(kpi.roi)} href="/affiliate-shopee/growth?metric=roi" />
        <KpiCard label="Net Profit" value={formatRp(kpi.net_profit)} href="/affiliate-shopee/growth?metric=net_profit" sub={kpi.margin_coverage == null ? null : `Coverage margin ${formatPct(kpi.margin_coverage)}`} />
        <KpiCard label="View media sosial" value={formatCount(kpi.social_view)} growth={data?.growth?.social_view} href="/affiliate-shopee/growth?metric=social_view" />
        <KpiCard label="GMV media sosial" value={formatRp(kpi.social_gmv)} growth={data?.growth?.social_gmv} href="/affiliate-shopee/growth?metric=social_gmv" />
        <KpiCard label="GMV video baru" value={formatRp(kpi.video_baru_gmv)} growth={data?.growth?.video_baru_gmv} href="/affiliate-shopee/growth?metric=video_baru_gmv" />
        <KpiCard label="Creator aktif" value={formatCount(kpi.affiliate_aktif)} />
      </div>

      <div className="aff-split-8-4">
        <ChartCard title="Tren GMV toko" subtitle="Garis putus-putus = periode lalu · sumber API Affiliate" empty={!trend.length} emptyLabel={emptyLabel('data API Affiliate Shopee')} minHeight={280}>
          <ResponsiveContainer width="100%" height={280}>
            <LineChart data={trend} margin={CHART_MARGIN}>
              <CartesianGrid {...CHART_GRID} />
              <XAxis dataKey="label" tick={CHART_TICK} {...CHART_AXIS} />
              <YAxis tickFormatter={formatChartAxis} tick={CHART_TICK} {...CHART_AXIS} width={56} />
              <Tooltip {...CHART_TOOLTIP_PROPS} cursor={CHART_LINE_CURSOR} formatter={(value) => formatRp(value)} />
              <Legend {...CHART_LEGEND_PROPS} />
              <Line {...chartLineProps(0)} dataKey="gmv" name="GMV" stroke="var(--chart-brand)" />
              <Line {...chartLineProps(1)} dataKey="prev" name="Periode lalu" stroke="var(--text-muted)" strokeDasharray="4 4" />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>
        <ChartCard title="Funnel creator" empty={funnelBars.every((row) => !row.value)} emptyLabel="Belum ada data pipeline." minHeight={280}>
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={funnelBars} layout="vertical" margin={CHART_MARGIN}>
              <CartesianGrid {...CHART_GRID} />
              <XAxis type="number" tickFormatter={formatChartAxis} tick={CHART_TICK} {...CHART_AXIS} />
              <YAxis type="category" dataKey="name" tick={CHART_TICK} {...CHART_AXIS} width={88} />
              <Tooltip {...CHART_TOOLTIP_PROPS} />
              <Bar {...chartBarProps(0)} dataKey="value" name="Jumlah" fill="var(--chart-brand)" />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      <div className="aff-split-6-6">
        <ChartCard title="Video baru vs lama" subtitle="GMV per minggu" empty={!videoBars.length} emptyLabel="Belum ada performa video." minHeight={260}>
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={videoBars} margin={CHART_MARGIN}>
              <CartesianGrid {...CHART_GRID} />
              <XAxis dataKey="label" tick={CHART_TICK} {...CHART_AXIS} />
              <YAxis tickFormatter={formatChartAxis} tick={CHART_TICK} {...CHART_AXIS} width={56} />
              <Tooltip {...CHART_TOOLTIP_PROPS} formatter={(value) => formatRp(value)} />
              <Legend {...CHART_LEGEND_PROPS} />
              <Bar {...chartBarProps(0)} dataKey="baru" name="Baru" stackId="v" fill="var(--chart-brand)" />
              <Bar {...chartBarProps(1)} dataKey="lama" name="Lama" stackId="v" fill="var(--text-muted)" />
              <Bar {...chartBarProps(2)} dataKey="none" name="Belum diklasifikasi" stackId="v" fill="var(--status-warning, #EEB146)" />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
        <ChartCard title="Performa per platform" subtitle="GMV per 1.000 view di tooltip" empty={!data?.platform?.length} emptyLabel={emptyLabel('input Dashboard media sosial')} minHeight={260}>
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={data?.platform || []} margin={CHART_MARGIN}>
              <CartesianGrid {...CHART_GRID} />
              <XAxis dataKey="platform" tick={CHART_TICK} {...CHART_AXIS} />
              <YAxis tickFormatter={formatChartAxis} tick={CHART_TICK} {...CHART_AXIS} width={56} />
              <Tooltip {...CHART_TOOLTIP_PROPS} formatter={(value, name) => (name === 'view' ? formatCount(value) : formatRp(value))} />
              <Legend {...CHART_LEGEND_PROPS} />
              <Bar {...chartBarProps(0)} dataKey="view" name="View" fill="var(--text-muted)" />
              <Bar {...chartBarProps(1)} dataKey="gmv" name="GMV" fill="var(--chart-brand)" />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      <section className="ds-table-card" style={{ marginBottom: 12 }}>
        <header className="ds-table-head"><h2 className="widget-title">Top 10 produk</h2></header>
        <DataTable
          emptyMessage={emptyLabel('produk')}
          columns={[
            { key: 'nama_produk', label: 'Produk' },
            { key: 'gmv', label: 'GMV', numeric: true, render: (row) => formatRp(row.gmv) },
            { key: 'growth', label: 'Growth', numeric: true, render: (row) => formatGrowth(row.growth) },
            { key: 'share', label: 'Share', numeric: true, render: (row) => formatPct(row.share) },
            { key: 'komisi_pct', label: 'Komisi %', numeric: true, render: (row) => formatPct(row.komisi_pct) },
            { key: 'roi', label: 'ROI', numeric: true, render: (row) => formatRoi(row.roi) },
            { key: 'net_profit', label: 'Net Profit', numeric: true, render: (row) => formatRp(row.net_profit) },
            { key: 'has_margin', label: 'Margin', render: (row) => (row.has_margin ? 'Ada' : 'Belum diisi') },
          ]}
          rows={data?.top_products || []}
          getRowKey={(row) => row.id}
        />
      </section>

      <div className="aff-split-6-6">
        <section className="ds-table-card">
          <header className="ds-table-head"><h2 className="widget-title">Top 10 video / creator</h2></header>
          <DataTable
            emptyMessage="Belum ada data video."
            columns={[
              { key: 'username', label: 'Creator', render: (row) => row.username || '—' },
              { key: 'platform', label: 'Platform' },
              { key: 'status_video', label: 'Status', render: (row) => row.status_video || 'Belum diklasifikasi' },
              { key: 'gmv', label: 'GMV', numeric: true, render: (row) => formatRp(row.gmv) },
            ]}
            rows={data?.top_videos || []}
            getRowKey={(row) => row.id}
          />
        </section>
        <section className="ds-table-card">
          <header className="ds-table-head"><h2 className="widget-title">Paid creator</h2></header>
          <DataTable
            emptyMessage="Belum ada data paid."
            columns={[
              { key: 'username', label: 'Creator' },
              { key: 'fee', label: 'Fee', numeric: true, render: (row) => formatRp(row.fee) },
              { key: 'gmv', label: 'GMV', numeric: true, render: (row) => formatRp(row.gmv) },
              { key: 'roi', label: 'ROI', numeric: true, render: (row) => formatRoi(row.roi) },
              { key: 'roi_incl_fee', label: 'ROI incl fee', numeric: true, render: (row) => formatRoi(row.roi_incl_fee) },
              { key: 'eval_status', label: 'Evaluasi' },
            ]}
            rows={data?.paid || []}
            getRowKey={(row, index) => row.username || index}
          />
        </section>
      </div>

      <section className="ds-table-card" style={{ marginTop: 12 }}>
        <header className="ds-table-head"><h2 className="widget-title">Kelengkapan tracker</h2></header>
        <div className="aff-pipeline-strip" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
          <CompletenessCard item={completeness?.dashboard} />
          <CompletenessCard item={completeness?.produk} />
          <CompletenessCard item={completeness?.video} />
        </div>
      </section>

      <section className="ds-table-card" style={{ marginTop: 12 }}>
        <header className="ds-table-head"><h2 className="widget-title">Pipeline & biaya periode ini</h2></header>
        <div className="aff-pipeline-strip">
          {[
            ['Reach out', formatCount(data?.pipeline?.reach)],
            ['Dealing', formatCount(data?.pipeline?.dealing)],
            ['Sample', formatCount(data?.pipeline?.sample_sent)],
            ['Posting', formatCount(data?.pipeline?.done_post)],
            ['Komisi', formatRp(data?.biaya_mix?.komisi)],
            ['Sample cost', formatRp(data?.biaya_mix?.sample)],
          ].map(([label, value]) => (
            <article key={label} className="widget-card aff-pipeline-item">
              <p className="aff-pipe-label">{label}</p>
              <p className="aff-pipe-value">{value}</p>
            </article>
          ))}
        </div>
      </section>
    </>
  )
}
