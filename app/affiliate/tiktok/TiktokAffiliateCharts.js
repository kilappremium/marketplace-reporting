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
  CHART_AXIS,
  CHART_GRID,
  CHART_LINE_CURSOR,
  CHART_MARGIN,
  CHART_PIE_PROPS,
  CHART_TICK,
  CHART_TOOLTIP_PROPS,
  chartLineProps,
  formatChartAxis,
} from '../../../components/dashboard/chart-card'

export function TiktokGmvPie({
  rows = [],
  colors = {},
  activeSlice,
  selectedKey,
  interactive = false,
  onHover,
  onLeave,
  onSelect,
  formatter,
}) {
  return (
    <ResponsiveContainer width="100%" height={180}>
      <PieChart>
        <Pie
          {...CHART_PIE_PROPS}
          data={rows}
          dataKey="value"
          nameKey="name"
          innerRadius={52}
          outerRadius={78}
          onMouseEnter={(_, index) => onHover?.(rows[index]?.key || '')}
          onMouseLeave={() => onLeave?.()}
          onClick={(_, index) => {
            const key = rows[index]?.key
            if (!key || !interactive) return
            onSelect?.(key)
          }}
        >
          {rows.map((row) => (
            <Cell
              key={row.key}
              fill={colors[row.key] || 'var(--accent-primary)'}
              stroke="var(--bg-surface)"
              strokeWidth={activeSlice === row.key || selectedKey === row.key ? 2 : 1}
              opacity={!activeSlice || activeSlice === row.key ? 1 : 0.4}
              cursor={interactive ? 'pointer' : 'default'}
            />
          ))}
        </Pie>
        <Tooltip {...CHART_TOOLTIP_PROPS} formatter={formatter} />
      </PieChart>
    </ResponsiveContainer>
  )
}

export function TiktokGmvTrend({ data = [], formatter }) {
  return (
    <ResponsiveContainer width="100%" height={320}>
      <LineChart data={data} margin={CHART_MARGIN}>
        <CartesianGrid {...CHART_GRID} />
        <XAxis dataKey="label" tick={CHART_TICK} {...CHART_AXIS} interval="preserveStartEnd" />
        <YAxis width={56} tick={CHART_TICK} {...CHART_AXIS} tickFormatter={formatChartAxis} />
        <Tooltip {...CHART_TOOLTIP_PROPS} cursor={CHART_LINE_CURSOR} formatter={formatter} />
        <Line
          {...chartLineProps(0)}
          dataKey="gmv"
          stroke="var(--chart-tiktok)"
        />
      </LineChart>
    </ResponsiveContainer>
  )
}
