'use client'

import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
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

function fmtRp(value) {
  if (value == null || value === '') return '-'
  return 'Rp ' + Number(value).toLocaleString('id-ID', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })
}

function fmtShare(share) {
  return ((Number(share) || 0) * 100).toLocaleString('id-ID', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }) + '%'
}

function fmtAxis(n) {
  const v = Number(n) || 0
  if (Math.abs(v) >= 1e6) return (v / 1e6).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + ' jt'
  if (Math.abs(v) >= 1e3) return (v / 1e3).toLocaleString('id-ID', { maximumFractionDigits: 0 }) + ' rb'
  return v.toLocaleString('id-ID')
}

function CompositionTooltip({ active, payload }) {
  if (!active || !payload?.length) return null
  const row = payload[0]?.payload
  if (!row) return null
  return (
    <div style={{
      background: 'var(--bg-surface)',
      border: '1px solid var(--border-default)',
      borderRadius: 8,
      padding: '8px 12px',
      fontSize: 12,
      boxShadow: '0 8px 20px rgba(16,24,40,0.08)',
    }}>
      <p style={{ margin: '0 0 4px', fontWeight: 700, color: 'var(--text-primary)' }}>{row.label}</p>
      <p style={{ margin: 0, color: 'var(--text-secondary)' }}>{fmtRp(row.sales)} · {fmtShare(row.share)}</p>
    </div>
  )
}

export function AmsTrendChart({ data = [], legend, empty = false }) {
  return (
    <ChartCard
      title="Penjualan Tren"
      legend={legend}
      empty={empty}
      emptyLabel="Belum ada tren penjualan untuk filter ini."
      minHeight={280}
    >
      <ResponsiveContainer width="100%" height={280}>
        <AreaChart data={data} margin={{ top: 8, right: 8, left: 8, bottom: 0 }}>
          <defs>
            <linearGradient id="amsSalesFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--chart-shopee)" stopOpacity={0.28} />
              <stop offset="100%" stopColor="var(--chart-shopee)" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid {...CHART_GRID} />
          <XAxis dataKey="label" tick={CHART_TICK} tickLine={false} axisLine={false} />
          <YAxis tickFormatter={fmtAxis} tick={CHART_TICK} tickLine={false} axisLine={false} width={58} />
          <Tooltip
            animationDuration={160}
            formatter={(v) => [fmtRp(v), 'Penjualan']}
            contentStyle={CHART_TOOLTIP_STYLE}
          />
          <Area
            animationDuration={200}
            animationEasing="ease-out"
            type="monotone"
            dataKey="sales"
            stroke="var(--chart-shopee)"
            strokeWidth={2.5}
            fill="url(#amsSalesFill)"
          />
        </AreaChart>
      </ResponsiveContainer>
    </ChartCard>
  )
}

export function AmsCompositionPie({ composition = [], colors = {} }) {
  return (
    <ResponsiveContainer width="100%" height={260}>
      <PieChart>
        <Pie
          animationDuration={200}
          animationEasing="ease-out"
          data={composition}
          dataKey="sales"
          nameKey="label"
          cx="50%"
          cy="50%"
          innerRadius={68}
          outerRadius={104}
          paddingAngle={2}
          stroke="var(--bg-widget)"
          strokeWidth={2}
        >
          {composition.map((row) => (
            <Cell key={row.id} fill={colors[row.id] || 'var(--accent-hover)'} />
          ))}
        </Pie>
        <Tooltip animationDuration={160} content={<CompositionTooltip />} />
      </PieChart>
    </ResponsiveContainer>
  )
}
