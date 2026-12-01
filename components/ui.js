'use client'
import Link from 'next/link'
import {
  Ban, Eye, Megaphone, Minus, MousePointerClick, Package, Percent, Receipt,
  Repeat, ShoppingBag, TrendingDown, TrendingUp, Users, Video, Wallet,
} from 'lucide-react'
import { useTiltHandlers } from './dashboard/tilt-surface'
import { SubtleNumberDisplay } from './dashboard/subtle-number'
import { IconBubble } from './icon-bubble'

export const layout = {
  sidebar: 240,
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
    kicker: { margin: 0, fontSize: 'var(--type-caption)', fontWeight: 600, letterSpacing: '0.08em', color: 'var(--text-muted)', lineHeight: 1.3 },
    title: { margin: '4px 0 0', fontSize: 'var(--type-title)', fontWeight: 600, letterSpacing: '-0.02em', color: 'var(--text-primary)', lineHeight: 1.25 },
    section: { margin: 0, fontSize: 'var(--type-section)', fontWeight: 600, letterSpacing: '-0.01em', color: 'var(--text-primary)', lineHeight: 1.3 },
    widget: { margin: 0, fontSize: 'var(--type-widget)', fontWeight: 600, color: 'var(--text-primary)', lineHeight: 1.35 },
    body: { margin: '4px 0 0', fontSize: 'var(--type-body)', lineHeight: 1.5, color: 'var(--text-secondary)' },
    caption: { margin: 0, fontSize: 'var(--type-caption)', lineHeight: 1.4, color: 'var(--text-muted)' },
    kpi: { margin: 0, fontSize: 'var(--type-kpi)', fontWeight: 700, letterSpacing: '-0.03em', lineHeight: 1.15, color: 'var(--text-primary)', fontVariantNumeric: 'tabular-nums' },
  },
  field: {
    padding: '8px 12px',
    borderRadius: 'var(--radius-pill)',
    border: '1px solid var(--border-default)',
    fontSize: 'var(--type-caption)',
    color: 'var(--text-primary)',
    background: 'var(--bg-surface)',
    outline: 'none',
    width: 'auto',
  },
}

export const CHANNEL_TONE = {
  shopee: { bg: 'var(--accent-soft)', text: 'var(--text-primary)', color: 'var(--chart-shopee)' },
  tiktok: { bg: 'var(--accent-soft)', text: 'var(--text-secondary)', color: 'var(--chart-tiktok)' },
  meta: { bg: 'var(--accent-soft)', text: 'var(--text-primary)', color: 'var(--accent-primary)' },
  lazada: { bg: 'var(--accent-soft)', text: 'var(--text-secondary)', color: 'var(--accent-hover)' },
  website: { bg: 'var(--accent-soft)', text: 'var(--text-primary)', color: 'var(--chart-website)' },
}

export function pillStyle(active, color) {
  return {
    padding: '7px 12px',
    borderRadius: 999,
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
    borderRadius: 999,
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
    borderRadius: 999,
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
  up: { color: 'var(--status-positive)', background: 'var(--status-positive-bg)', Icon: TrendingUp },
  down: { color: 'var(--status-negative)', background: 'var(--status-negative-bg)', Icon: TrendingDown },
  flat: { color: 'var(--text-secondary)', background: 'var(--bg-subtle)', Icon: Minus },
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

export function GrowthBadge({ value, days, lowerIsBetter }) {
  if (value === undefined || value === null || Number.isNaN(Number(value))) return null
  const n = Number(value) || 0
  const tone = growthToneOf(lowerIsBetter ? -n : n)
  const Icon = tone.Icon
  const dayCount = Number(days)
  const versus = dayCount > 0
    ? `vs ${dayCount.toLocaleString('id-ID')} hari sebelumnya`
    : 'vs sblm'
  return (
    <span
      className="trend-pill kpi-number"
      style={{ background: tone.background, color: tone.color, width: 'fit-content', alignSelf: 'flex-start' }}
    >
      <Icon size={12} color={tone.color} />
      {Math.abs(n).toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%
      <span className="trend-pill-vs">{versus}</span>
    </span>
  )
}

function iconForKpi(label, icon) {
  if (icon) return icon
  const text = String(label || '').toLowerCase()
  if (text.includes('cancel') || text.includes('batal') || text.includes('expired') || text.includes('gagal')) return Ban
  if (text.includes('visitor') || text.includes('pengunjung') || text.includes('dilihat')) return Eye
  if (text.includes('ctr') || text.includes('klik')) return MousePointerClick
  if (text.includes('session') || text.includes('sesi') || text.includes('customer') || text.includes('pembeli') || text.includes('affiliate')) return Users
  if (text.includes('live') || text.includes('siaran')) return Video
  if (text.includes('ads') || text.includes('iklan') || text.includes('roas') || text.includes('biaya')) return Megaphone
  if (text.includes('repeat')) return Repeat
  if (text.includes('produk')) return Package
  if (text.includes('aov') || text.includes('pesanan') || text.includes('order') || text.includes('checkout') || text.includes('konversi')) return ShoppingBag
  if (text.includes('rate') || text.includes('cvr') || text.includes('%') || text.includes('roi')) return Percent
  if (text.includes('gmv') || text.includes('omzet') || text.includes('penjualan') || text.includes('komisi')) return Wallet
  return Receipt
}

function TiltKpi({ className, children, style }) {
  const tilt = useTiltHandlers()
  return (
    <article
      ref={tilt.ref}
      className={className}
      style={style}
      onPointerEnter={tilt.onPointerEnter}
      onPointerMove={tilt.onPointerMove}
      onPointerLeave={tilt.onPointerLeave}
      onPointerCancel={tilt.onPointerCancel}
    >
      {children}
    </article>
  )
}

export function HeroStat({ label, value, growth, hint, lowerIsBetter, days, warning, action }) {
  return (
    <div className={`dash-kpi dash-kpi-hero kpi-lead${warning ? ' is-warning' : ''}`}>
      <div className="widget-head" style={{ marginBottom: 0 }}>
        <h2 className="widget-title">{label}</h2>
        {action || (hint ? <p className="widget-meta">{hint}</p> : null)}
      </div>
      <p className={`kpi-lead-value${warning ? ' is-warning' : ''}`} title={value == null ? undefined : String(value)}>
        <SubtleNumberDisplay value={value} />
      </p>
      <div className="kpi-lead-meta">
        <GrowthBadge value={growth} lowerIsBetter={lowerIsBetter} days={days} />
      </div>
    </div>
  )
}

export function CompactStat({ label, value, growth, lowerIsBetter, days, warning, icon, color, href, action }) {
  const inner = (
    <>
      {icon ? <IconBubble icon={icon} color={warning ? 'var(--status-negative)' : (color || 'var(--accent-primary)')} size={36} /> : null}
      <p className="kpi-tile-label" title={label}>{label}</p>
      <p className={`kpi-tile-value${warning ? ' is-warning' : ''}`} title={value == null ? undefined : String(value)}>
        <SubtleNumberDisplay value={value} />
      </p>
      <div className="dash-kpi-meta">
        <GrowthBadge value={growth} lowerIsBetter={lowerIsBetter} days={days} />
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
  const tiles = [
    lead ? { ...lead, sub: lead.sub || hint || lead.hint } : null,
    ...items,
  ].filter(Boolean)
  return (
    <div className="tilt-grid kpi-grid kpi-grid-4">
      {tiles.map((item) => (
        <MetricCard
          key={item.label}
          icon={iconForKpi(item.label, item.icon)}
          label={item.label}
          value={item.value}
          growth={item.growth}
          sub={item.sub}
          warning={item.warning}
          lowerIsBetter={item.lowerIsBetter}
          color={item.color}
          days={days}
          href={item.href}
        />
      ))}
    </div>
  )
}

export function StatCard({ icon, label, value, growth, color, hint, lowerIsBetter, days }) {
  return (
    <div className="dash-kpi kpi-tile">
      <IconBubble icon={icon} color={color || 'var(--accent-primary)'} size={36} />
      <p className="kpi-tile-label">{label}</p>
      <p className="kpi-tile-value"><SubtleNumberDisplay value={value} /></p>
      <GrowthBadge value={growth} lowerIsBetter={lowerIsBetter} days={days} />
      {hint ? <p className="kpi-tile-sub">{hint}</p> : null}
    </div>
  )
}

export function MetricCard({ icon, label, value, growth, sub, warning, lowerIsBetter, color, dense, balanced, days, href }) {
  const Glyph = iconForKpi(label, icon)
  const inner = (
    <TiltKpi
      className={`dash-kpi kpi-tile is-tilt${warning ? ' is-warning' : ''}${dense ? ' is-dense' : ''}`}
      style={dense ? { padding: '14px 16px', minHeight: 112 } : undefined}
    >
      <IconBubble icon={Glyph} color={warning ? 'var(--status-negative)' : (color || 'var(--accent-primary)')} size={dense ? 28 : 36} />
      <p className="kpi-tile-label" style={balanced ? { minHeight: '2.6em' } : undefined} title={label}>{label}</p>
      <p className={`kpi-tile-value${warning ? ' is-warning' : ''}`} title={value == null ? undefined : String(value)}>
        <SubtleNumberDisplay value={value} />
      </p>
      <GrowthBadge value={growth} lowerIsBetter={lowerIsBetter} days={days} />
      {sub ? <p className="kpi-tile-sub">{sub}</p> : null}
    </TiltKpi>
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
          <h1 style={{ ...ui.type.title, margin: kicker ? '4px 0 0' : 0 }}>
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
  letterSpacing: '0.06em',
  textTransform: 'uppercase',
  whiteSpace: 'nowrap',
  borderBottom: '1px solid var(--border-subtle)',
  background: 'var(--bg-subtle)',
}

export const tableCell = {
  padding: '14px 16px',
  color: 'var(--text-secondary)',
  fontVariantNumeric: 'tabular-nums',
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
    fontWeight: strong ? 600 : 500,
    whiteSpace: nowrap ? 'nowrap' : 'normal',
    ...rest,
  }
}

export function LoadingState({ label = 'Memuat data...' }) {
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
