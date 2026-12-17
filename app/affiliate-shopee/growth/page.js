'use client'

import { Suspense, useEffect, useMemo, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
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
  CHART_MARGIN,
  CHART_TICK,
  CHART_TOOLTIP_PROPS,
  chartBarProps,
  chartLineProps,
  formatChartAxis,
} from '../../../components/dashboard/chart-card'
import { FilterPill, FilterSegGroup, FilterToolbar, FilterToolbarRow, KpiCard } from '../../../components/dashboard'
import { formatCount, formatGrowth, formatRoi, formatRp } from '../../../lib/affiliate-shopee/format'

const METRICS = [
  { id: 'gmv', label: 'GMV toko', kind: 'rp' },
  { id: 'komisi', label: 'Komisi', kind: 'rp' },
  { id: 'roi', label: 'ROI', kind: 'roi' },
  { id: 'net_profit', label: 'Net Profit', kind: 'rp' },
  { id: 'social_view', label: 'View', kind: 'count' },
  { id: 'social_gmv', label: 'GMV media sosial', kind: 'rp' },
  { id: 'video_baru_gmv', label: 'GMV video baru', kind: 'rp' },
  { id: 'video_lama_gmv', label: 'GMV video lama', kind: 'rp' },
  { id: 'reach', label: 'Reach out', kind: 'count' },
  { id: 'dealing', label: 'Dealing', kind: 'count' },
  { id: 'done_post', label: 'Posting', kind: 'count' },
  { id: 'biaya', label: 'Biaya', kind: 'rp' },
]

const WEEK_RANGES = [8, 12, 26]
const MONTH_RANGES = [6, 12]

function formatMetric(kind, value) {
  if (value == null) return '—'
  if (kind === 'rp') return formatRp(value)
  if (kind === 'roi') return formatRoi(value)
  return formatCount(value)
}

function heatClass(growth) {
  if (growth == null || growth === 'baru') return ''
  const n = Number(growth)
  if (!Number.isFinite(n) || n === 0) return ''
  return n > 0 ? 'aff-heat-up' : 'aff-heat-down'
}

function GrowthBoard() {
  const params = useSearchParams()
  const router = useRouter()
  const mode = params.get('mode') === 'month' ? 'month' : 'week'
  const metric = METRICS.some((item) => item.id === params.get('metric')) ? params.get('metric') : 'gmv'
  const rangeDefault = mode === 'month' ? 6 : 8
  const range = Number(params.get('range')) || rangeDefault
  const [data, setData] = useState(null)
  const [error, setError] = useState('')

  function setQuery(next) {
    const search = new URLSearchParams(params.toString())
    for (const [key, value] of Object.entries(next)) search.set(key, String(value))
    router.replace(`/affiliate-shopee/growth?${search.toString()}`)
  }

  useEffect(() => {
    setError('')
    fetch(`/api/affiliate-shopee/growth?mode=${mode}&metric=${metric}&range=${range}`, { cache: 'no-store' })
      .then((res) => res.json())
      .then((json) => {
        if (json.error) throw new Error(json.error)
        setData(json)
      })
      .catch((err) => setError(err.message))
  }, [mode, metric, range])

  const rows = data?.rows || []
  const meta = METRICS.find((item) => item.id === metric) || METRICS[0]
  const chartRows = rows.map((row) => ({
    label: String(row.periode).slice(0, 10),
    value: Number(row[metric]) || 0,
    growth: typeof row[`${metric}_growth`] === 'number' ? row[`${metric}_growth`] * 100 : 0,
    partial: row.partial,
  }))

  const summary = useMemo(() => {
    if (rows.length < 2) return null
    const last = rows[rows.length - 1]
    const deltas = METRICS.map((item) => {
      const growth = last[`${item.id}_growth`]
      return { ...item, growth: typeof growth === 'number' ? growth : null, value: last[item.id] }
    }).filter((item) => item.growth != null)
    const up = [...deltas].sort((a, b) => b.growth - a.growth)[0]
    const down = [...deltas].sort((a, b) => a.growth - b.growth)[0]
    const recent = rows.slice(-5, -1)
    const avg = recent.length
      ? recent.reduce((sum, row) => sum + (Number(row[metric]) || 0), 0) / recent.length
      : 0
    const vsAvg = avg ? (Number(last[metric]) - avg) / avg : null
    return { up, down, vsAvg, last }
  }, [rows, metric])

  function exportCsv() {
    const header = ['periode', ...METRICS.map((item) => item.id), ...METRICS.map((item) => `${item.id}_growth`)]
    const lines = [header.join(',')]
    for (const row of rows) {
      lines.push(header.map((key) => row[key] ?? '').join(','))
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `affiliate-growth-${mode}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  async function copyTable() {
    const header = ['Metrik', ...rows.map((row) => String(row.periode).slice(0, 10))]
    const lines = [header.join('\t')]
    for (const item of METRICS) {
      lines.push([item.label, ...rows.map((row) => `${row[item.id] ?? ''} ${formatGrowth(row[`${item.id}_growth`])}`)].join('\t'))
    }
    await navigator.clipboard.writeText(lines.join('\n'))
  }

  return (
    <>
      <FilterToolbar stacked>
        <FilterToolbarRow>
          <div style={{ flex: 1, minWidth: 180 }}>
            <h1 className="text-page-title" style={{ margin: 0 }}>Growth</h1>
            <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--accent-primary)' }}>
              Per minggu dan per bulan.
            </p>
          </div>
          <FilterSegGroup id="aff-growth-mode" label="Mode">
            <FilterPill active={mode === 'week'} onClick={() => setQuery({ mode: 'week', range: 8 })}>Minggu</FilterPill>
            <FilterPill active={mode === 'month'} onClick={() => setQuery({ mode: 'month', range: 6 })}>Bulan</FilterPill>
          </FilterSegGroup>
          <FilterSegGroup id="aff-growth-range" label="Rentang">
            {(mode === 'month' ? MONTH_RANGES : WEEK_RANGES).map((item) => (
              <FilterPill key={item} active={range === item} onClick={() => setQuery({ range: item })}>
                {item} {mode === 'month' ? 'bulan' : 'minggu'}
              </FilterPill>
            ))}
          </FilterSegGroup>
          <button type="button" className="filter-toolbar-ghost" onClick={exportCsv}>Export CSV</button>
          <button type="button" className="filter-toolbar-ghost" onClick={copyTable}>Copy tabel</button>
        </FilterToolbarRow>
        <FilterToolbarRow>
          <FilterSegGroup id="aff-growth-metric" label="Metrik">
            {METRICS.map((item) => (
              <FilterPill key={item.id} active={metric === item.id} onClick={() => setQuery({ metric: item.id })}>
                {item.label}
              </FilterPill>
            ))}
          </FilterSegGroup>
        </FilterToolbarRow>
      </FilterToolbar>
      {error ? <p style={{ color: 'var(--status-negative)' }}>{error}</p> : null}

      {summary ? (
        <div className="aff-kpi-row" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
          <KpiCard label="Naik paling besar" value={summary.up ? `${summary.up.label} ${formatGrowth(summary.up.growth)}` : '—'} />
          <KpiCard label="Turun paling besar" value={summary.down ? `${summary.down.label} ${formatGrowth(summary.down.growth)}` : '—'} />
          <KpiCard
            label="Vs rata-rata 4 periode"
            value={formatGrowth(summary.vsAvg)}
            sub={summary.last?.partial ? `Parsial s.d. ${summary.last.partial_until}` : ''}
          />
        </div>
      ) : null}

      <ChartCard
        title={`${meta.label} per ${mode === 'month' ? 'bulan' : 'minggu'}`}
        empty={!chartRows.length}
        emptyLabel="Belum ada data untuk periode ini."
        minHeight={300}
      >
        <ResponsiveContainer width="100%" height={300}>
          <ComposedChart data={chartRows} margin={CHART_MARGIN}>
            <CartesianGrid {...CHART_GRID} />
            <XAxis dataKey="label" tick={CHART_TICK} {...CHART_AXIS} />
            <YAxis tickFormatter={formatChartAxis} tick={CHART_TICK} {...CHART_AXIS} width={56} />
            <YAxis yAxisId="growth" orientation="right" tick={CHART_TICK} {...CHART_AXIS} width={40} />
            <Tooltip
              {...CHART_TOOLTIP_PROPS}
              formatter={(value, name) => (name === 'Growth %' ? `${Number(value).toFixed(1)}%` : formatMetric(meta.kind, value))}
            />
            <Legend {...CHART_LEGEND_PROPS} />
            <Bar {...chartBarProps(0)} dataKey="value" name={meta.label} fill="var(--chart-brand)" fillOpacity={0.85} />
            <Line {...chartLineProps(1)} yAxisId="growth" dataKey="growth" name="Growth %" stroke="var(--text-muted)" />
          </ComposedChart>
        </ResponsiveContainer>
      </ChartCard>

      <section className="ds-table-card" style={{ marginTop: 12 }}>
        <header className="ds-table-head"><h2 className="widget-title">Tabel growth</h2></header>
        <div className="aff-heat-wrap">
          <table className="aff-heat">
            <thead>
              <tr>
                <th>Metrik</th>
                {rows.map((row) => (
                  <th key={row.periode}>
                    {String(row.periode).slice(0, 10)}
                    {row.partial ? ' · parsial' : ''}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {METRICS.map((item) => (
                <tr key={item.id}>
                  <td>{item.label}</td>
                  {rows.map((row) => (
                    <td key={row.periode} className={heatClass(row[`${item.id}_growth`])}>
                      <span className="aff-heat-cell">
                        <small>{formatMetric(item.kind, row[item.id])}</small>
                        <strong>{formatGrowth(row[`${item.id}_growth`])}</strong>
                      </span>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {!rows.length ? <p className="aff-empty">Belum ada data harian.</p> : null}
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
