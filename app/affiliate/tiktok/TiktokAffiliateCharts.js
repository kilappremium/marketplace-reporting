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
import { CHART_GRID, CHART_TICK, CHART_TOOLTIP_STYLE } from '../../../components/dashboard/chart-card'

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
          animationDuration={200}
          animationEasing="ease-out"
          data={rows}
          dataKey="value"
          nameKey="name"
          innerRadius={52}
          outerRadius={78}
          paddingAngle={2}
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
              stroke="#fff"
              strokeWidth={activeSlice === row.key || selectedKey === row.key ? 3 : 1}
              opacity={!activeSlice || activeSlice === row.key ? 1 : 0.4}
              cursor={interactive ? 'pointer' : 'default'}
            />
          ))}
        </Pie>
        <Tooltip animationDuration={160} formatter={formatter} contentStyle={CHART_TOOLTIP_STYLE} />
      </PieChart>
    </ResponsiveContainer>
  )
}

export function TiktokGmvTrend({ data = [], formatter }) {
  return (
    <ResponsiveContainer width="100%" height={320}>
      <LineChart data={data} margin={{ top: 12, right: 16, left: 4, bottom: 8 }}>
        <CartesianGrid {...CHART_GRID} />
        <XAxis dataKey="label" tick={CHART_TICK} tickLine={false} axisLine={false} interval="preserveStartEnd" />
        <YAxis width={56} tick={CHART_TICK} tickLine={false} axisLine={false} tickFormatter={(v) => `${Math.round(v / 1e6)}jt`} />
        <Tooltip animationDuration={160} formatter={formatter} contentStyle={CHART_TOOLTIP_STYLE} />
        <Line
          animationDuration={200}
          animationEasing="ease-out"
          type="monotone"
          dataKey="gmv"
          stroke="var(--chart-tiktok)"
          strokeWidth={2}
          dot={false}
        />
      </LineChart>
    </ResponsiveContainer>
  )
}
