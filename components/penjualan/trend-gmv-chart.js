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
import { channelMetaOf } from '../../lib/dashboard/channels'
import {
  ChartCard,
  CHART_GRID,
  CHART_TICK,
  CHART_TOOLTIP_STYLE,
} from '../dashboard/chart-card'

const TREND_MARGIN = { top: 5, right: 10, left: 10, bottom: 5 }
const TREND_ACTIVE_DOT = { r: 4 }

function fmtAxis(v) {
  if (v >= 1000000000) return (v / 1000000000).toFixed(1) + ' Miliar'
  if (v >= 1000000) return (v / 1000000).toFixed(0) + 'jt'
  if (v >= 1000) return (v / 1000).toFixed(0) + 'rb'
  return v
}

function trendTooltipValue(value, name) {
  return ['Rp ' + Number(value).toLocaleString('id-ID'), channelMetaOf(name).label]
}

function trendTooltipLabel(label) {
  return 'Tanggal: ' + label
}

function trendLegend(value) {
  return channelMetaOf(value).label
}

export default function TrendGmvChart({
  data = [],
  channels = [],
  hidden = {},
  onLegendClick,
  subtitle,
}) {
  return (
    <ChartCard
      title="Tren GMV per channel"
      subtitle={subtitle}
      empty={data.length === 0}
      emptyLabel="Belum ada tren GMV untuk filter ini."
      minHeight={320}
    >
      <ResponsiveContainer width="100%" height={320}>
        <LineChart data={data} margin={TREND_MARGIN}>
          <CartesianGrid {...CHART_GRID} />
          <XAxis dataKey="label" tick={CHART_TICK} tickLine={false} axisLine={false} />
          <YAxis tickFormatter={fmtAxis} tick={CHART_TICK} tickLine={false} axisLine={false} width={78} />
          <Tooltip
            animationDuration={160}
            formatter={trendTooltipValue}
            labelFormatter={trendTooltipLabel}
            contentStyle={CHART_TOOLTIP_STYLE}
          />
          <Legend formatter={trendLegend} onClick={onLegendClick} />
          {channels.map((channel) => (
            <Line
              animationDuration={200}
              animationEasing="ease-out"
              key={channel.id}
              type="monotone"
              dataKey={channel.id}
              stroke={channel.color}
              strokeWidth={2.4}
              dot={false}
              activeDot={TREND_ACTIVE_DOT}
              hide={Boolean(hidden[channel.id])}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </ChartCard>
  )
}
