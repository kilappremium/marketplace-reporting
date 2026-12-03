'use client'

import {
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
  CHART_GRID,
  CHART_TICK,
  CHART_TOOLTIP_STYLE,
} from '../../components/dashboard/chart-card'

function fmtAxis(v) {
  if (v >= 1000000) return 'Rp' + (v / 1000000).toFixed(0) + 'jt'
  if (v >= 1000) return 'Rp' + (v / 1000).toFixed(0) + 'rb'
  return 'Rp' + v
}

function tooltipFormatter(v, name) {
  return [
    name === 'gmv'
      ? 'Rp ' + Number(v).toLocaleString('id-ID')
      : v + ' jam',
    name === 'gmv' ? 'Omzet GMV' : 'Durasi',
  ]
}

function legendFormatter(v) {
  return v === 'gmv' ? 'Omzet (GMV)' : 'Durasi (JAM)'
}

export default function LiveTrendChart({
  data = [],
  isShopee = false,
  hidden = {},
  onLegendClick,
}) {
  const stroke = isShopee ? 'var(--chart-shopee)' : 'var(--chart-tiktok)'
  return (
    <ChartCard title="Tren GMV" minHeight={320}>
      <ResponsiveContainer width="100%" height={320}>
        <LineChart data={data} margin={{ top: 5, right: 10, left: 10, bottom: 5 }}>
          <CartesianGrid {...CHART_GRID} />
          <XAxis dataKey="tgl" tick={CHART_TICK} tickLine={false} axisLine={false} />
          <YAxis
            yAxisId="gmv"
            tickFormatter={fmtAxis}
            tick={CHART_TICK}
            tickLine={false}
            axisLine={false}
            width={70}
          />
          <YAxis
            yAxisId="durasi"
            orientation="right"
            tick={CHART_TICK}
            tickLine={false}
            axisLine={false}
            width={40}
          />
          <Tooltip
            animationDuration={160}
            formatter={tooltipFormatter}
            contentStyle={CHART_TOOLTIP_STYLE}
          />
          <Legend formatter={legendFormatter} onClick={onLegendClick} />
          <Line
            animationDuration={200}
            animationEasing="ease-out"
            yAxisId="gmv"
            type="monotone"
            dataKey="gmv"
            stroke={stroke}
            strokeWidth={2}
            dot={{ r: 3, fill: stroke, strokeWidth: 0 }}
            activeDot={{ r: 5 }}
            hide={Boolean(hidden.gmv)}
          />
          <Line
            animationDuration={200}
            animationEasing="ease-out"
            yAxisId="durasi"
            type="monotone"
            dataKey="durasi"
            stroke="var(--accent-primary)"
            strokeWidth={2}
            dot={{ r: 3, fill: 'var(--accent-primary)', strokeWidth: 0 }}
            activeDot={{ r: 5 }}
            hide={Boolean(hidden.durasi)}
          />
        </LineChart>
      </ResponsiveContainer>
    </ChartCard>
  )
}
