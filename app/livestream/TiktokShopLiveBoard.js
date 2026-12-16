'use client'
import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import {
  fetchLivestreamRows,
  invalidateLivestreamCache,
  isKilapHostSession,
  peekLivestreamRows,
} from '../../lib/livestream'
import { syncLivestreamForm } from '../../lib/autoSync'
import { cachedQuery } from '../../lib/clientQueryCache'
import {
  TIKTOK_SHOP_ACCOUNTS,
  TIKTOK_SHOP_SHIFT_OPTIONS,
  accountKeyOf,
  accountLabelOf,
  allRosterHosts,
  attributeTiktokShopLive,
  mergeHostOverrides,
  parseSessionKey,
  parseTiktokShopLiveMarker,
  liveTimeRange,
  groupAttributedSessions,
  shiftWindowOnDate,
  shortShiftLabel,
  sliceSessionKey,
  summarizeHosts,
} from '../../lib/tiktokShopLiveRoster'
import { computeLiveMetrics, growthPct, LIVE_DAILY_COLUMNS, liveDailyRows, shiftHoursOf } from '../../lib/liveMetrics'
import LiveNav from './LiveNav'
import LiveMetricsPanel from './LiveMetricsPanel'
import ExportButtons, { SUMMARY_COLUMNS, summaryRow } from '../../components/ExportButtons'
import { DataReveal, LoadingState, ui } from '../../components/ui'
import { FilterInlineField, FilterPill, FilterSegGroup, FilterToolbar, FilterToolbarRow } from '../../components/dashboard/filter-toolbar'
import { useUndo } from '../../components/undo-toast'
import { previousComparisonRange, rangeDayCount } from '../../lib/marketplace/pengunjungPeriode'

const PLATFORM = 'TikTok Shop'
const QUERY = { platform: PLATFORM }
const SESSION_PAGE_SIZE = 10
const HOST_REPORT_POLL_MS = 60_000
const HOST_REPORT_SELECT = 'tanggal,nama_host,brand,jadwal_sesi,gmv,pesanan,penonton,durasi_jam,bukti_screenshot,created_at'

const fmt = (n) => (!n && n !== 0) ? '-' : Number(n).toLocaleString('id-ID')
const fmtRp = (n) => (!n && n !== 0) ? '-' : 'Rp ' + Number(n).toLocaleString('id-ID')
const fmtPct = (n) => (!n && n !== 0) ? '-' : Number(n).toFixed(2) + '%'
const sum = (arr, key) => arr.reduce((total, row) => total + (Number(row[key]) || 0), 0)

function patchRowsFromLive(rows, lives) {
  if (!lives?.length) return rows
  return rows.map((row) => {
    const bukti = String(row?.bukti_screenshot || '')
    const live = lives.find((item) => bukti === item.marker || bukti.startsWith(`${item.marker}:`))
    if (!live) return row
    return {
      ...row,
      gmv: live.gmv,
      pesanan: live.orders,
      penonton: live.viewers,
      total_penonton: live.views,
      klik_produk_tiktok: live.clicks,
      ctr_tiktok: live.ctr,
      err_tiktok: live.err,
      durasi_jam: live.durationHours,
      gpm_tayangan: live.gpm,
      startTime: live.startTime,
    }
  })
}

const PERIODS = [
  { id: 'today', label: 'Hari ini' },
  { id: 'yesterday', label: 'Kemarin' },
  { id: '7d', label: '7 hari' },
  { id: 'month', label: 'Bulan ini' },
]

function wibIsoDate(offsetDays = 0) {
  const date = new Date(Date.now() + offsetDays * 86400000)
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(date)
}

function monthStartOf(iso) {
  return `${String(iso || '').slice(0, 7)}-01`
}

function rangeForPeriod(id, today) {
  if (id === 'today') return { start: today, end: today }
  if (id === 'yesterday') {
    const day = wibIsoDate(-1)
    return { start: day, end: day }
  }
  if (id === '7d') return { start: wibIsoDate(-6), end: today }
  if (id === 'month') return { start: monthStartOf(today), end: today }
  return null
}

function sliceDate(slice) {
  return slice?.date || slice?.row?.tanggal || ''
}

function parseJadwal(jadwal) {
  const parts = String(jadwal || '').split(' · ').map((part) => part.trim()).filter(Boolean)
  return {
    account: parts[0] || '',
    shift: parts[1] || '',
    title: parts.slice(2).join(' · '),
  }
}

function accountOf(row) {
  return accountKeyOf(row.nama_host) || parseJadwal(row.jadwal_sesi).account || ''
}

function shiftOf(row) {
  return parseJadwal(row.jadwal_sesi).shift || row.jadwal_sesi || ''
}

function rowIsLive(row, lives) {
  const markers = [row?.bukti_screenshot, ...(row?.buktiList || [])].filter(Boolean)
  return (lives || []).some((live) => markers.some((bukti) => (
    bukti === live.marker || String(bukti).startsWith(`${live.marker}:`)
  )))
}

function titleOf(row) {
  return parseJadwal(row.jadwal_sesi).title || ''
}

function wibDayStart(iso) {
  const ms = new Date(`${String(iso || '').slice(0, 10)}T00:00:00+07:00`).getTime()
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : 0
}

function sessionTimeWindow(session) {
  if (!session?.date) return null
  const rosterWindow = shiftWindowOnDate(session.date, session.shiftKey)
  if (rosterWindow) return rosterWindow
  const { from, to } = shiftHoursOf(session.shiftKey)
  const midnight = wibDayStart(session.date)
  if (!midnight) return null
  return {
    start: midnight + Math.round(from * 3600),
    end: midnight + Math.round(to * 3600),
  }
}

function liveOverlapsSession(row, session) {
  if (!session) return false
  const account = accountKeyOf(row?.nama_host)
  if (session.accountKey && account && account !== session.accountKey) return false
  const range = liveTimeRange(row)
  const window = sessionTimeWindow(session)
  if (!window || range.end <= range.start) return false
  return range.start < window.end && range.end > window.start
}

function minuteTargetsFor(rows, filterStart, filterEnd, session) {
  const from = filterStart ? wibDayStart(filterStart) : 0
  const to = filterEnd ? wibDayStart(filterEnd) + 86400 : 0
  const lives = []
  const seen = new Set()
  for (const row of rows || []) {
    const marker = parseTiktokShopLiveMarker(row?.bukti_screenshot)
    if (!marker.id || seen.has(marker.id)) continue
    const range = liveTimeRange(row)
    const duration = Math.max(
      Number(row?.durasi_jam) || 0,
      range.end > range.start ? (range.end - range.start) / 3600 : 0,
    )
    const forceShort = duration < 5 && liveOverlapsSession(row, session)
    if (duration < 5 && !forceShort) continue
    if (from && to && (range.end <= from || range.start >= to)) continue
    seen.add(marker.id)
    lives.push({ id: marker.id, end: marker.end || range.end || 0, duration })
  }
  lives.sort((a, b) => b.duration - a.duration)
  return lives
}

function sessionOptionLabel(slice) {
  const date = slice.date || sliceDate(slice) || ''
  const shift = shortShiftLabel(slice.shiftKey) || 'Sesi'
  const account = slice.accountLabel || accountLabelOf(slice.accountKey) || '—'
  const host = slice.hostName || '—'
  return `${date} · ${account} · ${shift} · ${host}`
}

export default function TiktokShopLiveBoard() {
  const today = wibIsoDate(0)
  const monthRange = rangeForPeriod('month', today)
  const [rows, setRows] = useState(() => peekLivestreamRows(QUERY) || [])
  const [loading, setLoading] = useState(!peekLivestreamRows(QUERY)?.length)
  const [syncMsg, setSyncMsg] = useState('')
  const [period, setPeriod] = useState('month')
  const [filterStart, setFilterStart] = useState(monthRange.start)
  const [filterEnd, setFilterEnd] = useState(monthRange.end)
  const [filterHost, setFilterHost] = useState('')
  const [filterAccount, setFilterAccount] = useState('')
  const [filterShift, setFilterShift] = useState('')
  const [filterSession, setFilterSession] = useState('')
  const [liveNow, setLiveNow] = useState([])
  const [dailyHosts, setDailyHosts] = useState([])
  const [shopLive, setShopLive] = useState(null)
  const [shopLivePrev, setShopLivePrev] = useState(null)
  const [minuteSeries, setMinuteSeries] = useState(null)
  const [minuteState, setMinuteState] = useState('loading')
  const [sessionPage, setSessionPage] = useState(1)
  const { push: pushUndo } = useUndo()

  function applyPeriod(nextPeriod) {
    setPeriod(nextPeriod)
    const range = rangeForPeriod(nextPeriod, wibIsoDate(0))
    if (!range) return
    setFilterStart(range.start)
    setFilterEnd(range.end)
    setSessionPage(1)
  }

  function setCustomStart(value) {
    setPeriod('custom')
    setFilterStart(value)
  }

  function setCustomEnd(value) {
    setPeriod('custom')
    setFilterEnd(value)
  }

  useEffect(() => {
    setSessionPage(1)
  }, [filterStart, filterEnd, filterHost, filterAccount, filterShift, filterSession])

  useEffect(() => {
    if (!filterSession) return
    const selected = parseSessionKey(filterSession)
    if (!selected) {
      setFilterSession('')
      return
    }
    if (filterStart && selected.date < filterStart) setFilterSession('')
    else if (filterEnd && selected.date > filterEnd) setFilterSession('')
  }, [filterStart, filterEnd, filterSession])

  async function loadRows({ force = false } = {}) {
    setLoading(true)
    try {
      const data = await fetchLivestreamRows({ ...QUERY, force })
      setRows(data || [])
    } catch (error) {
      setSyncMsg(`error:${error.message}`)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let ignore = false
    async function pullHostReports({ force = false } = {}) {
      try {
        await syncLivestreamForm({ force }).catch(() => {})
        invalidateLivestreamCache()
        const report = await fetchLivestreamRows({
          platform: 'Tiktok',
          select: HOST_REPORT_SELECT,
          force: true,
        })
        if (!ignore) setDailyHosts((report || []).filter(isKilapHostSession))
      } catch {
        if (!ignore) setDailyHosts([])
      }
    }
    ;(async () => {
      await loadRows()
      if (ignore) return
      await pullHostReports({ force: true })
    })()
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return
      pullHostReports({ force: true })
    }, HOST_REPORT_POLL_MS)
    const onVisible = () => {
      if (document.visibilityState === 'visible') pullHostReports({ force: true })
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      ignore = true
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  const hostOverrides = useMemo(() => mergeHostOverrides(dailyHosts), [dailyHosts])
  const selectedSession = useMemo(() => parseSessionKey(filterSession), [filterSession])
  const minuteTargets = useMemo(
    () => minuteTargetsFor(rows, filterStart, filterEnd, selectedSession),
    [rows, filterStart, filterEnd, selectedSession],
  )
  const minutesLoading = minuteTargets.length > 0 && minuteState !== 'ready' && minuteState !== 'error'
  const attributed = useMemo(() => {
    if (minutesLoading) return []
    const series = minuteState === 'error' ? null : minuteSeries
    return (rows || []).flatMap((row) => attributeTiktokShopLive(row, hostOverrides, null, series))
  }, [rows, hostOverrides, minuteSeries, minuteState, minutesLoading])
  useEffect(() => {
    const lives = minuteTargets.map(({ id, end }) => ({ id, end }))
    if (!lives.length) {
      setMinuteSeries(null)
      setMinuteState('ready')
      return undefined
    }
    setMinuteState('loading')
    const ac = new AbortController()
    ;(async () => {
      try {
        const res = await fetch('/api/tiktok-shop-live-minutes', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ lives }),
          signal: ac.signal,
        })
        const data = await res.json()
        if (!res.ok) throw new Error(data.error || 'Gagal memuat menit live')
        if (ac.signal.aborted) return
        setMinuteSeries(data.series || {})
        setMinuteState('ready')
      } catch (error) {
        if (error.name === 'AbortError') return
        if (!ac.signal.aborted) setMinuteState('error')
      }
    })()
    return () => ac.abort()
  }, [minuteTargets])

  const periodSlices = useMemo(() => {
    return attributed.filter((slice) => {
      const date = sliceDate(slice)
      if (filterStart && date < filterStart) return false
      if (filterEnd && date > filterEnd) return false
      if (filterAccount && slice.accountKey !== filterAccount) return false
      if (filterShift && slice.shiftKey !== filterShift) return false
      return true
    })
  }, [attributed, filterStart, filterEnd, filterAccount, filterShift])

  const filteredSlices = useMemo(() => {
    return periodSlices.filter((slice) => {
      if (filterHost && slice.hostName !== filterHost) return false
      if (filterSession && sliceSessionKey(slice) !== filterSession) return false
      return true
    })
  }, [periodSlices, filterHost, filterSession])
  const sessionOptions = useMemo(() => {
    const source = filterHost
      ? periodSlices.filter((slice) => slice.hostName === filterHost)
      : periodSlices
    const byKey = new Map()
    for (const slice of source) {
      const key = sliceSessionKey(slice)
      if (!key || byKey.has(key)) continue
      byKey.set(key, slice)
    }
    return [...byKey.entries()]
      .sort((a, b) => String(b[1].date || '').localeCompare(String(a[1].date || '')))
      .slice(0, 80)
  }, [periodSlices, filterHost])

  const sessionRows = useMemo(
    () => groupAttributedSessions(filteredSlices, { perDay: true })
      .sort((a, b) => String(b.tanggal).localeCompare(String(a.tanggal)) || (Number(b.gmv) || 0) - (Number(a.gmv) || 0)),
    [filteredSlices],
  )
  const sessionPageCount = Math.max(1, Math.ceil(sessionRows.length / SESSION_PAGE_SIZE))
  const sessionPageSafe = Math.min(sessionPage, sessionPageCount)
  const pagedSessions = sessionRows.slice(
    (sessionPageSafe - 1) * SESSION_PAGE_SIZE,
    sessionPageSafe * SESSION_PAGE_SIZE,
  )
  const sessionPageButtons = useMemo(() => {
    const pages = []
    for (let page = 1; page <= sessionPageCount; page += 1) {
      const near = sessionPageCount <= 5 || page === 1 || page === sessionPageCount || Math.abs(page - sessionPageSafe) <= 1
      if (!near) continue
      if (pages.length && page - pages[pages.length - 1] > 1) pages.push('...')
      pages.push(page)
    }
    return pages
  }, [sessionPageCount, sessionPageSafe])
  const prevRange = useMemo(
    () => (filterStart && filterEnd ? previousComparisonRange(filterStart, filterEnd) : null),
    [filterStart, filterEnd],
  )
  const shopWide = !filterHost && !filterAccount && !filterShift && !filterSession
  const sessionWindows = useMemo(() => {
    if (shopWide) return null
    const merged = []
    const sorted = filteredSlices
      .map((slice) => sessionTimeWindow({ date: sliceDate(slice), shiftKey: slice.shiftKey }))
      .filter((item) => item && item.end > item.start)
      .sort((a, b) => a.start - b.start)
    for (const window of sorted) {
      const last = merged[merged.length - 1]
      if (last && window.start <= last.end + 60) last.end = Math.max(last.end, window.end)
      else merged.push({ ...window })
    }
    return merged
  }, [shopWide, filteredSlices])
  useEffect(() => {
    if (!filterStart || !filterEnd) {
      setShopLive(null)
      setShopLivePrev(null)
      return undefined
    }
    const ac = new AbortController()
    const load = (start, end) => cachedQuery(
      `tiktok-shop-live-overview:${start}:${end}`,
      () => fetch(
        `/api/tiktok-shop-live-overview?dateStart=${start}&dateEnd=${end}`,
        { signal: ac.signal },
      ).then(async (res) => {
        const data = await res.json()
        if (!res.ok) throw new Error(data.error || 'Gagal memuat Dashboard Live TikTok')
        return data
      }),
      { ttl: 60_000 },
    )
    ;(async () => {
      try {
        const current = await load(filterStart, filterEnd)
        if (ac.signal.aborted) return
        setShopLive(current)
        if (prevRange?.start && prevRange?.end) {
          const previous = await load(prevRange.start, prevRange.end)
          if (!ac.signal.aborted) setShopLivePrev(previous)
        } else if (!ac.signal.aborted) {
          setShopLivePrev(null)
        }
      } catch (error) {
        if (error.name === 'AbortError') return
        if (!ac.signal.aborted) {
          setShopLive(null)
          setShopLivePrev(null)
        }
      }
    })()
    return () => ac.abort()
  }, [filterStart, filterEnd, prevRange])
  const prevFiltered = useMemo(() => {
    if (!prevRange) return []
    const prevSlices = attributed.filter((slice) => {
      const date = sliceDate(slice)
      if (date < prevRange.start || date > prevRange.end) return false
      if (filterHost && slice.hostName !== filterHost) return false
      if (filterAccount && slice.accountKey !== filterAccount) return false
      if (filterShift && slice.shiftKey !== filterShift) return false
      if (filterSession) {
        const selected = parseSessionKey(filterSession)
        if (!selected || slice.hostName !== selected.hostName) return false
        if (selected.accountKey && slice.accountKey !== selected.accountKey) return false
        if (selected.shiftKey && slice.shiftKey !== selected.shiftKey) return false
      }
      return true
    })
    return groupAttributedSessions(prevSlices, { perDay: true })
  }, [attributed, prevRange, filterHost, filterAccount, filterShift, filterSession])
  const hostSummary = useMemo(() => summarizeHosts(filteredSlices), [filteredSlices])
  const hostOptions = useMemo(() => {
    const names = new Set(periodSlices.map((slice) => slice.hostName).filter(Boolean))
    if (filterHost) names.add(filterHost)
    const known = allRosterHosts()
    return known.filter((host) => names.has(host))
      .concat([...names].filter((host) => !known.includes(host)).sort((a, b) => a.localeCompare(b, 'id')))
  }, [periodSlices, filterHost])
  const totalGmv = sum(filteredSlices, 'gmv')
  const live24 = useMemo(() => {
    const keys = new Set()
    for (const slice of filteredSlices) {
      const row = slice.row || {}
      if (Number(row.durasi_jam) >= 20 || /24 Jam/.test(shiftOf(row))) keys.add(slice.sessionKey)
    }
    return keys.size
  }, [filteredSlices])
  return (
    <div className="ds-page">
      <LiveNav />
      {liveNow.length > 0 && (
        <Link href="/livestream/tiktok-shop/live" style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 12,
          textDecoration: 'none',
          background: 'var(--status-danger-bg)',
          border: '1px solid var(--status-negative)',
          borderRadius: 12,
          padding: '10px 14px',
          marginBottom: 16,
          color: 'var(--status-negative)',
          fontSize: 13,
          fontWeight: 600,
        }}>
          <span>{liveNow.length} live sedang berjalan · buka preview realtime</span>
          <span>→</span>
        </Link>
      )}
      {syncMsg && (
        <p className={`filter-toolbar-alert ${syncMsg.startsWith('ok:') ? 'is-ok' : 'is-error'}`}>
          {syncMsg.replace(/^(ok|error):/, '')}
        </p>
      )}

      <FilterToolbar stacked>
        <FilterToolbarRow>
          <div className="filter-toolbar-zone">
            <FilterInlineField id="tts-date-start" label="Dari">
              <input id="tts-date-start" type="date" value={filterStart} onChange={(e) => setCustomStart(e.target.value)} aria-label="Tanggal mulai" />
            </FilterInlineField>
            <span className="filter-date-dash" aria-hidden="true">—</span>
            <FilterInlineField id="tts-date-end" label="Sampai">
              <input id="tts-date-end" type="date" value={filterEnd} onChange={(e) => setCustomEnd(e.target.value)} aria-label="Tanggal akhir" />
            </FilterInlineField>
            <FilterSegGroup id="tts-live-period" label="Periode live">
              {PERIODS.map((item) => (
                <FilterPill
                  key={item.id}
                  active={period === item.id}
                  onClick={() => applyPeriod(item.id)}
                >
                  {item.label}
                </FilterPill>
              ))}
            </FilterSegGroup>
            <span className="filter-toolbar-meta">
              {filterSession ? '1 sesi dipilih' : `${hostSummary.length} host · ${sessionRows.length} sesi`}
            </span>
          </div>
          <div className="filter-toolbar-actions">
            <ExportButtons
              filename="tiktok-shop-livestream"
              sheets={[
                {
                  name: 'Ringkasan',
                  columns: SUMMARY_COLUMNS,
                  rows: (() => {
                    const curr = computeLiveMetrics(sessionRows)
                    const prev = computeLiveMetrics(prevFiltered)
                    return [
                      summaryRow('GMV', curr.gmv, prev.gmv, growthPct(curr.gmv, prev.gmv)),
                      summaryRow('CTR %', curr.ctr, prev.ctr, growthPct(curr.ctr, prev.ctr)),
                      summaryRow('ERR TikTok %', curr.err, prev.err, growthPct(curr.err, prev.err)),
                      summaryRow('Views', curr.views, prev.views, growthPct(curr.views, prev.views)),
                      summaryRow('GPM', curr.gpm, prev.gpm, growthPct(curr.gpm, prev.gpm)),
                      summaryRow('CVR %', curr.cvr, prev.cvr, growthPct(curr.cvr, prev.cvr)),
                      summaryRow('Jumlah pesanan', curr.pesanan, prev.pesanan, growthPct(curr.pesanan, prev.pesanan)),
                      summaryRow('Jumlah sesi', curr.sesi, prev.sesi, growthPct(curr.sesi, prev.sesi)),
                      summaryRow('Durasi jam', curr.durasi, prev.durasi, growthPct(curr.durasi, prev.durasi)),
                      summaryRow('AOV', curr.aov, prev.aov, growthPct(curr.aov, prev.aov)),
                    ]
                  })(),
                },
                {
                  name: 'Harian',
                  columns: LIVE_DAILY_COLUMNS,
                  rows: liveDailyRows(sessionRows),
                },
                {
                  name: 'Sesi',
                  columns: [
                    { label: 'Tanggal', key: 'tanggal' },
                    { label: 'Host', key: 'hostLabel' },
                    { label: 'Akun', key: 'accountLabel' },
                    { label: 'Shift', key: 'shiftLabel' },
                    { label: 'Judul', value: titleOf },
                    { label: 'Durasi (Jam)', key: 'durasi_jam' },
                    { label: 'GMV', key: 'gmv' },
                    { label: 'GMV/Jam', value: (row) => Number(row.durasi_jam) > 0 ? Number(row.gmv) / Number(row.durasi_jam) : 0 },
                    { label: 'Pesanan', key: 'pesanan' },
                    { label: 'Penonton', key: 'penonton' },
                    { label: 'Total penonton', key: 'total_penonton' },
                    { label: 'Klik produk', key: 'klik_produk_tiktok' },
                    { label: 'CTR', key: 'ctr_tiktok' },
                    { label: 'ERR', key: 'err_tiktok' },
                    { label: 'GPM', key: 'gpm_tayangan' },
                  ],
                  rows: sessionRows,
                },
                {
                  name: 'Host',
                  columns: [
                    { label: 'Host', key: 'hostName' },
                    { label: 'Akun', key: 'accountLabel' },
                    { label: 'Shift', key: 'shiftLabel' },
                    { label: 'Sesi', key: 'sessions' },
                    { label: 'Durasi jam', key: 'hours' },
                    { label: 'Omzet', key: 'gmv' },
                    { label: 'Porsi %', value: (row) => totalGmv ? Number(((Number(row.gmv) / totalGmv) * 100).toFixed(2)) : 0 },
                    { label: 'Pesanan', key: 'pesanan' },
                    { label: 'Penonton', key: 'penonton' },
                  ],
                  rows: hostSummary,
                },
              ]}
            />
          </div>
        </FilterToolbarRow>
        <FilterToolbarRow>
          <div className="filter-toolbar-zone">
            <FilterInlineField id="tts-filter-host" label="Host">
              <select id="tts-filter-host" value={filterHost} onChange={(e) => { setFilterHost(e.target.value); setFilterSession('') }}>
                <option value="">Semua host</option>
                {hostOptions.map((host) => <option key={host} value={host}>{host}</option>)}
              </select>
            </FilterInlineField>
            <FilterInlineField id="tts-filter-account" label="Akun">
              <select id="tts-filter-account" value={filterAccount} onChange={(e) => { setFilterAccount(e.target.value); setFilterSession('') }}>
                <option value="">Semua akun</option>
                {TIKTOK_SHOP_ACCOUNTS.map((account) => <option key={account.key} value={account.key}>{account.label}</option>)}
              </select>
            </FilterInlineField>
            <FilterInlineField id="tts-filter-shift" label="Shift">
              <select id="tts-filter-shift" value={filterShift} onChange={(e) => { setFilterShift(e.target.value); setFilterSession('') }}>
                <option value="">Semua shift</option>
                {TIKTOK_SHOP_SHIFT_OPTIONS.map((shift) => <option key={shift} value={shift}>{shift}</option>)}
              </select>
            </FilterInlineField>
            <FilterInlineField id="tts-filter-sesi" label="Sesi">
              <select
                id="tts-filter-sesi"
                value={filterSession}
                onChange={(e) => setFilterSession(e.target.value)}
              >
                <option value="">Semua sesi</option>
                {sessionOptions.map(([key, slice]) => (
                  <option key={key} value={key}>{sessionOptionLabel(slice)}</option>
                ))}
              </select>
            </FilterInlineField>
          </div>
          <div className="filter-toolbar-actions">
            <button
              type="button"
              className="filter-toolbar-ghost"
              onClick={() => {
                const snap = { filterHost, filterAccount, filterShift, filterSession, filterStart, filterEnd, period }
                setFilterHost('')
                setFilterAccount('')
                setFilterShift('')
                setFilterSession('')
                applyPeriod('month')
                pushUndo({
                  label: 'Filter direset',
                  restore: () => {
                    setFilterHost(snap.filterHost)
                    setFilterAccount(snap.filterAccount)
                    setFilterShift(snap.filterShift)
                    setFilterSession(snap.filterSession)
                    setPeriod(snap.period)
                    setFilterStart(snap.filterStart)
                    setFilterEnd(snap.filterEnd)
                  },
                })
              }}
            >
              Reset
            </button>
          </div>
        </FilterToolbarRow>
      </FilterToolbar>

      <DataReveal
        loading={loading || minutesLoading}
        skeleton={<LoadingState label={minutesLoading ? 'Menghitung omzet per menit dari Seller Center...' : 'Memuat data...'} />}
      >
        <>
          <LiveMetricsPanel
            rows={sessionRows}
            prevRows={prevFiltered}
            platform={PLATFORM}
            official={shopWide ? shopLive : null}
            officialPrev={shopWide ? shopLivePrev : null}
            days={rangeDayCount(filterStart, filterEnd)}
            windows={shopWide ? null : sessionWindows}
          />
          {live24 > 0 && (
            <p style={{ margin: '-8px 0 16px', fontSize: 12, color: ui.muted }}>
              {fmt(live24)} sesi 24 jam dalam filter ini
            </p>
          )}

          <div style={{ ...ui.card, padding: 20, marginBottom: 20 }}>
            <p style={{ margin: '0 0 4px', fontWeight: 600, fontSize: 14 }}>Performa per host</p>
            <p style={{ margin: '0 0 16px', fontSize: 12, color: ui.muted }}>
              {filterSession
                ? sessionOptionLabel(selectedSession || {})
                : `${filterHost || 'Semua host'} · ${filterAccount || 'Semua akun'} · ${filterShift || 'Semua shift'}`}
              {' · '}{filterStart} s/d {filterEnd}
            </p>
            {hostSummary.length === 0 ? (
              <p style={{ color: ui.muted, fontSize: 13 }}>Tidak ada omzet untuk filter ini.</p>
            ) : (
              <div className="table-scroll">
                <table className="data-table">
                  <thead>
                    <tr>
                      {['Host', 'Akun', 'Shift', 'Sesi', 'Durasi', 'Omzet', 'Porsi', 'Pesanan', 'Penonton'].map((head) => (
                        <th key={head} style={{
                          textAlign: ['Host', 'Akun', 'Shift'].includes(head) ? 'left' : 'right',
                          padding: '10px 12px',
                          color: ui.ink,
                          fontWeight: 500,
                          fontSize: 12,
                          borderBottom: `1px solid ${ui.line}`,
                          whiteSpace: 'nowrap',
                        }}>{head}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {hostSummary.map((row) => (
                      <tr key={`${row.hostName}|${row.accountKey}|${row.shiftKey}`} onClick={() => { setFilterHost(filterHost === row.hostName ? '' : row.hostName); setFilterSession('') }} style={{
                        borderBottom: `1px solid ${ui.line}`,
                        background: filterHost === row.hostName ? 'var(--bg-active)' : 'transparent',
                        cursor: 'pointer',
                      }}>
                        <td style={{ padding: '10px 12px', fontWeight: 500 }}>{row.hostName}</td>
                        <td style={{ padding: '10px 12px' }}>{row.accountLabel}</td>
                        <td style={{ padding: '10px 12px', fontSize: 12, color: ui.muted }}>{row.shiftLabel}</td>
                        <td style={{ padding: '10px 12px', textAlign: 'right' }}>{fmt(row.sessions)}</td>
                        <td style={{ padding: '10px 12px', textAlign: 'right' }}>{Number(row.hours || 0).toFixed(1)}</td>
                        <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 500 }}>{fmtRp(Math.round(row.gmv))}</td>
                        <td style={{ padding: '10px 12px', textAlign: 'right' }}>{fmtPct(totalGmv ? (row.gmv / totalGmv) * 100 : 0)}</td>
                        <td style={{ padding: '10px 12px', textAlign: 'right' }}>{fmt(row.pesanan)}</td>
                        <td style={{ padding: '10px 12px', textAlign: 'right' }}>{fmt(row.penonton)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div style={{ ...ui.card, padding: 20 }}>
            <p style={{ margin: '0 0 4px', fontWeight: 600, fontSize: 14 }}>Daftar sesi</p>
            <p style={{ margin: '0 0 16px', fontSize: 12, color: ui.muted }}>
              Klik baris untuk kunci performa host di jam sesi itu.
            </p>
            {sessionRows.length === 0 ? (
              <p style={{ color: ui.muted, fontSize: 13 }}>Belum ada data live untuk filter ini.</p>
            ) : (
              <div className="table-scroll">
                <table className="data-table">
                  <thead>
                    <tr>
                      {['Tanggal', 'Host', 'Akun', 'Shift', 'Judul', 'Durasi', 'Omzet', 'Pesanan', 'Penonton'].map((head) => (
                        <th key={head} style={{
                          textAlign: ['Tanggal', 'Host', 'Akun', 'Shift', 'Judul'].includes(head) ? 'left' : 'right',
                          padding: '10px 12px',
                          color: ui.ink,
                          fontWeight: 500,
                          fontSize: 12,
                          borderBottom: `1px solid ${ui.line}`,
                          whiteSpace: 'nowrap',
                        }}>{head}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {pagedSessions.map((row) => (
                      <tr
                        key={`${row.id || row.bukti_screenshot}|${row.tanggal}|${row.shiftLabel}|${row.hostLabel}`}
                        onClick={() => setFilterSession(filterSession === row.sessionKey ? '' : (row.sessionKey || ''))}
                        style={{
                          borderBottom: `1px solid ${ui.line}`,
                          background: filterSession && row.sessionKey === filterSession
                            ? 'var(--bg-active)'
                            : rowIsLive(row, liveNow) ? 'var(--status-danger-bg)' : 'transparent',
                          cursor: row.sessionKey ? 'pointer' : 'default',
                        }}
                      >
                        <td style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}>{row.tanggal}</td>
                        <td style={{ padding: '10px 12px', fontWeight: 500 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            {row.hostLabel || row.nama_host}
                            {rowIsLive(row, liveNow) && (
                              <span style={{
                                fontSize: 11,
                                fontWeight: 600,
                                color: '#FFFFFF',
                                background: 'var(--status-negative)',
                                borderRadius: 8,
                                padding: '1px 6px',
                              }}>Live</span>
                            )}
                          </div>
                        </td>
                        <td style={{ padding: '10px 12px' }}>{row.accountLabel || accountOf(row)}</td>
                        <td style={{ padding: '10px 12px', fontSize: 12 }}>{row.shiftLabel || shiftOf(row)}</td>
                        <td style={{ padding: '10px 12px', maxWidth: 240 }}>{titleOf(row) || '—'}</td>
                        <td style={{ padding: '10px 12px', textAlign: 'right' }}>{Number(row.durasi_jam || 0).toFixed(2)}</td>
                        <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 500 }}>{fmtRp(Math.round(row.gmv))}</td>
                        <td style={{ padding: '10px 12px', textAlign: 'right' }}>{fmt(row.pesanan)}</td>
                        <td style={{ padding: '10px 12px', textAlign: 'right' }}>{fmt(row.penonton)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {sessionPageCount > 1 && (
              <div style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 12,
                flexWrap: 'wrap',
                marginTop: 14,
                paddingTop: 12,
                borderTop: '1px solid var(--border-subtle)',
              }}>
                <p style={{ margin: 0, fontSize: 12, color: ui.muted }}>
                  {((sessionPageSafe - 1) * SESSION_PAGE_SIZE) + 1}
                  –
                  {Math.min(sessionPageSafe * SESSION_PAGE_SIZE, sessionRows.length)}
                  {' '}dari {sessionRows.length} sesi
                </p>
                <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={() => setSessionPage(Math.max(1, sessionPageSafe - 1))}
                    disabled={sessionPageSafe === 1}
                    style={{
                      padding: '6px 12px',
                      borderRadius: 8,
                      fontSize: 12,
                      border: '1px solid var(--border-default)',
                      background: sessionPageSafe === 1 ? 'var(--bg-elevated)' : 'var(--bg-surface)',
                      color: 'var(--accent-primary)',
                      cursor: sessionPageSafe === 1 ? 'default' : 'pointer',
                    }}
                  >
                    ← Prev
                  </button>
                  {sessionPageButtons.map((page, index) => (
                    page === '...' ? (
                      <span key={`gap-${index}`} style={{ fontSize: 12, color: 'var(--accent-primary)', padding: '0 4px' }}>...</span>
                    ) : (
                      <button
                        key={page}
                        type="button"
                        onClick={() => setSessionPage(page)}
                        style={{
                          padding: '6px 10px',
                          borderRadius: 8,
                          fontSize: 12,
                          minWidth: 32,
                          border: '1px solid',
                          borderColor: sessionPageSafe === page ? 'var(--accent-primary)' : 'var(--border-default)',
                          background: sessionPageSafe === page ? 'var(--accent-primary)' : 'var(--bg-surface)',
                          color: sessionPageSafe === page ? 'var(--primary-foreground)' : 'var(--accent-primary)',
                          fontWeight: sessionPageSafe === page ? 600 : 400,
                          cursor: 'pointer',
                        }}
                      >
                        {page}
                      </button>
                    )
                  ))}
                  <button
                    type="button"
                    onClick={() => setSessionPage(Math.min(sessionPageCount, sessionPageSafe + 1))}
                    disabled={sessionPageSafe === sessionPageCount}
                    style={{
                      padding: '6px 12px',
                      borderRadius: 8,
                      fontSize: 12,
                      border: '1px solid var(--border-default)',
                      background: sessionPageSafe === sessionPageCount ? 'var(--bg-elevated)' : 'var(--bg-surface)',
                      color: 'var(--accent-primary)',
                      cursor: sessionPageSafe === sessionPageCount ? 'default' : 'pointer',
                    }}
                  >
                    Next →
                  </button>
                </div>
              </div>
            )}
          </div>
        </>
      </DataReveal>
    </div>
  )
}
