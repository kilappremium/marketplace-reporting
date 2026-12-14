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
  const { legendHover, dim } = useLegendHover()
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
        <LineChart data={data} margin={CHART_MARGIN_DUAL}>
          <CartesianGrid {...CHART_GRID} />
          <XAxis dataKey="label" tick={CHART_TICK} {...CHART_AXIS} />
          <YAxis
            yAxisId="rp"
            orientation="left"
            tickFormatter={formatChartAxis}
            tick={CHART_TICK}
            {...CHART_AXIS}
            width={56}
          />
          <YAxis
            yAxisId="roi"
            orientation="right"
            tickFormatter={fmtRoiTick}
            tick={CHART_TICK}
            {...CHART_AXIS}
            width={40}
          />
          <Tooltip
            {...CHART_TOOLTIP_PROPS}
            cursor={CHART_LINE_CURSOR}
            formatter={tooltipFormatter}
          />
          <Legend {...CHART_LEGEND_PROPS} formatter={legendFormatter} onClick={onLegendClick} {...legendHover} />
          <Line
            {...chartLineProps(0)}
            yAxisId="rp"
            dataKey="gmv"
            stroke={colors.gmv}
            strokeOpacity={dim('gmv')}
            hide={Boolean(hidden.gmv)}
          />
          <Line
            {...chartLineProps(1)}
            yAxisId="rp"
            dataKey="biaya"
            stroke={colors.biaya}
            strokeOpacity={dim('biaya')}
            hide={Boolean(hidden.biaya)}
          />
          <Line
            {...chartLineProps(2)}
            yAxisId="roi"
            dataKey="roas"
            stroke={colors.roas}
            strokeOpacity={dim('roas')}
            hide={Boolean(hidden.roas)}
          />
        </LineChart>
      </ResponsiveContainer>
    </ChartCard>
  )
}
