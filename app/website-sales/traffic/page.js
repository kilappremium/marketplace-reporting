'use client'
import { useEffect, useState } from 'react'
import dynamic from 'next/dynamic'
import { Link2 } from 'lucide-react'
import { lastDayOfMonth, previousComparisonRange, rangeDayCount } from '../../../lib/marketplace/pengunjungPeriode'
import ExportButtons, { SUMMARY_COLUMNS, summaryRow } from '../../../components/ExportButtons'
import { FilterBar, FilterLabel, KpiStage, LoadingState, SectionCard, ghostBtn, growthToneOf, ui } from '../../../components/ui'
import { ChartSkeleton } from '../../../components/dashboard/chart-card'
import WebsiteReportTabs from '../WebsiteReportTabs'
import { cachedFetchJson } from '../../../lib/clientQueryCache'

const TrafficRevenuePie = dynamic(
  () => import('./TrafficCharts').then((mod) => mod.TrafficRevenuePie),
  { ssr: false, loading: () => <ChartSkeleton minHeight={200} /> },
)
const TrafficReferrerBar = dynamic(
  () => import('./TrafficCharts').then((mod) => mod.TrafficReferrerBar),
  { ssr: false, loading: () => <ChartSkeleton minHeight={220} /> },
)
const TrafficUtmBar = dynamic(
  () => import('./TrafficCharts').then((mod) => mod.TrafficUtmBar),
  { ssr: false, loading: () => <ChartSkeleton minHeight={220} /> },
)
import {
  clampDateRange,
  readDashboardDates,
  readDashboardDatesFromUrl,
  todayWib,
  writeDashboardDates,
} from '../../../lib/dashboard/dateFilter'

const fmt = (n) => (Number(n) || 0).toLocaleString('id-ID')
const fmtRp = (n) => `Rp ${Math.round(Number(n) || 0).toLocaleString('id-ID')}`
const growthPct = (curr, prev) => prev > 0 ? ((curr - prev) / prev * 100) : 0
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
const REFERRER_COLORS = {
  instagram: 'var(--chart-cat-3)',
  facebook: 'var(--chart-cat-2)',
  google: '#EE4D2D',
  direct: '#95BF47',
  '(langsung)': 'var(--chart-cat-5)',
  shopify: '#95BF47',
  threads: 'var(--chart-cat-1)',
  lainnya: 'var(--chart-cat-4)',
}
const PIE_FALLBACK = ['var(--chart-cat-2)', 'var(--chart-cat-3)', 'var(--chart-cat-5)', '#EE4D2D', '#95BF47', 'var(--chart-cat-1)', 'var(--chart-cat-4)']

function periodLabel(start, end) {
  if (!start || !end) return '—'
  const month = Number(start.slice(5, 7))
  const endMonth = Number(end.slice(5, 7))
  const sameMonth = start.slice(0, 7) === end.slice(0, 7)
  if (sameMonth && start.endsWith('-01') && end === lastDayOfMonth(start.slice(0, 7))) return MONTHS[month - 1]
  const startDay = Number(start.slice(8))
  const endDay = Number(end.slice(8))
  if (sameMonth) return `${startDay}–${endDay} ${MONTHS[month - 1]}`
  return `${startDay} ${MONTHS[month - 1]}–${endDay} ${MONTHS[endMonth - 1]}`
}

function growthTone(curr, prev) {
  const current = Number(curr) || 0
  const previous = Number(prev) || 0
  if (previous <= 0) {
    if (current > 0) return { text: 'Baru', ...growthToneOf(1) }
    return { text: '0%', ...growthToneOf(0) }
  }
  const pct = ((current - previous) / previous) * 100
  return {
    text: `${pct.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`,
    ...growthToneOf(pct),
  }
}

function GrowthPill({ curr, prev }) {
  const tone = growthTone(curr, prev)
  const text = tone.text === 'Baru' || tone.text === '0%'
    ? tone.text
    : `${tone.sign}${String(tone.text).replace(/^[-−]/, '')}`
  return (
    <span className="trend-pill kpi-number tabular-nums" style={{ color: tone.color }}>
      {text}
    </span>
  )
}

function prettyReferrer(name) {
  const raw = String(name || '').trim()
  if (!raw) return '—'
  const cleaned = raw.replace(/^\{\{\s*/, '').replace(/\s*\}\}$/, '').replace(/,/g, ', ')
  if (cleaned === '(langsung)') return 'Langsung'
  return cleaned.replace(/[-_]/g, ' ').replace(/\b([a-z])/g, (_, ch) => ch.toUpperCase())
}

function addDaysIso(iso, days) {
  const [year, month, day] = iso.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day + days))
  return date.toISOString().slice(0, 10)
}

function eachDay(start, end) {
  const days = []
  let cursor = start
  while (cursor && end && cursor <= end) {
    days.push(cursor)
    cursor = addDaysIso(cursor, 1)
  }
  return days
}

function prettyPath(path) {
  try {
    return decodeURIComponent(path || '/')
  } catch {
    return path || '/'
  }
}

function pieColor(name, index) {
  return REFERRER_COLORS[String(name || '').toLowerCase()] || PIE_FALLBACK[index % PIE_FALLBACK.length]
}

function previousMonthStartIso(today) {
  const [year, month] = String(today).slice(0, 7).split('-').map(Number)
  const prevMonth = month === 1 ? 12 : month - 1
  const prevYear = month === 1 ? year - 1 : year
  return `${prevYear}-${String(prevMonth).padStart(2, '0')}-01`
}

function DataTable({ columns, rows, empty }) {
  if (!rows.length) {
    return <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: 13 }}>{empty}</p>
  }
  return (
    <div className="table-scroll">
      <table className="data-table">
        <thead>
          <tr>
            {columns.map((col) => (
              <th key={col.key} style={{
                padding: '8px 10px',
                color: 'var(--text-muted)',
                fontWeight: 500,
                fontSize: 11,
                whiteSpace: 'nowrap',
                textAlign: col.align || 'left',
                borderBottom: '1px solid var(--border-subtle)',
              }}>{col.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={row.key || index}>
              {columns.map((col) => (
                <td key={col.key} style={{
                  padding: '7px 10px',
                  textAlign: col.align || 'left',
                  color: col.strong ? 'var(--text-primary)' : 'var(--text-secondary)',
                  fontWeight: col.strong ? 600 : 400,
                  whiteSpace: 'nowrap',
                }} className="tabular-nums">{col.value(row)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export default function WebsiteTrafficPage() {
  const today = todayWib()
  const [filterStart, setFilterStart] = useState(() => previousMonthStartIso(today))
  const [filterEnd, setFilterEnd] = useState(() => today)
  const [tab, setTab] = useState('traffic')
  const [report, setReport] = useState(null)
  const [prevReport, setPrevReport] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [needsScope, setNeedsScope] = useState(false)
  const [rangeReady, setRangeReady] = useState(false)
  const [rowLimit, setRowLimit] = useState('100')

  useEffect(() => {
    const stored = readDashboardDatesFromUrl() || readDashboardDates()
    if (stored) {
      setFilterStart(stored.start)
      setFilterEnd(stored.end)
    }
    setRangeReady(true)
  }, [])

  useEffect(() => {
    if (!rangeReady) return undefined
    let ignore = false
    async function load() {
      setLoading(true)
      setError('')
      setNeedsScope(false)
      try {
        const prevRange = previousComparisonRange(filterStart, filterEnd)
        const loadRange = async (start, end, withDaily) => {
          const params = new URLSearchParams({ dateStart: start, dateEnd: end, detail: '1', products: '0' })
          if (withDaily) params.set('dailySources', '1')
          const json = await cachedFetchJson(`/api/shopify-website-analytics?${params}`, { ttl: 60_000, timeout: 90_000 })
          if (json.error) {
            const failure = new Error(json.error || 'Gagal memuat laporan Shopify.')
            failure.needsScope = Boolean(json.needsScope)
            throw failure
          }
          return json
        }
        const current = await loadRange(filterStart, filterEnd, true)
        if (ignore) return
        setReport(current)
        setLoading(false)
        if (!prevRange) {
          setPrevReport(null)
          return
        }
        try {
          const previous = await loadRange(prevRange.start, prevRange.end, false)
          if (!ignore) setPrevReport(previous)
        } catch {
          if (!ignore) setPrevReport(null)
        }
      } catch (err) {
        if (!ignore) {
          setReport(null)
          setPrevReport(null)
          setNeedsScope(Boolean(err.needsScope))
          setError(err.message || 'Gagal memuat laporan Shopify.')
          setLoading(false)
        }
      }
    }
    load()
    return () => { ignore = true }
  }, [rangeReady, filterStart, filterEnd])

  function setRange(start, end) {
    const range = clampDateRange(start, end)
    if (!range) return
    setFilterStart(range.start)
    setFilterEnd(range.end)
    writeDashboardDates(range.start, range.end)
  }

  const funnel = report?.funnel || {}
  const prevFunnel = prevReport?.funnel || null
  const sessionGrowth = (curr, prev) => prevFunnel ? growthPct(Number(curr) || 0, Number(prev) || 0) : undefined
  const compareDays = rangeDayCount(filterStart, filterEnd)
  const bulanLaluStart = previousMonthStartIso(today)
  const presets = [
    { id: 'last', label: 'Bulan kemarin', start: bulanLaluStart, end: lastDayOfMonth(bulanLaluStart.slice(0, 7)) },
    { id: 'this', label: 'Bulan ini', start: `${today.slice(0, 7)}-01`, end: today },
    { id: 'both', label: '2 bulan', start: bulanLaluStart, end: today },
  ]
  const tabs = [
    { id: 'traffic', label: 'Referrer' },
    { id: 'utm', label: 'Performa UTM' },
  ]
  const referrerChart = (report?.referrers || []).slice(0, 8).map((row) => ({
    name: row.name.length > 18 ? `${row.name.slice(0, 18)}…` : row.name,
    sessions: row.sessions,
  }))
  const currentLabel = periodLabel(filterStart, filterEnd)
  const dailySource = (() => {
    const totals = new Map()
    const byDay = new Map()
    for (const row of report?.referrerDaily || []) {
      const tanggal = String(row.tanggal || '')
      if (!tanggal || tanggal < filterStart || tanggal > filterEnd) continue
      const name = row.name || '(langsung)'
      const sessions = Number(row.sessions) || 0
      if (!byDay.has(tanggal)) byDay.set(tanggal, new Map())
      const cells = byDay.get(tanggal)
      cells.set(name, (cells.get(name) || 0) + sessions)
      totals.set(name, (totals.get(name) || 0) + sessions)
    }
    const sources = [...totals.entries()]
      .filter(([, total]) => total > 0)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([name]) => name)
    const rows = eachDay(filterStart, filterEnd).reverse().map((tanggal) => {
      const cells = byDay.get(tanggal) || new Map()
      const values = {}
      let total = 0
      for (const name of sources) {
        const count = cells.get(name) || 0
        values[name] = count
        total += count
      }
      return { tanggal, values, total }
    })
    return { sources, rows }
  })()
  const visibleDaily = rowLimit === 'all' ? dailySource.rows : dailySource.rows.slice(0, Number(rowLimit) || 100)
  const dailyMissing = (Number(funnel.sessions) || 0) > 0 && !(report?.referrerDaily || []).length
  const revenueRows = (() => {
    const byName = new Map()
    for (const row of report?.revenueByReferrer || []) {
      byName.set(row.name, {
        name: row.name,
        revenue: Number(row.revenue) || 0,
        orders: Number(row.orders) || 0,
        prevRevenue: 0,
        prevOrders: 0,
      })
    }
    for (const row of prevReport?.revenueByReferrer || []) {
      const current = byName.get(row.name) || {
        name: row.name, revenue: 0, orders: 0, prevRevenue: 0, prevOrders: 0,
      }
      current.prevRevenue = Number(row.revenue) || 0
      current.prevOrders = Number(row.orders) || 0
      byName.set(row.name, current)
    }
    return [...byName.values()]
      .filter((row) => row.revenue > 0 || row.prevRevenue > 0 || row.orders > 0 || row.prevOrders > 0)
      .sort((a, b) => b.revenue - a.revenue || b.prevRevenue - a.prevRevenue)
  })()
  const revenueTotal = revenueRows.reduce((sum, row) => ({
    revenue: sum.revenue + row.revenue,
    prevRevenue: sum.prevRevenue + row.prevRevenue,
    orders: sum.orders + row.orders,
    prevOrders: sum.prevOrders + row.prevOrders,
  }), { revenue: 0, prevRevenue: 0, orders: 0, prevOrders: 0 })
  const revenuePie = (() => {
    const positive = revenueRows.filter((row) => row.revenue > 0)
    const top = positive.slice(0, 6).map((row) => ({ name: row.name, value: row.revenue }))
    const rest = positive.slice(6).reduce((sum, row) => sum + row.revenue, 0)
    if (rest > 0) top.push({ name: 'Lainnya', value: rest })
    return top
  })()
  const revenuePieTotal = revenuePie.reduce((sum, row) => sum + row.value, 0)
  const revenueShare = (value) => (
    revenuePieTotal > 0
      ? `${((value / revenuePieTotal) * 100).toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`
      : '0%'
  )
  const landingRows = (() => {
    const byKey = new Map()
    for (const row of report?.landingPages || []) {
      const key = `${row.referrer}\n${row.path}`
      const current = byKey.get(key) || {
        key,
        referrer: row.referrer,
        path: row.path,
        url: row.url,
        sessions: 0,
        visitors: 0,
        prevSessions: 0,
      }
      current.sessions += Number(row.sessions) || 0
      current.visitors += Number(row.visitors) || 0
      if (!current.url) current.url = row.url
      byKey.set(key, current)
    }
    for (const row of prevReport?.landingPages || []) {
      const key = `${row.referrer}\n${row.path}`
      const current = byKey.get(key) || {
        key,
        referrer: row.referrer,
        path: row.path,
        url: row.url,
        sessions: 0,
        visitors: 0,
        prevSessions: 0,
      }
      current.prevSessions += Number(row.sessions) || 0
      if (!current.url) current.url = row.url
      byKey.set(key, current)
    }
    return [...byKey.values()]
      .filter((row) => row.sessions > 0 || row.prevSessions > 0)
      .sort((a, b) => b.sessions - a.sessions || b.prevSessions - a.prevSessions)
      .slice(0, 20)
  })()
  const landingTotal = Number(funnel.sessions) || 0
  const landingShare = (value) => (
    landingTotal > 0
      ? `${((value / landingTotal) * 100).toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`
      : '0%'
  )
  const utmChart = (report?.utm || []).slice(0, 8).map((row) => ({
    name: [row.source, row.campaign].filter((part) => part && part !== '(kosong)').join(' · ').slice(0, 24) || '(tanpa UTM)',
    sessions: row.sessions,
  }))
  const prevReferrers = new Map(
    (prevReport?.referrers || []).map((row) => [`${row.source}|${row.name}`, row])
  )
  const exportSheets = [
    {
      name: 'Ringkasan',
      columns: SUMMARY_COLUMNS,
      rows: [
        summaryRow('Sessions', funnel.sessions || 0, prevFunnel?.sessions || 0, sessionGrowth(funnel.sessions, prevFunnel?.sessions)),
        summaryRow('Organic', funnel.organicSessions || 0, prevFunnel?.organicSessions || 0, sessionGrowth(funnel.organicSessions, prevFunnel?.organicSessions)),
        summaryRow('Ads', funnel.adsSessions || 0, prevFunnel?.adsSessions || 0, sessionGrowth(funnel.adsSessions, prevFunnel?.adsSessions)),
        summaryRow('Social', funnel.socialSessions || 0, prevFunnel?.socialSessions || 0, sessionGrowth(funnel.socialSessions, prevFunnel?.socialSessions)),
        summaryRow('Omzet per referrer', revenueTotal.revenue, revenueTotal.prevRevenue, growthPct(revenueTotal.revenue, revenueTotal.prevRevenue)),
        summaryRow('Pesanan per referrer', revenueTotal.orders, revenueTotal.prevOrders, growthPct(revenueTotal.orders, revenueTotal.prevOrders)),
      ],
    },
    {
      name: 'Harian sumber',
      columns: [
        { label: 'Tanggal', key: 'tanggal' },
        { label: 'Total sessions', value: (row) => Number(row.total) || 0 },
        ...dailySource.sources.map((name) => ({
          label: prettyReferrer(name),
          value: (row) => Number(row.values?.[name]) || 0,
        })),
      ],
      rows: dailyMissing ? [] : dailySource.rows,
    },
    {
      name: 'Harian',
      columns: [
        { label: 'Tanggal', key: 'tanggal' },
        { label: 'Sessions', value: (row) => Number(row.sessions) || 0 },
        { label: 'Visitors', value: (row) => Number(row.visitors) || 0 },
        { label: 'Organic', value: (row) => Number(row.organicSessions) || 0 },
        { label: 'Ads', value: (row) => Number(row.adsSessions) || 0 },
        { label: 'Social', value: (row) => Number(row.socialSessions) || 0 },
        { label: 'Add to cart', value: (row) => Number(row.addToCart) || 0 },
        { label: 'Add to cart rate %', value: (row) => Number(row.addToCartRate) || 0 },
        { label: 'Checkout', value: (row) => Number(row.checkout) || 0 },
        { label: 'Checkout rate %', value: (row) => Number(row.checkoutRate) || 0 },
        { label: 'Omzet', value: (row) => Number(row.revenue) || 0 },
        { label: 'Pesanan', value: (row) => Number(row.orders) || 0 },
      ],
      rows: report?.daily || [],
    },
    {
      name: 'Omzet referrer',
      columns: [
        { label: 'Referrer', value: (row) => prettyReferrer(row.name) },
        { label: 'Omzet', value: (row) => Number(row.revenue) || 0 },
        { label: 'Omzet lalu', value: (row) => Number(row.prevRevenue) || 0 },
        { label: 'Pesanan', value: (row) => Number(row.orders) || 0 },
        { label: 'Pesanan lalu', value: (row) => Number(row.prevOrders) || 0 },
        { label: 'Growth %', value: (row) => Number(growthPct(row.revenue, row.prevRevenue).toFixed(2)) },
      ],
      rows: revenueRows,
    },
    {
      name: 'Halaman masuk',
      columns: [
        { label: 'Referrer', value: (row) => prettyReferrer(row.referrer) },
        { label: 'Halaman', value: (row) => prettyPath(row.path) },
        { label: 'Sessions', value: (row) => Number(row.sessions) || 0 },
        { label: 'Share %', value: (row) => landingTotal > 0 ? Number((((Number(row.sessions) || 0) / landingTotal) * 100).toFixed(1)) : 0 },
        { label: 'Sessions lalu', value: (row) => Number(row.prevSessions) || 0 },
        { label: 'Growth %', value: (row) => Number(growthPct(row.sessions, row.prevSessions).toFixed(2)) },
      ],
      rows: landingRows,
    },
    {
      name: 'Referrer',
      columns: [
        { label: 'Sumber', key: 'source' },
        { label: 'Referrer', value: (row) => prettyReferrer(row.name) },
        { label: 'Kelompok', value: (row) => row.bucket === 'organic' ? 'Organic' : row.bucket === 'ads' ? 'Ads' : row.bucket === 'social' ? 'Social' : '' },
        { label: 'Sessions', value: (row) => Number(row.sessions) || 0 },
        { label: 'Visitors', value: (row) => Number(row.visitors) || 0 },
        { label: 'Sessions lalu', value: (row) => Number(prevReferrers.get(`${row.source}|${row.name}`)?.sessions) || 0 },
      ],
      rows: report?.referrers || [],
    },
    {
      name: 'UTM',
      columns: [
        { label: 'UTM Source', key: 'source' },
        { label: 'UTM Medium', key: 'medium' },
        { label: 'UTM Campaign', key: 'campaign' },
        { label: 'Sessions', value: (row) => Number(row.sessions) || 0 },
        { label: 'Visitors', value: (row) => Number(row.visitors) || 0 },
      ],
      rows: report?.utm || [],
    },
  ]
  return (
    <div className="ds-page" style={ui.page}>
      <WebsiteReportTabs />

      <FilterBar>
        <FilterLabel>Periode</FilterLabel>
        <input type="date" value={filterStart} min="2026-01-01" max={today}
          onChange={(e) => setRange(e.target.value, filterEnd)}
          style={ui.field} />
        <span style={{ color: ui.line }}>—</span>
        <input type="date" value={filterEnd} min="2026-01-01" max={today}
          onChange={(e) => setRange(filterStart, e.target.value)}
          style={ui.field} />
        {presets.map((preset) => {
          const active = filterStart === preset.start && filterEnd === preset.end
          return (
            <button
              key={preset.id}
              type="button"
              className={`filter-seg${active ? ' is-active' : ''}`}
              aria-pressed={active}
              onClick={() => setRange(preset.start, preset.end)}
            >
              {preset.label}
            </button>
          )
        })}
        <div className="filter-toolbar-actions">
          <ExportButtons
            filename="website-traffic"
            sheets={exportSheets}
            disabled={loading || !report}
          />
        </div>
      </FilterBar>

      {loading ? (
        <LoadingState label="Memuat laporan Shopify..." />
      ) : error ? (
        <div className="glass-box" style={{ padding: '28px 22px' }}>
          <p style={{ margin: '0 0 8px', fontWeight: 600, color: 'var(--status-negative)' }}>Laporan sesi belum bisa diambil</p>
          <p style={{ margin: '0 0 16px', fontSize: 13, color: 'var(--status-negative)', lineHeight: 1.5 }}>{error}</p>
          {needsScope ? (
            <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: '0 0 16px', lineHeight: 1.5 }}>
              Tambahkan scope <b>read_reports</b> dan Protected customer data level 2, lalu hubungkan ulang toko.
            </p>
          ) : null}
          <a href="/shopify-connect" style={{ ...ghostBtn('var(--accent-primary)'), textDecoration: 'none' }}>
            <Link2 size={14} /> Hubungkan ulang Shopify
          </a>
        </div>
      ) : (
        <>
          <KpiStage
            days={compareDays}
            hint={currentLabel}
            lead={{
              label: 'Sessions',
              value: fmt(funnel.sessions),
              growth: sessionGrowth(funnel.sessions, prevFunnel?.sessions),
            }}
            items={[
              { label: 'Organic', value: fmt(funnel.organicSessions), growth: sessionGrowth(funnel.organicSessions, prevFunnel?.organicSessions) },
              { label: 'Ads', value: fmt(funnel.adsSessions), growth: sessionGrowth(funnel.adsSessions, prevFunnel?.adsSessions) },
              { label: 'Social', value: fmt(funnel.socialSessions), growth: sessionGrowth(funnel.socialSessions, prevFunnel?.socialSessions) },
            ]}
          />

          <SectionCard style={{ marginBottom: 18 }}>
            <div style={{
              display: 'flex', justifyContent: 'space-between',
              alignItems: 'center', marginBottom: 16, gap: 12, flexWrap: 'wrap',
            }}>
              <p style={{ margin: 0, fontWeight: 600, fontSize: 14, color: ui.ink }}>
                Rincian harian ({dailySource.rows.length} hari)
              </p>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: ui.muted }}>
                Tampilkan
                <select value={rowLimit} onChange={(e) => setRowLimit(e.target.value)} style={ui.field}>
                  <option value="20">20 baris</option>
                  <option value="50">50 baris</option>
                  <option value="100">100 baris</option>
                  <option value="all">Tampilkan seluruh baris</option>
                </select>
              </label>
            </div>
            {dailyMissing ? (
              <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: 13 }}>
                Rincian harian traffic source belum masuk. Muat ulang halaman.
              </p>
            ) : !dailySource.sources.length ? (
              <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: 13 }}>Belum ada sesi traffic source pada periode ini.</p>
            ) : (
              <div className="table-scroll">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th className="is-name">Tanggal</th>
                      <th className="is-num">Total</th>
                      {dailySource.sources.map((name) => (
                        <th key={name} className="is-num">{prettyReferrer(name)}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {visibleDaily.map((row) => (
                      <tr key={row.tanggal}>
                        <td className="is-name" style={{ fontWeight: 600 }}>{row.tanggal}</td>
                        <td className="is-num" style={{ fontWeight: 600 }}>{fmt(row.total)}</td>
                        {dailySource.sources.map((name) => (
                          <td key={name} className="is-num">{fmt(row.values[name])}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </SectionCard>

          <SectionCard style={{ marginBottom: 18 }}>
            <div className="widget-head">
              <h2 className="widget-title">Omzet per referrer</h2>
            </div>
            <div className="traffic-split">
              <div className="table-scroll">
                <table className="data-table traffic-omzet-table">
                  <thead>
                    <tr>
                      <th className="is-name">Referrer</th>
                      <th className="is-num">Omzet</th>
                      <th className="is-num">Omzet lalu</th>
                      <th className="is-num">Pesanan</th>
                      <th className="is-num">Pesanan lalu</th>
                      <th className="is-num">Growth</th>
                    </tr>
                  </thead>
                  <tbody>
                    {revenueRows.length ? revenueRows.map((row) => (
                      <tr key={row.name}>
                        <td className="is-name">{prettyReferrer(row.name)}</td>
                        <td className="is-num">{fmtRp(row.revenue)}</td>
                        <td className="is-num">{fmtRp(row.prevRevenue)}</td>
                        <td className="is-num">{fmt(row.orders)}</td>
                        <td className="is-num">{fmt(row.prevOrders)}</td>
                        <td className="is-num"><GrowthPill curr={row.revenue} prev={row.prevRevenue} /></td>
                      </tr>
                    )) : (
                      <tr>
                        <td colSpan={6} style={{ padding: '14px 10px', color: 'var(--text-muted)' }}>Belum ada omzet fulfilled pada periode ini.</td>
                      </tr>
                    )}
                  </tbody>
                  {revenueRows.length ? (
                    <tfoot>
                      <tr>
                        <td className="is-name">Total</td>
                        <td className="is-num">{fmtRp(revenueTotal.revenue)}</td>
                        <td className="is-num">{fmtRp(revenueTotal.prevRevenue)}</td>
                        <td className="is-num">{fmt(revenueTotal.orders)}</td>
                        <td className="is-num">{fmt(revenueTotal.prevOrders)}</td>
                        <td className="is-num"><GrowthPill curr={revenueTotal.revenue} prev={revenueTotal.prevRevenue} /></td>
                      </tr>
                    </tfoot>
                  ) : null}
                </table>
              </div>
              <div className="traffic-omzet-chart">
                {revenuePie.length ? (
                  <>
                    <TrafficRevenuePie
                      data={revenuePie.map((row) => ({ ...row, name: prettyReferrer(row.name) }))}
                      pieColor={(name, index) => pieColor(revenuePie[index]?.name || name, index)}
                      formatRp={fmtRp}
                    />
                    <div className="traffic-omzet-legend">
                      {revenuePie.map((row, index) => (
                        <div key={row.name} className="traffic-omzet-legend-row">
                          <span className="traffic-omzet-legend-dot" style={{ background: pieColor(row.name, index) }} />
                          <span className="traffic-omzet-legend-name">{prettyReferrer(row.name)}</span>
                          <span className="traffic-omzet-legend-share">{revenueShare(row.value)}</span>
                        </div>
                      ))}
                    </div>
                  </>
                ) : (
                  <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: 13 }}>Belum ada komposisi omzet.</p>
                )}
              </div>
            </div>
          </SectionCard>

          <SectionCard style={{ marginBottom: 18 }}>
            <p style={{ margin: '0 0 14px', fontWeight: 600, fontSize: 15, color: ui.ink }}>
              Halaman masuk
              <span style={{ marginLeft: 8, fontWeight: 500, fontSize: 12, color: ui.muted }}>{fmt(landingTotal)} sesi</span>
            </p>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th className="is-name">Referrer</th>
                    <th>Halaman</th>
                    <th className="is-num">Sessions</th>
                    <th className="is-num">Share</th>
                    <th className="is-num">Growth</th>
                  </tr>
                </thead>
                <tbody>
                    {landingRows.length ? landingRows.map((row) => (
                    <tr key={row.key}>
                      <td className="is-name" style={{ whiteSpace: 'nowrap' }}>{prettyReferrer(row.referrer)}</td>
                      <td>
                        <span className="traffic-path" title={row.url || row.path}>{prettyPath(row.path)}</span>
                      </td>
                      <td className="is-num" style={{ fontWeight: 500 }}>{fmt(row.sessions)}</td>
                      <td className="is-num">{landingShare(row.sessions)}</td>
                      <td className="is-num"><GrowthPill curr={row.sessions} prev={row.prevSessions} /></td>
                    </tr>
                  )) : (
                    <tr>
                        <td colSpan={5} style={{ padding: '14px 10px', color: 'var(--text-muted)' }}>Belum ada sesi landing page pada periode ini.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </SectionCard>

          <SectionCard>
            <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
              {tabs.map((item) => (
                <button key={item.id} type="button" onClick={() => setTab(item.id)}
                  style={{
                    padding: '7px 14px', borderRadius: 10, fontSize: 12, fontWeight: 600, cursor: 'pointer',
                    border: '1px solid var(--widget-border)',
                    background: tab === item.id ? 'var(--bg-elevated)' : 'transparent',
                    color: tab === item.id ? 'var(--text-primary)' : 'var(--text-secondary)',
                  }}>{item.label}</button>
              ))}
            </div>
            {tab === 'traffic' ? (
              <>
                {referrerChart.length ? (
                  <div style={{ marginBottom: 16, height: 220 }}>
                    <TrafficReferrerBar data={referrerChart} formatSessions={fmt} />
                  </div>
                ) : null}
                <DataTable
                  empty="Tidak ada sesi pada periode ini."
                  rows={report.referrers.map((row, index) => ({ ...row, key: `${row.source}|${row.name}|${index}` }))}
                  columns={[
                    { key: 'source', label: 'Sumber', value: (row) => row.source || '—' },
                    { key: 'name', label: 'Referrer', strong: true, value: (row) => prettyReferrer(row.name) },
                    { key: 'bucket', label: 'Kelompok', value: (row) => row.bucket === 'organic' ? 'Organic' : row.bucket === 'ads' ? 'Ads' : row.bucket === 'social' ? 'Social' : '—' },
                    { key: 'sessions', label: 'Sessions', align: 'right', value: (row) => fmt(row.sessions) },
                    { key: 'visitors', label: 'Visitors', align: 'right', value: (row) => fmt(row.visitors) },
                  ]}
                />
              </>
            ) : (
              <>
                {utmChart.length > 0 ? (
                  <div style={{ marginBottom: 16, height: 220 }}>
                    <TrafficUtmBar data={utmChart} formatSessions={fmt} />
                  </div>
                ) : null}
                <DataTable
                  empty="Tidak ada sesi ber-UTM pada periode ini."
                  rows={report.utm.map((row, index) => ({ ...row, key: `${row.source}|${row.medium}|${row.campaign}|${index}` }))}
                  columns={[
                    { key: 'source', label: 'UTM Source', strong: true, value: (row) => row.source },
                    { key: 'medium', label: 'UTM Medium', value: (row) => row.medium },
                    { key: 'campaign', label: 'UTM Campaign', value: (row) => row.campaign },
                    { key: 'sessions', label: 'Sessions', align: 'right', value: (row) => fmt(row.sessions) },
                    { key: 'visitors', label: 'Visitors', align: 'right', value: (row) => fmt(row.visitors) },
                  ]}
                />
              </>
            )}
          </SectionCard>
        </>
      )}
    </div>
  )
}
