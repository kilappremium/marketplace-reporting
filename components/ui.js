'use client'
import Link from 'next/link'
import { motion, useReducedMotion } from 'motion/react'
import { SubtleNumberDisplay } from './dashboard/subtle-number'
import { AnimatedNumber } from './animated-number'
import { DataReveal, PageSkeleton } from './data-reveal'
import { IconBubble } from './icon-bubble'
import { metricIconFor } from '../lib/dashboard/metricIcons'
import { ease } from '../lib/motion'

export const layout = {
  sidebar: 280,
  sidebarCollapsed: 64,
  topbar: 64,
}

export const ui = {
  page: { width: '100%' },
  canvas: 'var(--bg-canvas)',
  surface: 'var(--bg-surface)',
  ink: 'var(--text-primary)',
  muted: 'var(--text-secondary)',
  faint: 'var(--text-muted)',
  line: 'var(--border-default)',
  lineStrong: 'var(--border-strong)',
  accent: 'var(--accent-primary)',
  accent2: 'var(--accent-hover)',
  accentGrad: 'var(--accent-gradient)',
  accentSoft: 'var(--accent-soft)',
  accentLine: 'var(--border-default)',
  accentDeep: 'var(--accent-hover)',
  success: 'var(--status-success)',
  successBg: 'var(--status-success-bg)',
  danger: 'var(--status-danger)',
  dangerBg: 'var(--status-danger-bg)',
  card: {
    background: 'var(--glass-fill)',
    border: 'var(--glass-border)',
    borderRadius: 'var(--radius-card)',
    boxShadow: 'var(--glass-shadow)',
  },
  glass: {
    background: 'var(--glass-fill)',
    border: 'var(--glass-border)',
    borderRadius: 'var(--radius-card)',
    boxShadow: 'var(--glass-shadow)',
  },
  type: {
    kicker: { margin: 0, fontSize: 'var(--type-caption)', fontWeight: 500, letterSpacing: 0, color: 'var(--text-muted)', lineHeight: 1.3 },
    title: { margin: '4px 0 0', fontSize: 'var(--type-title)', fontWeight: 600, letterSpacing: '-0.01em', color: 'var(--text-primary)', lineHeight: 1.3 },
    section: { margin: 0, fontSize: 'var(--type-section)', fontWeight: 600, letterSpacing: '-0.015em', color: 'var(--text-primary)', lineHeight: 1.25 },
    widget: { margin: 0, fontSize: 'var(--type-widget)', fontWeight: 600, letterSpacing: '-0.005em', color: 'var(--text-primary)', lineHeight: 1.3 },
    body: { margin: '4px 0 0', fontSize: 'var(--type-body)', lineHeight: 1.5, color: 'var(--text-secondary)' },
    caption: { margin: 0, fontSize: 'var(--type-caption)', lineHeight: 1.4, color: 'var(--text-muted)' },
    kpi: { margin: 0, fontSize: 'var(--type-kpi)', fontWeight: 600, letterSpacing: '-0.02em', lineHeight: 1.15, color: 'var(--text-primary)', fontVariantNumeric: 'tabular-nums' },
  },
  field: {
    padding: '8px 12px',
    borderRadius: 'var(--radius-control)',
    border: '1px solid var(--border-default)',
    fontSize: 'var(--type-caption)',
    color: 'var(--text-primary)',
    background: 'var(--bg-surface)',
    width: 'auto',
  },
}

export const CHANNEL_TONE = {
  shopee: { bg: 'var(--accent-soft)', text: 'var(--text-primary)', color: 'var(--chart-shopee)' },
  tiktok: { bg: 'var(--accent-soft)', text: 'var(--text-secondary)', color: 'var(--chart-tiktok)' },
  meta: { bg: 'var(--accent-soft)', text: 'var(--text-primary)', color: 'var(--chart-brand)' },
  lazada: { bg: 'var(--accent-soft)', text: 'var(--text-secondary)', color: 'var(--chart-brand-hover)' },
  website: { bg: 'var(--accent-soft)', text: 'var(--text-primary)', color: 'var(--chart-website)' },
}

export function pillStyle(active, color) {
  return {
    padding: '7px 12px',
    borderRadius: 10,
    fontSize: 12,
    fontWeight: 600,
    cursor: 'pointer',
    border: active ? `1px solid ${color || ui.accent}` : `1px solid ${ui.line}`,
    background: active ? (color || ui.accent) : 'var(--bg-surface)',
    color: active ? 'var(--primary-foreground)' : ui.muted,
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    fontFamily: 'inherit',
  }
}

export function primaryBtn(disabled) {
  return {
    padding: '8px 16px',
    borderRadius: 10,
    fontSize: 13,
    fontWeight: 600,
    border: 'none',
    background: disabled ? 'var(--bg-elevated)' : ui.accent,
    color: disabled ? 'var(--text-muted)' : 'var(--primary-foreground)',
    cursor: disabled ? 'default' : 'pointer',
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    fontFamily: 'inherit',
  }
}

export function ghostBtn(color = ui.accent) {
  return {
    padding: '8px 16px',
    borderRadius: 10,
    fontSize: 13,
    fontWeight: 600,
    cursor: 'pointer',
    border: `1px solid ${color}`,
    background: 'var(--bg-surface)',
    color,
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    textDecoration: 'none',
    fontFamily: 'inherit',
  }
}

export { IconBubble }

export const GROWTH_TONE = {
  up: { key: 'up', color: 'var(--status-positive)', background: 'var(--status-positive-bg)', sign: '+' },
  down: { key: 'down', color: 'var(--status-negative)', background: 'var(--status-negative-bg)', sign: '−' },
  flat: { key: 'flat', color: 'var(--text-secondary)', background: 'var(--bg-subtle)', sign: '' },
}

export function growthToneOf(value) {
  const n = Number(value)
  if (n > 0) return GROWTH_TONE.up
  if (n < 0) return GROWTH_TONE.down
  return GROWTH_TONE.flat
}

export function TrendBadge(props) {
  return <GrowthBadge {...props} />
}

export function GrowthBadge({ value, days, lowerIsBetter, delay = 0 }) {
  if (value === undefined || value === null || Number.isNaN(Number(value))) return null
  const n = Number(value) || 0
  const tone = growthToneOf(lowerIsBetter ? -n : n)
  const dayCount = Number(days)
  const versus = dayCount > 0
    ? `vs ${dayCount.toLocaleString('id-ID')} hari sebelumnya`
    : 'vs periode sebelumnya'
  const formatted = `${tone.sign}${Math.abs(n).toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`
  return (
    <span className={`trend-pill kpi-number is-${tone.key}`}>
      <AnimatedNumber value={formatted} delay={delay} />
      <span className="trend-pill-vs">{versus}</span>
    </span>
  )
}

export function HeroStat({ label, value, growth, hint, lowerIsBetter, days, warning, action, icon }) {
  const Icon = metricIconFor(label, icon)
  return (
    <article className={`dash-kpi dash-kpi-hero kpi-lead${warning ? ' is-warning' : ''}`}>
      <p className="kpi-tile-label kpi-lead-label" title={label}>
        <IconBubble icon={Icon} tone="page" />
        <span className="kpi-tile-label-text">{label}</span>
        {action}
      </p>
      <p className={`kpi-lead-value${warning ? ' is-warning' : ''}`} title={value == null ? undefined : String(value)}>
        <SubtleNumberDisplay value={value} delay={0} />
      </p>
      <div className="kpi-lead-meta">
        <GrowthBadge value={growth} lowerIsBetter={lowerIsBetter} days={days} delay={0} />
        {hint ? <p className="kpi-lead-hint">{hint}</p> : null}
      </div>
    </article>
  )
}

export function CompactStat({ label, value, growth, lowerIsBetter, days, warning, icon, color: _color, href, action, delay = 0 }) {
  const Icon = metricIconFor(label, icon)
  const inner = (
    <>
      <p className="kpi-tile-label" title={label}>
        <IconBubble icon={Icon} />
        <span className="kpi-tile-label-text">{label}</span>
      </p>
      <p className={`kpi-tile-value${warning ? ' is-warning' : ''}`} title={value == null ? undefined : String(value)}>
        <SubtleNumberDisplay value={value} delay={delay} />
      </p>
      <div className="dash-kpi-meta">
        <GrowthBadge value={growth} lowerIsBetter={lowerIsBetter} days={days} delay={delay} />
        {action}
      </div>
    </>
  )
  if (href) {
    return (
      <Link href={href} className="dash-kpi-link">
        <div className={`dash-kpi kpi-tile${warning ? ' is-warning' : ''}`}>{inner}</div>
      </Link>
    )
  }
  return (
    <div className={`dash-kpi kpi-tile${warning ? ' is-warning' : ''}`}>
      {inner}
    </div>
  )
}

export function KpiStage({ lead, items = [], days, hint }) {
  const reduced = useReducedMotion()
  const tiles = [lead, ...items].filter(Boolean)
  if (!tiles.length) return null
  return (
    <div className="kpi-stage">
      {hint ? <p className="kpi-stage-hint">{hint}</p> : null}
      <div className="kpi-grid kpi-grid-4">
        {tiles.map((item, index) => (
          <motion.div
            key={item.label}
            initial={reduced ? false : { opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, delay: index * 0.04, ease: ease.out }}
          >
            <MetricCard
              icon={item.icon}
              label={item.label}
              value={item.value}
              growth={item.growth}
              sub={item.sub}
              warning={item.warning}
              lowerIsBetter={item.lowerIsBetter}
              days={days}
              href={item.href}
              delay={index * 0.04}
            />
          </motion.div>
        ))}
      </div>
    </div>
  )
}

export function StatCard({ label, value, growth, hint, lowerIsBetter, days, icon }) {
  const Icon = metricIconFor(label, icon)
  return (
    <div className="dash-kpi kpi-tile">
      <p className="kpi-tile-label" title={label}>
        <IconBubble icon={Icon} />
        <span className="kpi-tile-label-text">{label}</span>
      </p>
      <p className="kpi-tile-value"><SubtleNumberDisplay value={value} /></p>
      <GrowthBadge value={growth} lowerIsBetter={lowerIsBetter} days={days} />
      {hint ? <p className="kpi-tile-sub">{hint}</p> : null}
    </div>
  )
}

export function MetricCard({ icon, label, value, growth, sub, warning, lowerIsBetter, color: _color, dense, balanced, days, href, delay = 0 }) {
  const Icon = metricIconFor(label, icon)
  const inner = (
    <article
      className={`dash-kpi kpi-tile${warning ? ' is-warning' : ''}${dense ? ' is-dense' : ''}${balanced ? ' is-balanced' : ''}`}
    >
      <p className="kpi-tile-label" title={label}>
        <IconBubble icon={Icon} />
        <span className="kpi-tile-label-text">{label}</span>
      </p>
      <p className={`kpi-tile-value${warning ? ' is-warning' : ''}`} title={value == null ? undefined : String(value)}>
        <SubtleNumberDisplay value={value} delay={delay} />
      </p>
      <GrowthBadge value={growth} lowerIsBetter={lowerIsBetter} days={days} delay={delay} />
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

export function PageHeader({ kicker, title, sub, actions }) {
  return (
    <div style={{
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
      marginBottom: 0,
      flexWrap: 'wrap',
      gap: 12,
    }}>
      <div>
        {kicker ? (
          <p style={ui.type.kicker}>
            {kicker}
          </p>
        ) : null}
        {title ? (
          <h1 className="text-page-title" style={{ margin: kicker ? '4px 0 0' : 0 }}>
            {title}
          </h1>
        ) : null}
        {sub ? <p style={{ ...ui.type.body, maxWidth: 680, margin: title || kicker ? '6px 0 0' : 0 }}>{sub}</p> : null}
      </div>
      {actions ? (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>{actions}</div>
      ) : null}
    </div>
  )
}

export function FilterBar({ children }) {
  return (
    <div className="filter-toolbar is-stacked">
      <div className="filter-toolbar-row">
        {children}
      </div>
    </div>
  )
}

export function SectionCard({ children, style, className = '' }) {
  return (
    <div className={`widget-card widget-card-static ds-card ${className}`.trim()} style={{ padding: 24, ...style }}>
      {children}
    </div>
  )
}

export function EmptyState({ icon: Icon, title, sub, action }) {
  return (
    <div className="empty-enter empty-state widget-card">
      {Icon ? (
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 14 }}>
          <IconBubble icon={Icon} color="var(--text-muted)" size={48} />
        </div>
      ) : null}
      <p className="empty-state-title">{title}</p>
      {sub ? <p className="empty-state-sub">{sub}</p> : null}
      {action ? <div style={{ marginTop: 16 }}>{action}</div> : null}
    </div>
  )
}

export function FilterLabel({ children }) {
  return (
    <span className="filter-label">
      {children}
    </span>
  )
}

export const tableHead = {
  padding: '12px 16px',
  color: 'var(--text-muted)',
  fontWeight: 600,
  fontSize: 11,
  letterSpacing: 0,
  whiteSpace: 'nowrap',
  borderBottom: '1px solid var(--border-subtle)',
  background: 'var(--bg-subtle)',
}

export const tableCell = {
  padding: '14px 16px',
  color: 'var(--text-secondary)',
  fontVariantNumeric: 'tabular-nums',
}

/** Small action inside a table row: one height, radius and type size everywhere. */
export const rowAction = {
  height: 28,
  padding: '0 12px',
  fontSize: 12,
  fontWeight: 500,
  borderRadius: 8,
  whiteSpace: 'nowrap',
}

export function thStyle(align = 'left', extra = {}) {
  return { ...tableHead, textAlign: align, ...extra }
}

export function tdStyle(align = 'left', extra = {}) {
  const { strong, danger, nowrap = true, ...rest } = extra
  return {
    ...tableCell,
    textAlign: align,
    color: danger ? 'var(--status-negative)' : strong ? 'var(--text-primary)' : 'var(--text-secondary)',
    fontWeight: strong ? 500 : 400,
    whiteSpace: nowrap ? 'nowrap' : 'normal',
    ...rest,
  }
}

export function LoadingState({ label = 'Memuat data...', variant = 'page' }) {
  if (variant === 'page') {
    return <PageSkeleton kpis={4} />
  }
  return (
    <div className="loading-state" role="status" aria-live="polite">
      <div className="skeleton-stack" aria-hidden="true">
        <div className="skeleton skeleton-line" />
        <div className="skeleton skeleton-line short" />
      </div>
      <p className="loading-state-label">{label}</p>
    </div>
  )
}

export { DataReveal, PageSkeleton }
