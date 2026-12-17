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
import { DateField } from '../../../components/penjualan/chrome'
import { formatCount, formatDateId, formatGrowth, formatPct, formatRoi, formatRp, toKpiGrowth } from '../../../lib/affiliate-shopee/format'
import { addDays, startOfMonth } from '../../../lib/affiliate-shopee/period'
import {
  clampDateRange,
  readDashboardDates,
  readDashboardDatesFromUrl,
  writeDashboardDates,
} from '../../../lib/dashboard/dateFilter'
import { todayWib } from '../../../lib/affiliate-shopee/parse'

const DATA_START = '2026-08-01'

function emptyLabel(kind) {
  return `Belum ada ${kind} di periode ini`
}

function dayCount(from, to) {
  if (!from || !to) return undefined
  const start = new Date(`${from}T12:00:00+07:00`)
  const end = new Date(`${to}T12:00:00+07:00`)
  const n = Math.round((end - start) / 86400000) + 1
  return n > 0 ? n : undefined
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
    { name: 'Reach Q3-Q4', value: kpi.reach_q3_n || 0, href: '/affiliate-shopee/pipeline/reach-out' },
    { name: 'ESA', value: kpi.esa_n || 0, href: '/affiliate-shopee/pipeline/reach-out' },
    { name: 'Dealing', value: kpi.deal_n || 0, href: '/affiliate-shopee/pipeline/dealing' },
    { name: 'Sample ESA', value: kpi.sample_n || 0, href: '/affiliate-shopee/pipeline/sample-order' },
    { name: 'LINK Q3-Q4', value: kpi.post_n || 0, href: '/affiliate-shopee/pipeline/posting' },
  ]
  const funnelMax = Math.max(...funnelBars.map((row) => row.value), 1)

  const completeItems = [
    completeness?.dashboard,
    completeness?.produk,
    completeness?.video,
  ].filter(Boolean)

  return (
    <div className="aff-overview">
      <FilterToolbar stacked>
        <FilterToolbarRow>
          <div style={{ flex: 1, minWidth: 220 }}>
            <h1 className="text-page-title" style={{ margin: 0 }}>Overview</h1>
            <p className="aff-overview-sub">
              Spreadsheet tracker · {formatDateId(from)} – {formatDateId(to)}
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

      <div className="kpi-grid-4 aff-overview-kpis">
        <KpiCard
          className="is-gmv"
          label="GMV media sosial"
          value={kpi.social_gmv ? formatRp(kpi.social_gmv) : '—'}
          growth={toKpiGrowth(data?.growth?.social_gmv)}
          days={days}
          href="/affiliate-shopee/dashboard"
        />
        <KpiCard
          label="View media sosial"
          value={kpi.social_view ? formatCount(kpi.social_view) : '—'}
          growth={toKpiGrowth(data?.growth?.social_view)}
          days={days}
          href="/affiliate-shopee/dashboard"
        />
        <KpiCard
          label="Terjual sosmed"
          value={kpi.social_terjual ? formatCount(kpi.social_terjual) : '—'}
          growth={toKpiGrowth(data?.growth?.social_terjual)}
          days={days}
          href="/affiliate-shopee/dashboard"
        />
        <KpiCard
          label="Konten dashboard"
          value={kpi.social_n ? formatCount(kpi.social_n) : '—'}
          href="/affiliate-shopee/dashboard"
        />
      </div>
      {loading ? <p className="aff-empty">Memuat overview</p> : null}

      <div className="aff-overview-main">
        <ChartCard
          title="GMV media sosial"
          subtitle={hasPrev ? 'Garis putus = periode lalu' : 'Agregat bulanan dari sheet Dashboard'}
          empty={!trend.length}
          emptyLabel={emptyLabel('input Dashboard')}
          minHeight={320}
        >
          <ResponsiveContainer width="100%" height={320}>
            <LineChart data={trend} margin={CHART_MARGIN}>
              <CartesianGrid {...CHART_GRID} />
              <XAxis dataKey="label" tick={CHART_TICK} {...CHART_AXIS} />
              <YAxis tickFormatter={formatChartAxis} tick={CHART_TICK} {...CHART_AXIS} width={56} />
              <Tooltip {...CHART_TOOLTIP_PROPS} cursor={CHART_LINE_CURSOR} formatter={(value) => formatRp(value)} />
              {hasPrev ? <Legend {...CHART_LEGEND_PROPS} /> : null}
              <Line {...chartLineProps(0)} dataKey="gmv" name="GMV" stroke="var(--chart-shopee)" />
              {hasPrev ? (
                <Line
                  {...chartLineProps(1)}
                  dataKey="prev"
                  name="Periode lalu"
                  stroke="color-mix(in srgb, var(--text-primary) 32%, transparent)"
                  strokeDasharray="4 4"
                />
              ) : null}
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>

        <section className="ds-table-card aff-rank-panel">
          <header className="ds-table-head">
            <h2 className="widget-title">Pipeline</h2>
          </header>
          <ol className="aff-rank">
            {funnelBars.map((row) => (
              <li key={row.name}>
                <Link href={row.href} className="aff-rank-row">
                  <span className="aff-rank-name">{row.name}</span>
                  <span className="aff-rank-n">{formatCount(row.value)}</span>
                  <span className="aff-rank-track" aria-hidden="true">
                    <span style={{ width: `${Math.round((row.value / funnelMax) * 100)}%` }} />
                  </span>
                </Link>
              </li>
            ))}
          </ol>
          <dl className="aff-rank-meta">
            <div>
              <dt>Paid GMV</dt>
              <dd>{kpi.paid_gmv ? formatRp(kpi.paid_gmv) : '—'}</dd>
            </div>
            <div>
              <dt>Spending</dt>
              <dd>{kpi.spending_total ? formatRp(kpi.spending_total) : '—'}</dd>
            </div>
            <div>
              <dt>MCN</dt>
              <dd>{kpi.mcn_n ? formatCount(kpi.mcn_n) : '—'}</dd>
            </div>
            <div>
              <dt>Video</dt>
              <dd>{kpi.video_n ? formatCount(kpi.video_n) : '—'}</dd>
            </div>
          </dl>
        </section>
      </div>

      {videoBars.length || data?.platform?.length ? (
        <div className={videoBars.length && data?.platform?.length ? 'aff-split-6-6' : undefined} style={{ marginBottom: 32 }}>
          {videoBars.length ? (
            <ChartCard title="Video baru vs lama" subtitle="GMV per minggu" empty={false} minHeight={220}>
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={videoBars} margin={CHART_MARGIN}>
                  <CartesianGrid {...CHART_GRID} />
                  <XAxis dataKey="label" tick={CHART_TICK} {...CHART_AXIS} />
                  <YAxis tickFormatter={formatChartAxis} tick={CHART_TICK} {...CHART_AXIS} width={56} />
                  <Tooltip {...CHART_TOOLTIP_PROPS} formatter={(value) => formatRp(value)} />
                  <Legend {...CHART_LEGEND_PROPS} />
                  <Bar {...chartBarProps(0)} dataKey="baru" name="Baru" stackId="v" fill="var(--chart-shopee)" />
                  <Bar {...chartBarProps(1)} dataKey="lama" name="Lama" stackId="v" fill="color-mix(in srgb, var(--text-primary) 28%, transparent)" />
                  <Bar {...chartBarProps(2)} dataKey="none" name="Belum diklasifikasi" stackId="v" fill="color-mix(in srgb, var(--text-primary) 12%, transparent)" />
                </BarChart>
              </ResponsiveContainer>
            </ChartCard>
          ) : null}
          {data?.platform?.length ? (
            <ChartCard title="Performa per platform" empty={false} minHeight={220}>
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={data.platform} margin={CHART_MARGIN}>
                  <CartesianGrid {...CHART_GRID} />
                  <XAxis dataKey="platform" tick={CHART_TICK} {...CHART_AXIS} />
                  <YAxis tickFormatter={formatChartAxis} tick={CHART_TICK} {...CHART_AXIS} width={56} />
                  <Tooltip {...CHART_TOOLTIP_PROPS} formatter={(value, name) => (name === 'View' ? formatCount(value) : formatRp(value))} />
                  <Legend {...CHART_LEGEND_PROPS} />
                  <Bar {...chartBarProps(0)} dataKey="view" name="View" fill="color-mix(in srgb, var(--text-primary) 22%, transparent)" />
                  <Bar {...chartBarProps(1)} dataKey="gmv" name="GMV" fill="var(--chart-shopee)" />
                </BarChart>
              </ResponsiveContainer>
            </ChartCard>
          ) : null}
        </div>
      ) : null}

      <section className="ds-table-card" style={{ marginBottom: 32 }}>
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
            { key: 'net_profit', label: 'Net profit', numeric: true, render: (row) => formatRp(row.net_profit) },
            { key: 'has_margin', label: 'Margin', render: (row) => (row.has_margin ? 'Ada' : 'Belum diisi') },
          ]}
          rows={data?.top_products || []}
          getRowKey={(row) => row.id}
        />
      </section>

      <div className="aff-split-6-6" style={{ marginBottom: 32 }}>
        <section className="ds-table-card">
          <header className="ds-table-head"><h2 className="widget-title">Top 10 video / creator</h2></header>
          <DataTable
            emptyMessage="Belum ada data video"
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
            emptyMessage="Belum ada data paid"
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

      {completeItems.length ? (
        <section className="ds-table-card">
          <header className="ds-table-head"><h2 className="widget-title">Kelengkapan tracker</h2></header>
          <ul className="aff-complete">
            {completeItems.map((item) => (
              <li key={item.label}>
                <Link href={item.href}>
                  <span>{item.label}</span>
                  <span>{item.last ? `Terakhir ${item.last.slice(8, 10)}/${item.last.slice(5, 7)}` : 'Belum diisi'}</span>
                  <span>{item.empty_this_week} hari kosong minggu ini</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  )
}
