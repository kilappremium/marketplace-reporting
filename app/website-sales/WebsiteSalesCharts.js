'use client'

import {
  Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import {
  ChartCard,
  CHART_AXIS,
  CHART_BAR_CURSOR,
  CHART_GRID,
  CHART_LINE_CURSOR,
  CHART_TRACK_BAR_PROPS,
  CHART_MARGIN,
  CHART_TICK,
  CHART_TOOLTIP_PROPS,
  chartLineProps,
  formatChartAxis,
} from '../../components/dashboard/chart-card'

export function GmvTrendChart({ data }) {
  if (!data?.length) return null
  return (
    <ChartCard title="Tren GMV" minHeight={320}>
      <ResponsiveContainer width="100%" height={320}>
        <LineChart data={data} margin={CHART_MARGIN}>
          <CartesianGrid {...CHART_GRID} />
          <XAxis dataKey="label" tick={CHART_TICK} {...CHART_AXIS} />
          <YAxis tickFormatter={formatChartAxis} tick={CHART_TICK} {...CHART_AXIS} width={56} />
          <Tooltip
            {...CHART_TOOLTIP_PROPS}
            cursor={CHART_LINE_CURSOR}
            formatter={(v) => ['Rp ' + Number(v).toLocaleString('id-ID'), 'GMV']}
            labelFormatter={(l) => 'Tanggal: ' + l}
          />
          <Line
            {...chartLineProps(0)}
            dataKey="omzet"
            stroke="var(--chart-website)"
          />
        </LineChart>
      </ResponsiveContainer>
    </ChartCard>
  )
}

export function ProductBarChart({ data, formatRp }) {
  if (!data?.length) return null
  return (
    <div className="chart-card-plot product-chart-clip" style={{ '--chart-h': '320px' }}>
      <ResponsiveContainer width="100%" height={320}>
        <BarChart data={data} margin={{ top: 8, right: 12, left: 8, bottom: 72 }}>
          <XAxis
            dataKey="name"
            tick={CHART_TICK}
            {...CHART_AXIS}
            interval={0}
            angle={-28}
            textAnchor="end"
            height={78}
            tickFormatter={(value) => {
              const label = String(value || '')
              return label.length > 16 ? `${label.slice(0, 16)}…` : label
            }}
          />
          <YAxis tickFormatter={formatChartAxis} tick={CHART_TICK} {...CHART_AXIS} width={56} />
          <Tooltip {...CHART_TOOLTIP_PROPS} cursor={CHART_BAR_CURSOR} formatter={(value) => [formatRp(value), 'Net sales']} />
          <Bar {...CHART_TRACK_BAR_PROPS} dataKey="net" fill="var(--chart-website)" />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
