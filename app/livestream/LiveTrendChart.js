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
  CHART_AXIS,
  CHART_GRID,
  CHART_LEGEND_PROPS,
  CHART_LINE_CURSOR,
  CHART_MARGIN_DUAL,
  CHART_TICK,
  CHART_TOOLTIP_PROPS,
  chartLineProps,
  formatChartAxis,
  useLegendHover,
} from '../../components/dashboard/chart-card'

function tooltipFormatter(v, name) {
  return [
    name === 'gmv'
      ? 'Rp ' + Number(v).toLocaleString('id-ID')
      : v + ' jam',
    name === 'gmv' ? 'Omzet GMV' : 'Durasi',
  ]
}

function legendFormatter(v) {
  return v === 'gmv' ? 'Omzet (GMV)' : 'Durasi (jam)'
}

export default function LiveTrendChart({
  data = [],
  isShopee = false,
  hidden = {},
  onLegendClick,
}) {
  const { legendHover, dim } = useLegendHover()
  const stroke = isShopee ? 'var(--chart-shopee)' : 'var(--chart-tiktok)'
  return (
    <ChartCard title="Tren GMV" empty={!data.length} emptyLabel="Belum ada tren GMV untuk filter ini." minHeight={320}>
      <ResponsiveContainer width="100%" height={320}>
        <LineChart data={data} margin={CHART_MARGIN_DUAL}>
          <CartesianGrid {...CHART_GRID} />
          <XAxis dataKey="tgl" tick={CHART_TICK} {...CHART_AXIS} />
          <YAxis
            yAxisId="gmv"
            tickFormatter={formatChartAxis}
            tick={CHART_TICK}
            {...CHART_AXIS}
            width={56}
          />
          <YAxis
            yAxisId="durasi"
            orientation="right"
            tick={CHART_TICK}
            {...CHART_AXIS}
            width={36}
          />
          <Tooltip
            {...CHART_TOOLTIP_PROPS}
            cursor={CHART_LINE_CURSOR}
            formatter={tooltipFormatter}
          />
          <Legend {...CHART_LEGEND_PROPS} formatter={legendFormatter} onClick={onLegendClick} {...legendHover} />
          <Line
            {...chartLineProps(0)}
            yAxisId="gmv"
            dataKey="gmv"
            stroke={stroke}
            strokeOpacity={dim('gmv')}
            hide={Boolean(hidden.gmv)}
          />
          <Line
            {...chartLineProps(1)}
            yAxisId="durasi"
            dataKey="durasi"
            stroke="var(--accent-primary)"
            strokeOpacity={dim('durasi')}
            hide={Boolean(hidden.durasi)}
          />
        </LineChart>
      </ResponsiveContainer>
    </ChartCard>
  )
}
