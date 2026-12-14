'use client'

import {
  Bar,
  BarChart,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  CHART_AXIS,
  CHART_BAR_CURSOR,
  CHART_PIE_PROPS,
  CHART_TICK,
  CHART_TOOLTIP_PROPS,
  CHART_TRACK_BAR_PROPS,
  formatChartAxis,
} from '../../../components/dashboard/chart-card'

export function TrafficRevenuePie({ data = [], pieColor, formatRp }) {
  return (
    <div className="traffic-omzet-pie">
      <ResponsiveContainer width="100%" height={168}>
        <PieChart margin={{ top: 4, right: 4, bottom: 4, left: 4 }}>
          <Pie
            {...CHART_PIE_PROPS}
            data={data}
            dataKey="value"
            nameKey="name"
            cx="50%"
            cy="50%"
            innerRadius={44}
            outerRadius={68}
            stroke="var(--bg-surface)"
            strokeWidth={2}
          >
            {data.map((row, index) => <Cell key={row.name} fill={pieColor(row.name, index)} cursor="pointer" />)}
          </Pie>
          <Tooltip {...CHART_TOOLTIP_PROPS} formatter={(value, name) => [formatRp(value), name]} />
        </PieChart>
      </ResponsiveContainer>
    </div>
  )
}

export function TrafficReferrerBar({ data = [], formatSessions }) {
  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={data} layout="vertical" margin={{ left: 8, right: 12, top: 8, bottom: 8 }}>
        <XAxis type="number" tick={CHART_TICK} {...CHART_AXIS} tickFormatter={formatChartAxis} />
        <YAxis type="category" dataKey="name" width={100} tick={CHART_TICK} {...CHART_AXIS} />
        <Tooltip {...CHART_TOOLTIP_PROPS} cursor={CHART_BAR_CURSOR} formatter={(value) => [formatSessions(value), 'Sessions']} />
        <Bar {...CHART_TRACK_BAR_PROPS} maxBarSize={20} dataKey="sessions" fill="var(--chart-website)" />
      </BarChart>
    </ResponsiveContainer>
  )
}

export function TrafficUtmBar({ data = [], formatSessions }) {
  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={data} margin={{ bottom: 48, left: 8, right: 12, top: 8 }}>
        <XAxis dataKey="name" tick={CHART_TICK} {...CHART_AXIS} interval={0} angle={-25} textAnchor="end" height={56} />
        <YAxis tick={CHART_TICK} {...CHART_AXIS} tickFormatter={formatChartAxis} />
        <Tooltip {...CHART_TOOLTIP_PROPS} cursor={CHART_BAR_CURSOR} formatter={(value) => [formatSessions(value), 'Sessions']} />
        <Bar {...CHART_TRACK_BAR_PROPS} dataKey="sessions" fill="var(--chart-website)" />
      </BarChart>
    </ResponsiveContainer>
  )
}
