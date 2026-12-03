'use client'

import {
  Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import { ChartCard, CHART_GRID, CHART_TICK, CHART_TOOLTIP_STYLE } from '../../components/dashboard/chart-card'

function fmtAxis(v) {
  if (v >= 1000000000) return (v / 1000000000).toFixed(1) + 'M'
  if (v >= 1000000) return (v / 1000000).toFixed(0) + 'jt'
  if (v >= 1000) return (v / 1000).toFixed(0) + 'rb'
  return v
}

export function GmvTrendChart({ data }) {
  if (!data?.length) return null
  return (
    <ChartCard title="Tren GMV" minHeight={320}>
      <ResponsiveContainer width="100%" height={320}>
        <LineChart data={data} margin={{ top: 5, right: 10, left: 10, bottom: 5 }}>
          <CartesianGrid {...CHART_GRID} />
          <XAxis dataKey="label" tick={CHART_TICK} tickLine={false} axisLine={false} />
          <YAxis tickFormatter={fmtAxis} tick={CHART_TICK} tickLine={false} axisLine={false} width={65} />
          <Tooltip
            animationDuration={160}
            formatter={(v) => ['Rp ' + Number(v).toLocaleString('id-ID'), 'GMV']}
            labelFormatter={(l) => 'Tanggal: ' + l}
            contentStyle={CHART_TOOLTIP_STYLE}
          />
          <Line
            animationDuration={200}
            animationEasing="ease-out"
            type="monotone"
            dataKey="omzet"
            stroke="var(--chart-website)"
            strokeWidth={2.5}
            dot={{ r: 3, fill: 'var(--chart-website)', strokeWidth: 0 }}
            activeDot={{ r: 5 }}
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
          <CartesianGrid {...CHART_GRID} />
          <XAxis
            dataKey="name"
            tick={CHART_TICK}
            interval={0}
            angle={-28}
            textAnchor="end"
            height={78}
            tickFormatter={(value) => {
              const label = String(value || '')
              return label.length > 16 ? `${label.slice(0, 16)}…` : label
            }}
          />
          <YAxis tickFormatter={fmtAxis} tick={CHART_TICK} width={65} />
          <Tooltip animationDuration={160} formatter={(value) => [formatRp(value), 'Net sales']} contentStyle={CHART_TOOLTIP_STYLE} />
          <Bar animationDuration={200} animationEasing="ease-out" dataKey="net" fill="var(--chart-website)" radius={[6, 6, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
