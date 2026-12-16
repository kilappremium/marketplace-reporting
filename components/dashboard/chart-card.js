'use client'

import { memo, useCallback, useState } from 'react'
import { DataReveal } from '../data-reveal'

export const CHART_TICK = {
  fontSize: 12,
  fill: 'var(--text-muted)',
  fontFamily: 'inherit',
  fontVariantNumeric: 'tabular-nums',
}

export const CHART_GRID = {
  stroke: 'var(--chart-grid)',
  strokeOpacity: 1,
  strokeDasharray: '3 5',
  vertical: false,
}

export const CHART_MARGIN = { top: 8, right: 12, left: 4, bottom: 8 }
export const CHART_MARGIN_DUAL = { top: 8, right: 48, left: 4, bottom: 8 }
export const CHART_BAR_RADIUS = [8, 8, 0, 0]
export const CHART_BAR_RADIUS_H = [0, 8, 8, 0]
// Single-series bars sit as full pills on a pale track. Recharts clamps the
// radius to half the bar's short side, so thin daily bars stay well formed.
export const CHART_BAR_RADIUS_PILL = 8
export const CHART_BAR_TRACK = { fill: 'var(--chart-track)', radius: CHART_BAR_RADIUS_PILL }
export const CHART_LEGEND_PROPS = { iconType: 'circle', iconSize: 8 }

export const CHART_AXIS = {
  tickLine: false,
  axisLine: false,
}

export const CHART_MOTION_MS = 320
export const CHART_FEEDBACK_MS = 160

export function ChartHairline({ points, x, y, width, height }) {
  if (Array.isArray(points) && points.length >= 2) {
    const start = points[0]
    const end = points[1]
    return (
      <line
        className="chart-hairline"
        x1={start.x}
        y1={start.y}
        x2={end.x}
        y2={end.y}
        stroke="var(--chart-brand)"
        strokeWidth={1}
        pointerEvents="none"
      />
    )
  }
  if (width > 0 && height > 0 && Number.isFinite(x) && Number.isFinite(y)) {
    return (
      <rect
        className="chart-bar-guide"
        x={x}
        y={y}
        width={width}
        height={height}
        fill="color-mix(in srgb, var(--chart-brand) 14%, transparent)"
        pointerEvents="none"
      />
    )
  }
  return null
}

export function ChartActiveDot({ cx, cy, fill, r = 4.5 }) {
  if (!Number.isFinite(cx) || !Number.isFinite(cy)) return null
  return (
    <g className="chart-active-dot" pointerEvents="none">
      <circle className="chart-active-halo" cx={cx} cy={cy} r={10} fill={fill} />
      <circle cx={cx} cy={cy} r={r} fill={fill} stroke="var(--bg-surface)" strokeWidth={2} />
    </g>
  )
}

export function ChartTooltip({
  active,
  payload,
  label,
  formatter,
  labelFormatter,
}) {
  if (!active || !payload?.length) return null
  const title = labelFormatter ? labelFormatter(label, payload) : label
  const rows = payload.filter((item) => item != null && item.hide !== true)
  if (!rows.length) return null
  return (
    <div className="chart-tooltip" role="status">
      {title ? <p className="chart-tooltip-label">{title}</p> : null}
      <ul className="chart-tooltip-list">
        {rows.map((item, index) => {
          const key = item.dataKey || item.name || index
          let value = item.value
          let name = item.name
          if (typeof formatter === 'function') {
            const formatted = formatter(item.value, item.dataKey || item.name, item, index, payload)
            if (Array.isArray(formatted)) {
              value = formatted[0]
              name = formatted[1]
            } else if (formatted != null) {
              value = formatted
            }
          }
          return (
            <li key={String(key)} className="chart-tooltip-row">
              <span
                className="chart-tooltip-swatch"
                style={{ background: item.color || item.fill || item.stroke || 'var(--chart-brand)' }}
              />
              <span className="chart-tooltip-name">{name}</span>
              <span className="chart-tooltip-value">{value}</span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

export const CHART_LINE_DOT = {
  r: 3,
  strokeWidth: 2,
  stroke: 'var(--bg-surface)',
}

export const CHART_LINE_PROPS = {
  type: 'monotone',
  strokeWidth: 2,
  strokeLinecap: 'round',
  dot: CHART_LINE_DOT,
  activeDot: ChartActiveDot,
  animationDuration: CHART_MOTION_MS,
  animationEasing: 'ease-out',
}

export function chartLineProps(index = 0) {
  return {
    ...CHART_LINE_PROPS,
    animationBegin: 40 + Math.min(Number(index) || 0, 4) * 40,
  }
}

export const CHART_ACTIVE_BAR = {
  fillOpacity: 1,
}

export const CHART_BAR_PROPS = {
  animationDuration: CHART_MOTION_MS,
  animationEasing: 'ease-out',
  radius: CHART_BAR_RADIUS,
  activeBar: CHART_ACTIVE_BAR,
}

export function chartBarProps(index = 0) {
  return {
    ...CHART_BAR_PROPS,
    maxBarSize: 28,
    animationBegin: 40 + Math.min(Number(index) || 0, 4) * 40,
  }
}

// One series per chart: pill bar on a pale track. Grouped series keep
// chartBarProps, a track per group would read as an extra series.
export const CHART_TRACK_BAR_PROPS = {
  ...CHART_BAR_PROPS,
  radius: CHART_BAR_RADIUS_PILL,
  background: CHART_BAR_TRACK,
  maxBarSize: 40,
}

export function chartTrackBarProps(index = 0) {
  return {
    ...CHART_TRACK_BAR_PROPS,
    animationBegin: 40 + Math.min(Number(index) || 0, 4) * 40,
  }
}

export const CHART_PIE_PROPS = {
  animationDuration: CHART_MOTION_MS,
  animationEasing: 'ease-out',
  paddingAngle: 3,
  cornerRadius: 6,
}

export const CHART_TOOLTIP_STYLE = {
  fontSize: 12,
  borderRadius: 12,
  border: '1px solid var(--widget-border)',
  background: 'var(--card)',
  boxShadow: 'var(--shadow-dropdown)',
  color: 'var(--text-primary)',
  fontVariantNumeric: 'tabular-nums',
}

export const CHART_LINE_CURSOR = <ChartHairline />
export const CHART_BAR_CURSOR = <ChartHairline />

export const CHART_TOOLTIP_PROPS = {
  animationDuration: CHART_FEEDBACK_MS,
  animationEasing: 'ease-out',
  content: <ChartTooltip />,
  contentStyle: CHART_TOOLTIP_STYLE,
}

export function useLegendHover() {
  const [hovered, setHovered] = useState(null)
  const legendHover = {
    onMouseEnter: (entry) => {
      setHovered(entry?.dataKey || entry?.value || null)
    },
    onMouseLeave: () => setHovered(null),
  }
  const dim = useCallback((key) => {
    if (!hovered || hovered === key) return 1
    return 0.22
  }, [hovered])
  return { hovered, legendHover, dim }
}

export function formatChartAxis(value) {
  const n = Number(value) || 0
  const abs = Math.abs(n)
  if (abs >= 1e9) return `${(n / 1e9).toLocaleString('id-ID', { maximumFractionDigits: 1 })}M`
  if (abs >= 1e6) return `${(n / 1e6).toLocaleString('id-ID', { maximumFractionDigits: 0 })}jt`
  if (abs >= 1e3) return `${(n / 1e3).toLocaleString('id-ID', { maximumFractionDigits: 0 })}rb`
  return n.toLocaleString('id-ID')
}

export function useChartSeries() {
  const [hidden, setHidden] = useState({})
  const onLegendClick = useCallback((entry) => {
    const key = entry?.dataKey || entry?.value
    if (!key) return
    setHidden((prev) => ({ ...prev, [key]: !prev[key] }))
  }, [])
  return { hidden, onLegendClick }
}

export function ChartSkeleton({ minHeight = 320 }) {
  return (
    <div
      className="chart-skeleton"
      style={{ minHeight }}
      role="status"
      aria-live="polite"
      aria-label="Memuat grafik"
    >
      <span className="sr-only">Memuat grafik</span>
    </div>
  )
}

export const ChartCard = memo(function ChartCard({
  title,
  subtitle,
  legend,
  loading = false,
  empty = false,
  emptyLabel = 'Belum ada data grafik.',
  minHeight = 320,
  children,
}) {
  return (
    <section className="chart-card">
      {(title || subtitle || legend) ? (
        <header className="chart-card-head">
          <div className="chart-card-copy">
            {title ? <h2 className="chart-card-title text-panel-title">{title}</h2> : null}
            {subtitle ? <p className="chart-card-sub">{subtitle}</p> : null}
          </div>
          {legend ? <div className="chart-card-legend">{legend}</div> : null}
        </header>
      ) : null}
      <div
        className="chart-card-body"
        style={{ '--chart-h': `${minHeight}px`, minHeight, height: minHeight, width: '100%' }}
      >
        <DataReveal loading={loading} skeleton={<ChartSkeleton minHeight={minHeight} />}>
          {empty ? (
            <p className="chart-card-empty">{emptyLabel}</p>
          ) : (
            <div className="chart-card-plot" style={{ minHeight, height: minHeight, width: '100%' }}>
              {children}
            </div>
          )}
        </DataReveal>
      </div>
    </section>
  )
})
