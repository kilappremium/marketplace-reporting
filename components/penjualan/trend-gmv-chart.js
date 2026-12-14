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
  CHART_AXIS,
  CHART_GRID,
  CHART_LEGEND_PROPS,
  CHART_LINE_CURSOR,
  CHART_MARGIN,
  CHART_TICK,
  CHART_TOOLTIP_PROPS,
  chartLineProps,
  formatChartAxis,
  useLegendHover,
} from '../dashboard/chart-card'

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
  const { legendHover, dim } = useLegendHover()
  return (
    <ChartCard
      title="Tren GMV per channel"
      subtitle={subtitle}
      empty={data.length === 0}
      emptyLabel="Belum ada tren GMV untuk filter ini."
      minHeight={320}
    >
      <ResponsiveContainer width="100%" height={320}>
        <LineChart data={data} margin={CHART_MARGIN}>
          <CartesianGrid {...CHART_GRID} />
          <XAxis dataKey="label" tick={CHART_TICK} {...CHART_AXIS} />
          <YAxis tickFormatter={formatChartAxis} tick={CHART_TICK} {...CHART_AXIS} width={56} />
          <Tooltip
            {...CHART_TOOLTIP_PROPS}
            cursor={CHART_LINE_CURSOR}
            formatter={trendTooltipValue}
            labelFormatter={trendTooltipLabel}
          />
          <Legend {...CHART_LEGEND_PROPS} formatter={trendLegend} onClick={onLegendClick} {...legendHover} />
          {channels.map((channel, index) => (
            <Line
              {...chartLineProps(index)}
              key={channel.id}
              dataKey={channel.id}
              stroke={channel.color}
              strokeOpacity={dim(channel.id)}
              hide={Boolean(hidden[channel.id])}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </ChartCard>
  )
}
