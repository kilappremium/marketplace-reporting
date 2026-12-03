'use client'

import { memo, useCallback, useState } from 'react'

export const CHART_TICK = {
  fontSize: 11,
  fill: 'var(--muted-foreground)',
  fontFamily: 'inherit',
}

export const CHART_GRID = {
  stroke: 'var(--chart-grid)',
  strokeOpacity: 0.42,
  strokeDasharray: '3 8',
  vertical: false,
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
            {title ? <h2 className="chart-card-title">{title}</h2> : null}
            {subtitle ? <p className="chart-card-sub">{subtitle}</p> : null}
          </div>
          {legend ? <div className="chart-card-legend">{legend}</div> : null}
        </header>
      ) : null}
      <div
        className="chart-card-body"
        style={{ '--chart-h': `${minHeight}px`, minHeight, height: minHeight, width: '100%' }}
      >
        {loading ? (
          <ChartSkeleton minHeight={minHeight} />
        ) : empty ? (
          <p className="chart-card-empty">{emptyLabel}</p>
        ) : (
          <div className="chart-card-plot" style={{ minHeight, height: minHeight, width: '100%' }}>
            {children}
          </div>
        )}
      </div>
    </section>
  )
})
