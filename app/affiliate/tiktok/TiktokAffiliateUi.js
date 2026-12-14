'use client'
import { useEffect, useRef, useState } from 'react'
import { KpiStage, MetricCard as ReportCard } from '../../../components/ui'
import {
  BadgePercent, CalendarDays, ChevronDown, ChevronUp, Clock, Mail, MessageCircle, Package, PackageCheck, Radio, Receipt, RotateCcw,
  ShoppingBag, TrendingUp, Truck, UserCheck, Users, Video, Wallet,
} from 'lucide-react'

export { KpiStage }

const CARD_LOOK = {
  'GMV dari kreator': { icon: Wallet, color: 'var(--accent-hover)' },
  'Produk yang terjual dari kreator': { icon: Package, color: 'var(--accent-primary)' },
  'Pengembalian dana': { icon: RotateCcw, color: 'var(--status-negative)' },
  'Video': { icon: Video, color: 'var(--accent-hover)' },
  'Siaran LIVE': { icon: Radio, color: 'var(--text-secondary)' },
  'Kreator yang memosting konten': { icon: Users, color: 'var(--accent-hover)' },
  'Rata-rata kreator yang memosting konten harian': { icon: Users, color: 'var(--accent-hover)' },
  'Kreator dengan penjualan': { icon: UserCheck, color: 'var(--accent-primary)' },
  'Rata-rata kreator dengan penjualan harian': { icon: UserCheck, color: 'var(--accent-primary)' },
  'Perkiraan komisi': { icon: BadgePercent, color: 'var(--status-positive)' },
  'Sampel terkirim': { icon: PackageCheck, color: 'var(--accent-hover)' },
  'GMV konten': { icon: Wallet, color: 'var(--accent-primary)' },
  'Perkiraan COGS': { icon: Receipt, color: 'var(--accent-primary)' },
  'Perkiraan ongkir': { icon: Truck, color: 'var(--accent-hover)' },
  'Jumlah konten sampel': { icon: Video, color: 'var(--accent-hover)' },
  'ROI 45 hari': { icon: TrendingUp, color: 'var(--status-positive)' },
  'Menunggu review': { icon: Clock, color: 'var(--text-secondary)' },
  'Siap dikirim': { icon: ShoppingBag, color: 'var(--accent-primary)' },
  Percakapan: { icon: MessageCircle, color: 'var(--accent-hover)' },
  'Belum dibaca': { icon: Mail, color: 'var(--accent-primary)' },
}

export const CENTER_PARTNER = 'Affiliate Center'

export const fmt = (n) => (Number(n) || 0).toLocaleString('id-ID')
export const fmtRp = (n) => 'Rp ' + (Number(n) || 0).toLocaleString('id-ID')
export const fmtX = (n) => `${(Number(n) || 0).toFixed(2)}x`
export const fmtPct = (n) => `${(Number(n) || 0).toLocaleString('id-ID', { maximumFractionDigits: 2 })}%`

export function fmtCompactRp(n) {
  const value = Number(n) || 0
  const abs = Math.abs(value)
  const sign = value < 0 ? '-' : ''
  const num = (v, digits) => v.toLocaleString('id-ID', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })
  if (abs >= 1e9) return `${sign}Rp${num(abs / 1e9, 1)}M`
  if (abs >= 1e6) return `${sign}Rp${num(abs / 1e6, 1)}jt`
  if (abs >= 1e3) return `${sign}Rp${num(abs / 1e3, 1)}rb`
  return fmtRp(value)
}

export function fmtFollowers(n) {
  const value = Number(n) || 0
  if (value >= 1e6) return `${(value / 1e6).toLocaleString('id-ID', { maximumFractionDigits: 1 })} jt`
  if (value >= 1e3) return `${(value / 1e3).toLocaleString('id-ID', { maximumFractionDigits: 1 })} rb`
  return fmt(value)
}

export function todayWib() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' })
}

export function monthStartWib() {
  return `${todayWib().slice(0, 7)}-01`
}

export function addDaysWib(iso, days) {
  const date = new Date(`${iso}T12:00:00+07:00`)
  date.setDate(date.getDate() + days)
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(date)
}

export function yesterdayWib() {
  return addDaysWib(todayWib(), -1)
}

const AFFILIATE_DATE_STORE = 'tiktok-affiliate-dates'

export function readStoredDates() {
  try {
    const raw = sessionStorage.getItem(AFFILIATE_DATE_STORE)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (parsed?.start && parsed?.end) return parsed
  } catch {
    return null
  }
  return null
}

export function writeStoredDates(start, end) {
  try {
    sessionStorage.setItem(AFFILIATE_DATE_STORE, JSON.stringify({ start, end }))
  } catch {
    /* ignore quota / private mode */
  }
}

export function useAffiliateDates() {
  const [dateStart, setDateStart] = useState(monthStartWib())
  const [dateEnd, setDateEnd] = useState(yesterdayWib())
  const ref = useRef({ start: dateStart, end: dateEnd })
  ref.current = { start: dateStart, end: dateEnd }
  useEffect(() => {
    const stored = readStoredDates()
    if (!stored?.start || !stored?.end) return
    if (stored.start === ref.current.start && stored.end === ref.current.end) return
    setDateStart(stored.start)
    setDateEnd(stored.end)
    ref.current = { start: stored.start, end: stored.end }
  }, [])
  return {
    dateStart,
    dateEnd,
    onStart(value) {
      setDateStart(value)
      ref.current.start = value
      writeStoredDates(value, ref.current.end)
    },
    onEnd(value) {
      setDateEnd(value)
      ref.current.end = value
      writeStoredDates(ref.current.start, value)
    },
  }
}

export function prevMonthRange() {
  const end = addDaysWib(monthStartWib(), -1)
  return { start: `${end.slice(0, 7)}-01`, end }
}

export function datePresets() {
  const end = yesterdayWib()
  const prev = prevMonthRange()
  return [
    { id: '1', label: 'Kemarin', start: end, end },
    { id: '7', label: '7 hari', start: addDaysWib(end, -6), end },
    { id: '30', label: '30 hari', start: addDaysWib(end, -29), end },
    { id: 'month', label: 'Bulan ini', start: monthStartWib(), end },
    { id: 'prev', label: 'Bulan lalu', start: prev.start, end: prev.end },
    { id: 'year', label: '1 tahun', start: addDaysWib(end, -364) < '2026-01-01' ? '2026-01-01' : addDaysWib(end, -364), end },
  ]
}

export function parseNote(row) {
  try {
    return JSON.parse(row?.keterangan_biaya || '{}')
  } catch {
    return {}
  }
}

export function MetricCard({ label, value, sub, icon, color, growth, days }) {
  const look = CARD_LOOK[label] || {}
  return (
    <ReportCard
      icon={icon || look.icon}
      color={color || look.color || 'var(--accent-hover)'}
      label={label}
      value={value}
      sub={sub}
      growth={growth}
      days={days}
      balanced
    />
  )
}

export function formatDateId(iso) {
  const [year, month, day] = String(iso || '').split('-')
  if (!year || !month || !day) return iso || ''
  return `${day}/${month}/${year}`
}

export function formatDateRangeId(start, end) {
  if (!start || !end) return ''
  if (start === end) return formatDateId(start)
  return `${formatDateId(start)} – ${formatDateId(end)}`
}

export function DateRangeBar({ dateStart, dateEnd, onStart, onEnd, onRefresh, refreshing, children }) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef(null)
  const presets = datePresets()
  const inputStyle = {
    width: 132,
    padding: '6px 8px',
    borderRadius: 6,
    border: '1px solid var(--border-default)',
    fontSize: 13,
    color: 'var(--text-primary)',
    background: 'var(--bg-surface)',
  }

  useEffect(() => {
    if (!open) return undefined
    function onDoc(event) {
      if (!rootRef.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [open])

  function applyRange(start, end) {
    onStart(start)
    onEnd(end)
    setOpen(false)
  }

  return (
    <div ref={rootRef} data-date-range="1" style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 8,
          height: 36,
          padding: '0 12px',
          borderRadius: 8,
          border: '1px solid var(--border-default)',
          background: 'var(--bg-surface)',
          color: 'var(--text-primary)',
          fontSize: 13,
          fontWeight: 500,
          cursor: 'pointer',
          whiteSpace: 'nowrap',
        }}
      >
        <CalendarDays />
        {formatDateRangeId(dateStart, dateEnd)}
        {open ? <ChevronUp /> : <ChevronDown />}
      </button>
      {onRefresh ? (
        <button
          type="button"
          onClick={onRefresh}
          disabled={refreshing}
          style={{
            height: 36,
            padding: '0 12px',
            borderRadius: 8,
            border: '1px solid var(--border-default)',
            background: 'var(--bg-surface)',
            color: 'var(--text-secondary)',
            fontSize: 13,
            cursor: refreshing ? 'default' : 'pointer',
          }}
        >
          {refreshing ? 'Memuat…' : 'Perbarui'}
        </button>
      ) : null}
      {children}
      {open ? (
        <div
          className="overlay-pop date-popover"
          style={{
          position: 'absolute',
          top: 44,
          right: 0,
          zIndex: 40,
          width: 'min(320px, calc(100vw - 24px))',
          maxWidth: 'calc(100vw - 24px)',
          padding: 12,
          background: 'var(--bg-surface)',
          border: '1px solid var(--border-subtle)',
          borderRadius: 12,
          boxShadow: '0 12px 32px rgba(37, 10, 51, 0.12)',
        }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
            {presets.map((preset) => {
              const active = dateStart === preset.start && dateEnd === preset.end
              return (
                <button
                  key={preset.id}
                  type="button"
                  className={`filter-seg${active ? ' is-active' : ''}`}
                  aria-pressed={active}
                  onClick={() => applyRange(preset.start, preset.end)}
                >
                  {preset.label}
                </button>
              )
            })}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <input type="date" value={dateStart} onChange={(e) => onStart(e.target.value)} style={inputStyle} />
            <span style={{ color: 'var(--text-muted)' }}>—</span>
            <input type="date" value={dateEnd} onChange={(e) => onEnd(e.target.value)} style={inputStyle} />
          </div>
        </div>
      ) : null}
    </div>
  )
}

export const COLLAB_FILTERS = [
  { id: 'all', label: 'Semua' },
  { id: 'open', label: 'Kolaborasi terbuka' },
  { id: 'target', label: 'Kolaborasi bertarget' },
  { id: 'partner', label: 'Mitra' },
]

export function CollabFilter({ value, onChange }) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef(null)
  const selected = COLLAB_FILTERS.find((row) => row.id === value) || COLLAB_FILTERS[0]

  useEffect(() => {
    if (!open) return undefined
    function onDoc(event) {
      if (!rootRef.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [open])

  return (
    <div ref={rootRef} style={{ position: 'relative' }}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 16,
          minWidth: 220,
          height: 36,
          padding: '0 12px',
          borderRadius: 8,
          border: open ? '1px solid var(--accent-primary)' : '1px solid var(--border-default)',
          background: 'var(--bg-surface)',
          color: 'var(--text-secondary)',
          fontSize: 13,
          cursor: 'pointer',
        }}
      >
        <span style={{ color: 'var(--accent-primary)' }}>Jenis kolaborasi</span>
        <span style={{ fontWeight: 600, marginLeft: 'auto' }}>{selected.label}</span>
        {open ? <ChevronUp /> : <ChevronDown />}
      </button>
      {open ? (
        <div style={{
          position: 'absolute',
          top: 42,
          left: 0,
          zIndex: 30,
          width: 280,
          background: 'var(--bg-surface)',
          border: '1px solid var(--border-default)',
          borderRadius: 10,
          boxShadow: '0 12px 32px rgba(17,24,39,0.12)',
          overflow: 'hidden',
        }}>
          {COLLAB_FILTERS.map((row) => {
            const active = row.id === selected.id
            return (
              <button
                key={row.id}
                type="button"
                onClick={() => {
                  onChange(row.id)
                  setOpen(false)
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  width: '100%',
                  padding: '10px 14px',
                  border: 'none',
                  background: active ? 'var(--bg-elevated)' : 'var(--bg-surface)',
                  textAlign: 'left',
                  fontSize: 13,
                  color: 'var(--text-primary)',
                  cursor: 'pointer',
                }}
              >
                <span style={{
                  width: 14,
                  height: 14,
                  borderRadius: 99,
                  border: active ? '4px solid var(--accent-primary)' : '1.5px solid var(--border-default)',
                  boxSizing: 'border-box',
                }} />
                {row.label}
              </button>
            )
          })}
          <p style={{
            margin: 0,
            padding: '10px 14px 12px',
            fontSize: 11,
            color: 'var(--accent-primary)',
            lineHeight: 1.45,
            borderTop: '1px solid var(--border-subtle)',
          }}>
            Data trafik dan interaksi hanya tersedia saat &quot;Semua&quot; kolaborasi dipilih.
          </p>
        </div>
      ) : null}
    </div>
  )
}

export function pageShellStyle() {
  return {
    width: '100%',
    maxWidth: '100%',
    minWidth: 0,
    boxSizing: 'border-box',
    fontFamily: 'inherit',
    paddingBottom: 8,
  }
}

export function CreatorPager({ total, page, pageSize, onPage, onPageSize }) {
  const pages = Math.max(1, Math.ceil((Number(total) || 0) / pageSize) || 1)
  const current = Math.min(Math.max(1, page), pages)
  const windowSize = Math.min(5, pages)
  const start = pages > 5
    ? Math.min(Math.max(1, current - 2), pages - 4)
    : 1
  const nums = Array.from({ length: windowSize }, (_, i) => start + i)
  const showLast = pages > 5 && !nums.includes(pages)
  const btn = (active, disabled) => ({
    minWidth: 28,
    height: 28,
    padding: '0 8px',
    border: 'none',
    borderRadius: 4,
    background: active ? 'var(--accent-primary)' : 'transparent',
    color: disabled ? 'var(--border-default)' : (active ? 'var(--primary-foreground)' : 'var(--text-secondary)'),
    fontSize: 13,
    fontWeight: active ? 600 : 400,
    cursor: disabled ? 'default' : 'pointer',
  })
  return (
    <div style={{
      display: 'flex',
      justifyContent: 'flex-end',
      alignItems: 'center',
      gap: 6,
      padding: '8px 16px',
      borderTop: '1px solid var(--border-subtle)',
      background: 'var(--bg-elevated)',
      fontSize: 13,
      color: 'var(--accent-primary)',
    }}>
      <span style={{ marginRight: 8 }}>Total baris: {fmt(total)}</span>
      <button type="button" disabled={current <= 1} onClick={() => onPage(current - 1)} style={btn(false, current <= 1)}>‹</button>
      {nums.map((n) => (
        <button key={n} type="button" onClick={() => onPage(n)} style={btn(n === current, false)}>{n}</button>
      ))}
      {showLast ? (
        <>
          <span>…</span>
          <button type="button" onClick={() => onPage(pages)} style={btn(current === pages, false)}>{pages}</button>
        </>
      ) : null}
      <button type="button" disabled={current >= pages} onClick={() => onPage(current + 1)} style={btn(false, current >= pages)}>›</button>
      <select
        value={pageSize}
        onChange={(e) => onPageSize(Number(e.target.value) || 20)}
        style={{
          height: 28,
          marginLeft: 4,
          padding: '0 8px',
          border: '1px solid var(--border-default)',
          borderRadius: 4,
          fontSize: 13,
          color: 'var(--text-secondary)',
          background: 'var(--bg-surface)',
        }}
      >
        {[20, 50, 100].map((size) => (
          <option key={size} value={size}>{size}/Halaman</option>
        ))}
      </select>
    </div>
  )
}

export const SAMPLE_STATUS_LABEL = {
  PENDING: 'Menunggu review',
  AWAITING_SHIPMENT: 'Penyiapan sampel',
  SHIPPED: 'Sampel terkirim',
  CONTENT_PENDING: 'Konten diposting',
  COMPLETED: 'Selesai / ada penjualan',
  OPS_COMPLETED: 'Selesai ops',
  REJECT_CANCELLED: 'Ditolak',
  OVERDUE_CANCELLED: 'Kedaluwarsa',
  WITHDRAW_CANCELLED: 'Ditarik kreator',
}
