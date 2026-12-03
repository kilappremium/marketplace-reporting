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
  if (v >= 1e9) return (v / 1e9).toFixed(1) + 'M'
  if (v >= 1e6) return (v / 1e6).toFixed(0) + 'jt'
  if (v >= 1e3) return (v / 1e3).toFixed(0) + 'rb'
  return v
}

function fmtRoiTick(v) {
  return v.toFixed(1) + 'x'
}

function tooltipFormatter(v, name) {
  if (name === 'roas') return [v.toFixed(2) + 'x', 'ROI']
  return ['Rp ' + Number(v).toLocaleString('id-ID'), name === 'gmv' ? 'GMV' : 'Cost']
}

function legendFormatter(v) {
  return v === 'gmv' ? 'GMV (Omzet)' : v === 'biaya' ? 'Cost / Spending' : 'ROI'
}

export default function AdsTrendChart({
  data = [],
  colors,
  hidden = {},
  onLegendClick,
}) {
  return (
    <ChartCard
      title="Tren harian"
      empty={data.length === 0 || data.length > 90}
      emptyLabel={data.length > 90
        ? 'Rentang terlalu panjang untuk grafik harian. Pilih maksimal 90 hari.'
        : 'Tidak ada data pada periode ini'}
      minHeight={320}
    >
      <ResponsiveContainer width="100%" height={320}>
        <LineChart data={data} margin={{ top: 5, right: 60, left: 10, bottom: 5 }}>
          <CartesianGrid {...CHART_GRID} />
          <XAxis
            dataKey="label"
            tick={CHART_TICK}
            tickLine={false}
            axisLine={false}
          />
          <YAxis
            yAxisId="rp"
            orientation="left"
            tickFormatter={fmtAxis}
            tick={CHART_TICK}
            tickLine={false}
            axisLine={false}
            width={65}
          />
          <YAxis
            yAxisId="roi"
            orientation="right"
            tickFormatter={fmtRoiTick}
            tick={CHART_TICK}
            tickLine={false}
            axisLine={false}
            width={45}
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
            yAxisId="rp"
            type="monotone"
            dataKey="gmv"
            stroke={colors.gmv}
            strokeWidth={2.5}
            dot={{ r: 3, fill: colors.gmv, strokeWidth: 0 }}
            activeDot={{ r: 5 }}
            hide={Boolean(hidden.gmv)}
          />
          <Line
            animationDuration={200}
            animationEasing="ease-out"
            yAxisId="rp"
            type="monotone"
            dataKey="biaya"
            stroke={colors.biaya}
            strokeWidth={2}
            strokeDasharray="5 5"
            dot={{ r: 3, fill: colors.biaya, strokeWidth: 0 }}
            activeDot={{ r: 5 }}
            hide={Boolean(hidden.biaya)}
          />
          <Line
            animationDuration={200}
            animationEasing="ease-out"
            yAxisId="roi"
            type="monotone"
            dataKey="roas"
            stroke={colors.roas}
            strokeWidth={2}
            dot={{ r: 3, fill: colors.roas, strokeWidth: 0 }}
            activeDot={{ r: 5 }}
            hide={Boolean(hidden.roas)}
          />
        </LineChart>
      </ResponsiveContainer>
    </ChartCard>
  )
}
