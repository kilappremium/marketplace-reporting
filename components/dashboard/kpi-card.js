'use client'

import Link from 'next/link'
import { GrowthBadge } from '../ui'
import { IconBubble } from '../icon-bubble'
import { metricIconFor } from '../../lib/dashboard/metricIcons'
import { SubtleNumberDisplay } from './subtle-number'

export function KpiCard({
  icon,
  color: _color,
  label,
  value,
  growth,
  days,
  lowerIsBetter,
  warning,
  href,
  action,
  sub,
  className = '',
}) {
  const Icon = metricIconFor(label, icon)
  const inner = (
    <article className={`dash-kpi kpi-tile ${warning ? 'is-warning' : ''} ${className}`.trim()}>
      {label ? (
        <p className="kpi-tile-label" title={label}>
          <IconBubble icon={Icon} />
          <span className="kpi-tile-label-text">{label}</span>
        </p>
      ) : null}
      <p className={`kpi-tile-value${warning ? ' is-warning' : ''}`} title={value == null ? undefined : String(value)}>
        <SubtleNumberDisplay value={value} delay={0} />
      </p>
      <div className="dash-kpi-meta">
        <GrowthBadge value={growth} lowerIsBetter={lowerIsBetter} days={days} delay={0} />
        {action}
      </div>
      {sub ? <p className="kpi-tile-sub">{sub}</p> : null}
    </article>
  )

  if (href) {
    return (
      <Link href={href} className="dash-kpi-link" aria-label={label || undefined}>
        {inner}
      </Link>
    )
  }
  return inner
}

export function HeroKpiCard({
  label,
  value,
  growth,
  days,
  hint,
  warning,
  action,
  metrics = [],
}) {
  return (
    <article className={`dash-kpi dash-kpi-hero ${warning ? 'is-warning' : ''}`.trim()}>
      <div className="widget-head" style={{ marginBottom: 0 }}>
        {label ? <h2 className="widget-title">{label}</h2> : null}
        {action || (hint ? <p className="widget-meta">{hint}</p> : null)}
      </div>
      <p className={`kpi-lead-value${warning ? ' is-warning' : ''}`} title={value == null ? undefined : String(value)}>
        <SubtleNumberDisplay value={value} />
      </p>
      <div className="kpi-lead-meta">
        <GrowthBadge value={growth} days={days} />
      </div>
      {metrics.length ? (
        <div className="hero-kpi-strip">
          {metrics.map((item) => (
            <div key={item.label} className="hero-kpi-metric">
              <p className="kpi-tile-label">{item.label}</p>
              <p className="hero-kpi-metric-value">
                <SubtleNumberDisplay value={item.value} />
              </p>
              <GrowthBadge value={item.growth} days={days} />
            </div>
          ))}
        </div>
      ) : null}
    </article>
  )
}
