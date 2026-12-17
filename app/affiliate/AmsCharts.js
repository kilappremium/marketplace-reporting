'use client'

import {
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  ChartCard,
  CHART_AXIS,
  CHART_GRID,
  CHART_LINE_CURSOR,
  CHART_MARGIN,
  CHART_PIE_PROPS,
  CHART_TICK,
  CHART_TOOLTIP_PROPS,
  chartLineProps,
  formatChartAxis,
} from '../../components/dashboard/chart-card'

function fmtRp(value) {
  if (value == null || value === '') return '-'
  return 'Rp ' + Number(value).toLocaleString('id-ID', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })
}

function fmtShare(share) {
  return ((Number(share) || 0) * 100).toLocaleString('id-ID', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }) + '%'
}

function CompositionTooltip({ active, payload }) {
  if (!active || !payload?.length) return null
  const row = payload[0]?.payload
  if (!row) return null
  return (
    <div className="chart-tooltip" role="status">
      <p className="chart-tooltip-label">{row.label}</p>
      <p className="chart-tooltip-value">{fmtRp(row.sales)} · {fmtShare(row.share)}</p>
    </div>
  )
}

export function AmsTrendChart({
  data = [],
  legend,
  empty = false,
  title = 'Penjualan Tren',
  metricKey = 'sales',
  compareKey,
  dualKey,
  metricLabel = 'Penjualan',
  dualLabel,
  formatValue,
}) {
  const fmt = formatValue || ((value) => fmtRp(value))
  return (
    <ChartCard
      title={title}
      legend={legend}
      empty={empty}
      emptyLabel="Belum ada tren penjualan untuk filter ini."
      minHeight={320}
    >
      <ResponsiveContainer width="100%" height={320}>
        <LineChart data={data} margin={CHART_MARGIN}>
          <CartesianGrid {...CHART_GRID} />
          <XAxis dataKey="label" tick={CHART_TICK} {...CHART_AXIS} />
          <YAxis tickFormatter={formatChartAxis} tick={CHART_TICK} {...CHART_AXIS} width={56} />
          {dualKey ? (
            <YAxis yAxisId="dual" orientation="right" tickFormatter={formatChartAxis} tick={CHART_TICK} {...CHART_AXIS} width={56} />
          ) : null}
          <Tooltip
            {...CHART_TOOLTIP_PROPS}
            cursor={CHART_LINE_CURSOR}
            formatter={(value, name) => [fmt(value), name]}
          />
          <Line
            {...chartLineProps(0)}
            dataKey={metricKey}
            name={metricLabel}
            stroke="var(--chart-shopee)"
          />
          {compareKey ? (
            <Line
              {...chartLineProps(1)}
              dataKey={compareKey}
              name="Pembanding"
              stroke="var(--text-muted)"
              strokeDasharray="4 4"
            />
          ) : null}
          {dualKey ? (
            <Line
              {...chartLineProps(2)}
              yAxisId="dual"
              dataKey={dualKey}
              name={dualLabel || dualKey}
              stroke="var(--chart-brand)"
            />
          ) : null}
        </LineChart>
      </ResponsiveContainer>
    </ChartCard>
  )
}

export function AmsCompositionPie({ composition = [], colors = {} }) {
  return (
    <ResponsiveContainer width="100%" height={260}>
      <PieChart>
        <Pie
          {...CHART_PIE_PROPS}
          data={composition}
          dataKey="sales"
          nameKey="label"
          cx="50%"
          cy="50%"
          innerRadius={68}
          outerRadius={104}
          stroke="var(--bg-surface)"
          strokeWidth={2}
        >
          {composition.map((row) => (
            <Cell key={row.id} fill={colors[row.id] || 'var(--chart-brand-hover)'} cursor="pointer" />
          ))}
        </Pie>
        <Tooltip {...CHART_TOOLTIP_PROPS} content={<CompositionTooltip />} />
      </PieChart>
    </ResponsiveContainer>
  )
}
