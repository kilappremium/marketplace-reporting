'use client'

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { CHART_GRID, CHART_TICK, CHART_TOOLTIP_STYLE } from '../../../components/dashboard/chart-card'

export function TrafficRevenuePie({ data = [], pieColor, formatRp }) {
  return (
    <div className="traffic-omzet-pie">
      <ResponsiveContainer width="100%" height={168}>
        <PieChart margin={{ top: 4, right: 4, bottom: 4, left: 4 }}>
          <Pie
            animationDuration={200}
            animationEasing="ease-out"
            data={data}
            dataKey="value"
            nameKey="name"
            cx="50%"
            cy="50%"
            innerRadius={44}
            outerRadius={68}
            paddingAngle={2}
            stroke="var(--bg-surface)"
            strokeWidth={2}
          >
            {data.map((row, index) => <Cell key={row.name} fill={pieColor(row.name, index)} />)}
          </Pie>
          <Tooltip animationDuration={160} formatter={(value, name) => [formatRp(value), name]} contentStyle={CHART_TOOLTIP_STYLE} />
        </PieChart>
      </ResponsiveContainer>
    </div>
  )
}

export function TrafficReferrerBar({ data = [], formatSessions }) {
  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={data} layout="vertical" margin={{ left: 8, right: 8, top: 4, bottom: 4 }}>
        <CartesianGrid {...CHART_GRID} horizontal={false} />
        <XAxis type="number" tick={CHART_TICK} />
        <YAxis type="category" dataKey="name" width={100} tick={CHART_TICK} />
        <Tooltip animationDuration={160} formatter={(value) => [formatSessions(value), 'Sessions']} contentStyle={CHART_TOOLTIP_STYLE} />
        <Bar animationDuration={200} animationEasing="ease-out" dataKey="sessions" fill="var(--chart-website)" radius={[0, 6, 6, 0]} />
      </BarChart>
    </ResponsiveContainer>
  )
}

export function TrafficUtmBar({ data = [], formatSessions }) {
  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={data} margin={{ bottom: 36, left: 8, right: 8, top: 4 }}>
        <CartesianGrid {...CHART_GRID} />
        <XAxis dataKey="name" tick={CHART_TICK} interval={0} angle={-25} textAnchor="end" height={56} />
        <YAxis tick={CHART_TICK} />
        <Tooltip animationDuration={160} formatter={(value) => [formatSessions(value), 'Sessions']} contentStyle={CHART_TOOLTIP_STYLE} />
        <Bar animationDuration={200} animationEasing="ease-out" dataKey="sessions" fill="var(--chart-website)" radius={[6, 6, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  )
}
