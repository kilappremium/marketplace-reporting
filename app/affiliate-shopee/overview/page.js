'use client'

import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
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
import { DateField } from '../../../components/penjualan/chrome'
import { formatCount, formatGrowth, formatPct, formatRoi, formatRp, toKpiGrowth } from '../../../lib/affiliate-shopee/format'
import { addDays, startOfMonth } from '../../../lib/affiliate-shopee/period'
import {
  clampDateRange,
  readDashboardDates,
  readDashboardDatesFromUrl,
  writeDashboardDates,
} from '../../../lib/dashboard/dateFilter'
import { todayWib } from '../../../lib/affiliate-shopee/parse'

const DATA_START = '2026-08-01'

const CHART_CAT = [
  'var(--chart-cat-1)',
  'var(--chart-cat-2)',
  'var(--chart-cat-3)',
  'var(--chart-cat-4)',
  'var(--chart-cat-5)',
]

function emptyLabel(kind) {
  return `Belum ada ${kind} untuk periode ini → Input sekarang`
}

function dayCount(from, to) {
  if (!from || !to) return undefined
  const start = new Date(`${from}T12:00:00+07:00`)
  const end = new Date(`${to}T12:00:00+07:00`)
  const n = Math.round((end - start) / 86400000) + 1
  return n > 0 ? n : undefined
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
  const today = todayWib()
  const [from, setFrom] = useState(DATA_START)
  const [to, setTo] = useState(today)
  const [ready, setReady] = useState(false)
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const stored = readDashboardDatesFromUrl() || readDashboardDates()
    const range = stored || clampDateRange(DATA_START, today)
    if (range) {
      setFrom(range.start)
      setTo(range.end)
    }
    setReady(true)
  }, [today])

  function commitRange(start, end) {
    const range = clampDateRange(start, end, today)
    if (!range) return
    setFrom(range.start)
    setTo(range.end)
    writeDashboardDates(range.start, range.end)
  }

  useEffect(() => {
    if (!ready) return
    setLoading(true)
    setError('')
    fetch(`/api/affiliate-shopee/overview?from=${from}&to=${to}`, { cache: 'no-store' })
      .then((res) => res.json())
      .then((json) => {
        if (json.error) throw new Error(json.error)
        setData(json)
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false))
  }, [ready, from, to])

  const kpi = data?.kpi || {}
  const completeness = data?.completeness || data?.integrity?.completeness
  const days = dayCount(from, to)
  const monthStart = startOfMonth(today)
  const presets = [
    { id: 'today', label: 'Hari ini', start: today, end: today },
    { id: 'yesterday', label: 'Kemarin', start: addDays(today, -1), end: addDays(today, -1) },
    { id: 'week', label: '7 hari', start: addDays(today, -6), end: today },
    { id: 'month', label: 'Bulan ini', start: monthStart, end: today },
    { id: 'all', label: 'Semua', start: DATA_START, end: today },
  ]

  const trend = useMemo(() => {
    const prev = data?.series?.daily_prev || []
    const rows = data?.series?.social_daily?.length ? data.series.social_daily : data?.series?.daily || []
    return rows.map((row, index) => ({
      label: String(row.tanggal || row.periode_start).slice(5),
      gmv: Number(row.gmv) || 0,
      prev: Number(prev[index]?.gmv) || 0,
    }))
  }, [data])

  const hasPrev = trend.some((row) => row.prev)
  const useBars = trend.length > 0 && trend.length <= 8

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
    { name: 'Reach Q3-Q4', value: kpi.reach_q3_n || 0 },
    { name: 'ESA', value: kpi.esa_n || 0 },
    { name: 'Dealing', value: kpi.deal_n || 0 },
    { name: 'Sample ESA', value: kpi.sample_n || 0 },
    { name: 'LINK Q3-Q4', value: kpi.post_n || 0 },
  ]
  const funnelMax = Math.max(...funnelBars.map((row) => row.value), 1)

  return (
    <>
      <FilterToolbar stacked>
        <FilterToolbarRow>
          <div style={{ flex: 1, minWidth: 220 }}>
            <h1 className="text-page-title" style={{ margin: 0 }}>Overview</h1>
            <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--accent-primary)' }}>
              Report dari tracker spreadsheet. Metrik AMS toko ada di Affiliate Report › Shopee.
            </p>
          </div>
          <div className="filter-toolbar-zone">
            <DateField
              id="aff-ov-start"
              label="Dari"
              value={from}
              min="2026-01-01"
              max={today}
              aria-label="Tanggal mulai"
              onChange={(e) => {
                const next = e.target.value
                if (!next) return
                commitRange(next, to)
              }}
            />
            <span className="filter-date-dash" aria-hidden="true">—</span>
            <DateField
              id="aff-ov-end"
              label="Sampai"
              value={to}
              min="2026-01-01"
              max={today}
              aria-label="Tanggal akhir"
              onChange={(e) => {
                const next = e.target.value
                if (!next) return
                commitRange(from, next)
              }}
            />
            <FilterSegGroup id="aff-ov-dates" label="Preset periode">
              {presets.map((preset) => (
                <FilterPill
                  key={preset.id}
                  active={from === preset.start && to === preset.end}
                  onClick={() => commitRange(preset.start, preset.end)}
                >
                  {preset.label}
                </FilterPill>
              ))}
            </FilterSegGroup>
          </div>
        </FilterToolbarRow>
      </FilterToolbar>
      {error ? <p style={{ color: 'var(--status-negative)' }}>{error}</p> : null}

      <div className="kpi-grid-4 aff-tracker-kpis">
        <KpiCard label="GMV media sosial" value={kpi.social_gmv ? formatRp(kpi.social_gmv) : '—'} growth={toKpiGrowth(data?.growth?.social_gmv)} days={days} href="/affiliate-shopee/dashboard" />
        <KpiCard label="View media sosial" value={kpi.social_view ? formatCount(kpi.social_view) : '—'} growth={toKpiGrowth(data?.growth?.social_view)} days={days} href="/affiliate-shopee/dashboard" />
        <KpiCard label="Terjual sosmed" value={kpi.social_terjual ? formatCount(kpi.social_terjual) : '—'} growth={toKpiGrowth(data?.growth?.social_terjual)} days={days} href="/affiliate-shopee/dashboard" />
        <KpiCard label="Konten dashboard" value={kpi.social_n ? formatCount(kpi.social_n) : '—'} href="/affiliate-shopee/dashboard" />
        <KpiCard label="Reach Q3-Q4" value={kpi.reach_q3_n ? formatCount(kpi.reach_q3_n) : '—'} growth={toKpiGrowth(data?.growth?.reach_n)} days={days} href="/affiliate-shopee/pipeline/reach-out" />
        <KpiCard label="ESA" value={kpi.esa_n ? formatCount(kpi.esa_n) : '—'} growth={toKpiGrowth(data?.growth?.esa_n)} days={days} href="/affiliate-shopee/pipeline/reach-out" />
        <KpiCard label="(ESA) Sample" value={kpi.sample_n ? formatCount(kpi.sample_n) : '—'} growth={toKpiGrowth(data?.growth?.sample_n)} days={days} href="/affiliate-shopee/pipeline/sample-order" />
        <KpiCard label="Dealing" value={kpi.deal_n ? formatCount(kpi.deal_n) : '—'} growth={toKpiGrowth(data?.growth?.deal_n)} days={days} href="/affiliate-shopee/pipeline/dealing" />
        <KpiCard label="LINK Q3-Q4" value={kpi.post_n ? formatCount(kpi.post_n) : '—'} growth={toKpiGrowth(data?.growth?.post_n)} days={days} href="/affiliate-shopee/pipeline/posting" />
        <KpiCard label="Video" value={kpi.video_n ? formatCount(kpi.video_n) : '—'} href="/affiliate-shopee/video-lama" />
        <KpiCard label="Paid GMV" value={kpi.paid_gmv ? formatRp(kpi.paid_gmv) : '—'} href="/affiliate-shopee/paid/performa" />
        <KpiCard label="MCN" value={kpi.mcn_n ? formatCount(kpi.mcn_n) : '—'} href="/affiliate-shopee/partner" />
      </div>
      {loading ? <p className="aff-empty">Memuat overview…</p> : null}

      <div className="aff-split-8-4">
        <ChartCard
          title="Tren GMV media sosial"
          subtitle={hasPrev ? 'Dari tracker Dashboard · batang kedua = periode lalu' : 'Dari tracker Dashboard · agregat bulanan spreadsheet'}
          empty={!trend.length}
          emptyLabel={emptyLabel('input Dashboard media sosial')}
          minHeight={280}
        >
          <ResponsiveContainer width="100%" height={280}>
            {useBars ? (
              <BarChart data={trend} margin={CHART_MARGIN}>
                <CartesianGrid {...CHART_GRID} />
                <XAxis dataKey="label" tick={CHART_TICK} {...CHART_AXIS} />
                <YAxis tickFormatter={formatChartAxis} tick={CHART_TICK} {...CHART_AXIS} width={56} />
                <Tooltip {...CHART_TOOLTIP_PROPS} formatter={(value) => formatRp(value)} />
                <Legend {...CHART_LEGEND_PROPS} />
                <Bar {...chartBarProps(0)} dataKey="gmv" name="GMV" fill="var(--chart-cat-2)" />
                {hasPrev ? (
                  <Bar {...chartBarProps(1)} dataKey="prev" name="Periode lalu" fill="var(--chart-cat-4)" />
                ) : null}
              </BarChart>
            ) : (
              <LineChart data={trend} margin={CHART_MARGIN}>
                <CartesianGrid {...CHART_GRID} />
                <XAxis dataKey="label" tick={CHART_TICK} {...CHART_AXIS} />
                <YAxis tickFormatter={formatChartAxis} tick={CHART_TICK} {...CHART_AXIS} width={56} />
                <Tooltip {...CHART_TOOLTIP_PROPS} cursor={CHART_LINE_CURSOR} formatter={(value) => formatRp(value)} />
                <Legend {...CHART_LEGEND_PROPS} />
                <Line {...chartLineProps(0)} dataKey="gmv" name="GMV" stroke="var(--chart-cat-2)" />
                {hasPrev ? (
                  <Line {...chartLineProps(1)} dataKey="prev" name="Periode lalu" stroke="var(--chart-cat-4)" strokeDasharray="4 4" />
                ) : null}
              </LineChart>
            )}
          </ResponsiveContainer>
        </ChartCard>
        <ChartCard title="Funnel creator" empty={funnelBars.every((row) => !row.value)} emptyLabel="Belum ada data pipeline." minHeight={280}>
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={funnelBars} layout="vertical" margin={{ ...CHART_MARGIN, right: 48 }}>
              <CartesianGrid {...CHART_GRID} />
              <XAxis type="number" tickFormatter={formatChartAxis} tick={CHART_TICK} {...CHART_AXIS} domain={[0, funnelMax]} />
              <YAxis type="category" dataKey="name" tick={CHART_TICK} {...CHART_AXIS} width={96} />
              <Tooltip
                {...CHART_TOOLTIP_PROPS}
                formatter={(value, name, item) => [
                  `${formatCount(value)} · ${((Number(value) / funnelMax) * 100).toFixed(1)}% skala`,
                  item?.payload?.name || name,
                ]}
              />
              <Bar {...chartBarProps(0)} dataKey="value" name="Jumlah" radius={[0, 8, 8, 0]}>
                {funnelBars.map((row, index) => (
                  <Cell key={row.name} fill={CHART_CAT[index % CHART_CAT.length]} />
                ))}
                <LabelList dataKey="value" position="right" formatter={formatCount} fill="var(--text-secondary)" fontSize={11} />
              </Bar>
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
              <Bar {...chartBarProps(0)} dataKey="baru" name="Baru" stackId="v" fill="var(--chart-cat-2)" />
              <Bar {...chartBarProps(1)} dataKey="lama" name="Lama" stackId="v" fill="var(--chart-cat-1)" />
              <Bar {...chartBarProps(2)} dataKey="none" name="Belum diklasifikasi" stackId="v" fill="var(--chart-cat-5)" />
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
              <Bar {...chartBarProps(0)} dataKey="view" name="View" fill="var(--chart-cat-4)" />
              <Bar {...chartBarProps(1)} dataKey="gmv" name="GMV" fill="var(--chart-cat-2)" />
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
        <div className="aff-pipeline-strip is-wide">
          {[
            ['Reach Q3-Q4', formatCount(data?.pipeline?.reach_q3)],
            ['ESA', formatCount(data?.pipeline?.esa)],
            ['(ESA) Sample', formatCount(data?.pipeline?.sample_sent)],
            ['Dealing', formatCount(data?.pipeline?.dealing)],
            ['LINK Q3-Q4', formatCount(data?.pipeline?.done_post)],
            ['Paid GMV', formatRp(data?.pipeline?.paid_gmv)],
            ['Spending', formatRp(data?.pipeline?.spending)],
            ['MCN', formatCount(data?.pipeline?.mcn)],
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
