'use client'
import { Fragment, useEffect, useMemo, useState } from 'react'
import dynamic from 'next/dynamic'
import { ChartSkeleton } from '../../../components/dashboard/chart-card'
import TiktokNav from '../TiktokNav'
import {
  CollabFilter,
  CreatorPager,
  DateRangeBar,
  fmt,
  fmtCompactRp,
  fmtFollowers,
  fmtPct,
  fmtRp,
  formatDateRangeId,
  pageShellStyle,
  useAffiliateDates,
} from './TiktokAffiliateUi'
import ExportButtons, { SUMMARY_COLUMNS, summaryRow } from '../../../components/ExportButtons'
import AmsAiPanel from '../AmsAiPanel'
import { reportAnalysisFormat } from '../../../lib/ai/reportFormat'
import { KpiStage, rowAction } from '../../../components/ui'
import { isFullCalendarMonth, previousCalendarMonth, previousComparisonRange, rangeDayCount } from '../../../lib/marketplace/pengunjungPeriode'
import { cachedFetchJson } from '../../../lib/clientQueryCache'

const TiktokGmvPie = dynamic(
  () => import('./TiktokAffiliateCharts').then((mod) => mod.TiktokGmvPie),
  { ssr: false, loading: () => <ChartSkeleton minHeight={180} /> },
)
const TiktokGmvTrend = dynamic(
  () => import('./TiktokAffiliateCharts').then((mod) => mod.TiktokGmvTrend),
  { ssr: false, loading: () => <ChartSkeleton minHeight={180} /> },
)

const TIKTOK_CYAN = '#25F4EE'
const TIKTOK_RED = '#FE2C55'
const TIKTOK_INK = 'var(--chart-tiktok)'

const COLLAB_COLORS = {
  open: TIKTOK_CYAN,
  target: TIKTOK_RED,
  partner: TIKTOK_INK,
}

const CONTENT_COLORS = {
  VIDEO: TIKTOK_CYAN,
  LIVE: TIKTOK_RED,
  LINKSHARE: `color-mix(in srgb, ${TIKTOK_CYAN} 45%, ${TIKTOK_INK})`,
  SHOP: TIKTOK_INK,
}

const CONTENT_LABELS = {
  VIDEO: 'Video',
  LIVE: 'LIVE',
  LINKSHARE: 'Showcase / tautan',
  SHOP: 'Kartu produk',
}

function growthPct(current, previous) {
  const prev = Number(previous)
  if (!prev) return null
  const curr = Number(current)
  if (!Number.isFinite(curr)) return null
  return ((curr - prev) / prev) * 100
}

export function TiktokAffiliatePage({ mode = 'performa' } = {}) {
  const creatorsOnly = mode === 'creators'
  const { dateStart, dateEnd, onStart: setDateStart, onEnd: setDateEnd } = useAffiliateDates()
  const [status, setStatus] = useState(null)
  const [overview, setOverview] = useState(null)
  const [loading, setLoading] = useState(true)
  const [syncMsg, setSyncMsg] = useState('')
  const [detailTab, setDetailTab] = useState('creator')
  const [catalog, setCatalog] = useState(null)
  const [catalogLoading, setCatalogLoading] = useState(false)
  const [catalogError, setCatalogError] = useState('')
  const [openCreator, setOpenCreator] = useState('')
  const [detailByName, setDetailByName] = useState({})
  const [detailLoadingName, setDetailLoadingName] = useState('')
  const [contentLoading, setContentLoading] = useState(false)
  const [creatorQuery, setCreatorQuery] = useState('')
  const [creatorPage, setCreatorPage] = useState(1)
  const [creatorPageSize, setCreatorPageSize] = useState(20)
  const [collabFilter, setCollabFilter] = useState('all')
  const [collabLoading, setCollabLoading] = useState(false)
  const [extrasLoading, setExtrasLoading] = useState(false)
  const [compassLoading, setCompassLoading] = useState(false)
  const [splitLoading, setSplitLoading] = useState(false)
  const [tableLoading, setTableLoading] = useState(true)
  const [activeSlice, setActiveSlice] = useState('')
  const [previousCards, setPreviousCards] = useState(null)

  useEffect(() => {
    fetch('/api/tiktok-shop-auth?action=status')
      .then((res) => res.json())
      .then(setStatus)
      .catch(() => setStatus({ connected: false }))
  }, [])


  function overviewUrl({ snapshot, live, refresh, collab, creators, profiles, creator, lite, compass, sync, content, counts, catalog, pageToken, rangeStart, rangeEnd } = {}) {
    const qs = new URLSearchParams({
      dateStart: rangeStart || dateStart,
      dateEnd: rangeEnd || dateEnd,
    })
    if (snapshot) qs.set('snapshot', '1')
    if (live === false) qs.set('live', '0')
    else if (live) qs.set('live', '1')
    if (refresh) qs.set('refresh', '1')
    if (collab) qs.set('collab', '1')
    if (creators) qs.set('creators', '1')
    if (profiles) qs.set('profiles', '1')
    if (creator) qs.set('creator', creator)
    if (lite) qs.set('lite', '1')
    if (compass) qs.set('compass', '1')
    if (sync) qs.set('sync', '1')
    if (content) qs.set('content', '1')
    if (counts) qs.set('counts', '1')
    if (catalog) qs.set('catalog', catalog)
    if (pageToken) qs.set('pageToken', pageToken)
    return `/api/tiktok-affiliate-overview?${qs}`
  }

  function loadJson(url) {
    return cachedFetchJson(url, { ttl: 90_000 })
  }

  async function applyCollab(extra) {
    if (extra?.error) return
    setOverview((prev) => ({
      ...prev,
      collabReady: true,
      note: { ...(prev?.note || {}), collab: extra.collab || prev?.note?.collab },
      creators: (prev?.creators || []).map((row) => ({
        ...row,
        collab: extra.byCreator?.[row.nama] || row.collab || { open: 0, target: 0, partner: 0 },
      })),
    }))
  }

  function mergeCreatorRow(row, add) {
    if (!add) return row
    const next = {
      ...row,
      nickname: add.nickname || row.nickname,
      avatar: add.avatar || row.avatar,
      followers: Number(add.followers) > Number(row.followers) ? add.followers : row.followers,
      creatorId: add.creatorId || row.creatorId,
      rating: add.rating || row.rating,
      ctor: Number(add.ctor) > 0 ? add.ctor : row.ctor,
      views: Number(add.views) > 0 ? add.views : row.views,
      collab: add.collab || row.collab,
      linked: row.nama !== 'Partner TAP',
    }
    if (row.official && !add.official) {
      if (add.postedVideos != null || add.videos != null) {
        /* keep official video count */
      }
      return next
    }
    if (add.official) {
      const pesanan = Number(add.orders || add.pesanan) || 0
      const gmv = Number(add.gmv) || 0
      return {
        ...next,
        official: true,
        gmv,
        cost: Number(add.commission || add.cost) || 0,
        pesanan,
        items: Number(add.items) || 0,
        refund: Number(add.refund) || 0,
        refundItems: Number(add.refundItems) || 0,
        videos: Number(add.videos) || 0,
        lives: Number(add.lives) || 0,
        samples: Number(add.samples) || 0,
        aov: Number(add.aov) || (pesanan > 0 ? Math.round(gmv / pesanan) : 0),
      }
    }
    if (add.pesanan != null) {
      const pesanan = Number(add.pesanan) || 0
      const gmv = Number(add.gmv) || row.gmv
      return {
        ...next,
        gmv,
        cost: Number(add.cost) || row.cost,
        pesanan,
        items: Number(add.items) || row.items,
        refund: Number(add.refund) || 0,
        refundItems: Number(add.refundItems) || 0,
        videos: Number(add.videos) || 0,
        lives: Number(add.lives) || 0,
        samples: Number(add.samples) || 0,
        aov: Number(add.aov) || (pesanan > 0 ? Math.round(gmv / pesanan) : 0),
      }
    }
    if (add.postedVideos != null || add.videos != null) {
      next.videos = Number(add.postedVideos ?? add.videos) || 0
    }
    return next
  }

  async function applyCreatorExtras(extra) {
    if (extra?.error || !extra?.byCreator) return
    setOverview((prev) => ({
      ...prev,
      creatorsReady: extra.creatorsReady || prev?.creatorsReady,
      profilesReady: extra.profilesReady || prev?.profilesReady,
      creators: (prev?.creators || []).map((row) => mergeCreatorRow(
        row,
        extra.byCreator[row.nama] || extra.byCreator[String(row.nama || '').toLowerCase()],
      )),
    }))
  }

  async function applyCompass(extra) {
    if (extra?.error) return
    const metrics = extra.metrics || {}
    const hasCreators = extra?.byCreator && Object.keys(extra.byCreator).length > 0
    if (!hasCreators) {
      if (!Object.keys(metrics).length) return
      setOverview((prev) => ({
        ...prev,
        cards: {
          ...(prev?.cards || {}),
          refund: Number(metrics.refund_gmv) > 0 ? Number(metrics.refund_gmv) : prev?.cards?.refund,
          commission: Number(metrics.commission) > 0 ? Number(metrics.commission) : prev?.cards?.commission,
          videos: Number(metrics.videos) > 0 ? Number(metrics.videos) : prev?.cards?.videos,
          lives: Number(metrics.lives) > 0 ? Number(metrics.lives) : prev?.cards?.lives,
          samples: Number(metrics.samples) > 0 ? Number(metrics.samples) : prev?.cards?.samples,
          postingCreators: Number(metrics.posting_creators) > 0 ? Number(metrics.posting_creators) : prev?.cards?.postingCreators,
          sellingCreators: Number(metrics.selling_creators) > 0 ? Number(metrics.selling_creators) : prev?.cards?.sellingCreators,
        },
      }))
      return
    }
    setOverview((prev) => {
      const by = extra.byCreator
      const existing = new Map((prev?.creators || []).map((row) => [row.nama, row]))
      const replace = extra.compassReady || extra.syncReady || extra.source === 'compass'
      const names = replace ? new Set(Object.keys(by)) : new Set([...Object.keys(by), ...existing.keys()])
      const creators = [...names].map((nama) => {
        const row = existing.get(nama) || {
          nama,
          gmv: 0,
          cost: 0,
          pesanan: 0,
          items: 0,
          refund: 0,
          refundItems: 0,
          videos: 0,
          lives: 0,
          samples: 0,
          ctor: null,
          views: null,
          nickname: '',
          avatar: '',
          followers: 0,
          collab: { open: 0, target: 0, partner: 0 },
          linked: nama !== 'Partner TAP',
        }
        return mergeCreatorRow(row, by[nama])
      }).filter((row) => (
        Number(row.gmv) > 0 || Number(row.refund) > 0 || Number(row.videos) > 0 || Number(row.lives) > 0 || Number(row.samples) > 0
      )).sort((a, b) => b.gmv - a.gmv)
      const metrics = extra.metrics || {}
      return {
        ...prev,
        compassReady: extra.compassReady || prev?.compassReady,
        syncReady: extra.syncReady || prev?.syncReady,
        creators,
        creatorCount: creators.length,
        cards: {
          ...(prev?.cards || {}),
          refund: Number(metrics.refund_gmv) > 0 ? Number(metrics.refund_gmv) : prev?.cards?.refund,
          commission: Number(metrics.commission) > 0 ? Number(metrics.commission) : prev?.cards?.commission,
          videos: Number(metrics.videos) > 0 ? Number(metrics.videos) : prev?.cards?.videos,
          lives: Number(metrics.lives) > 0 ? Number(metrics.lives) : prev?.cards?.lives,
          samples: Number(metrics.samples) > 0 ? Number(metrics.samples) : prev?.cards?.samples,
          postingCreators: Number(metrics.posting_creators) > 0 ? Number(metrics.posting_creators) : prev?.cards?.postingCreators,
          sellingCreators: Number(metrics.selling_creators) > 0 ? Number(metrics.selling_creators) : prev?.cards?.sellingCreators,
        },
      }
    })
  }

  function noteHasGmvSplit(note) {
    const content = note?.content || {}
    const collab = note?.collab || {}
    return ['VIDEO', 'LIVE', 'SHOP', 'LINKSHARE'].some((key) => Number(content[key]) > 0)
      || Number(collab.open) > 0
      || Number(collab.target) > 0
      || Number(collab.partner) > 0
  }

  function applyGmvSplit(extra) {
    if (extra?.error) return
    const content = extra?.note?.content
    const collab = extra?.note?.collab
    const contentSum = Object.values(content || {}).reduce((sum, value) => sum + (Number(value) || 0), 0)
    const collabSum = (Number(collab?.open) || 0) + (Number(collab?.target) || 0) + (Number(collab?.partner) || 0)
    if (!(contentSum > 0 || collabSum > 0)) return
    setOverview((prev) => {
      if (!prev) return prev
      return {
        ...prev,
        collabReady: collabSum > 0 || prev.collabReady,
        note: {
          ...(prev.note || {}),
          ...(contentSum > 0 ? { content } : {}),
          ...(collabSum > 0 ? { collab } : {}),
        },
      }
    })
  }

  async function fillBackground(json, cancelled = () => false) {
    const tasks = []
    setCollabLoading(false)
    const needsCompass = !(
      Number(json.cards?.refund) > 0
      && Number(json.cards?.commission) > 0
      && Number(json.cards?.postingCreators) > 0
      && Number(json.cards?.sellingCreators) > 0
      && json.compassReady
    )
    if (!json.creatorsReady && !needsCompass) {
      setExtrasLoading(true)
      tasks.push(
        loadJson(overviewUrl({ creators: true, lite: true }))
          .then((extra) => { if (!cancelled()) return applyCreatorExtras(extra) })
          .finally(() => { if (!cancelled()) setExtrasLoading(false) }),
      )
    } else {
      setExtrasLoading(false)
    }
    setContentLoading(false)
    if (needsCompass) {
      setCompassLoading(true)
      tasks.push(
        loadJson(overviewUrl({ compass: true }))
          .then((compass) => {
            if (!cancelled() && compass && !compass.error) applyCompass(compass)
          })
          .finally(() => { if (!cancelled()) setCompassLoading(false) }),
      )
    } else {
      setCompassLoading(false)
    }
    await Promise.all(tasks)
  }

  function toggleCreator(name) {
    if (openCreator === name) {
      setOpenCreator('')
      return
    }
    setOpenCreator(name)
    if (name === 'Partner TAP' || detailByName[name] || detailLoadingName === name) return
    const known = (overview?.creators || []).find((row) => row.nama === name)
    if (known?.official) {
      setDetailByName((prev) => ({ ...prev, [name]: known }))
      return
    }
    setDetailLoadingName(name)
    loadJson(overviewUrl({ creator: name }))
      .then((extra) => {
        if (extra?.creator) {
          setDetailByName((prev) => ({ ...prev, [name]: extra.creator }))
          applyCreatorExtras(extra)
        }
      })
      .finally(() => setDetailLoadingName(''))
  }

  useEffect(() => {
    setCreatorPage(1)
    setOpenCreator('')
    setDetailByName({})
    setCollabFilter('all')
    setActiveSlice('')
    setOverview(null)
    setPreviousCards(null)
    setCatalog(null)
    setCatalogError('')
  }, [dateStart, dateEnd])

  useEffect(() => {
    if (detailTab === 'creator' || detailTab === 'collab' || detailTab === 'content' || detailTab === 'category') return
    let cancelled = false
    setCatalogLoading(true)
    setCatalogError('')
    loadJson(overviewUrl({ catalog: detailTab }))
      .then((json) => {
        if (cancelled) return
        if (json.error) throw new Error(json.error)
        setCatalog(json)
      })
      .catch((err) => {
        if (!cancelled) setCatalogError(err.message)
      })
      .finally(() => {
        if (!cancelled) setCatalogLoading(false)
      })
    return () => { cancelled = true }
  }, [detailTab, dateStart, dateEnd])

  useEffect(() => {
    setCreatorPage(1)
  }, [creatorQuery, creatorPageSize, collabFilter])

  useEffect(() => {
    if (!status?.connected) return undefined
    const samePrev = previousComparisonRange(dateStart, dateEnd)
    const monthPrev = isFullCalendarMonth(dateStart, dateEnd) ? previousCalendarMonth(dateStart) : null
    if (!samePrev && !monthPrev) return undefined
    let cancelled = false
    const officialMonth = (json, range) => Boolean(
      json?.cards
      && json?.note?.core_metrics_exact === `${range.start}|${range.end}`
    )
    const applyCards = async (json, range) => {
      if (cancelled || json?.error || !json?.cards) return false
      const cards = {
        ...json.cards,
        compareStart: range.start,
        compareEnd: range.end,
        monthCompare: range === monthPrev,
        sellerCenterDaily: Boolean(json.sellerCenterDaily),
        postingComparable: Boolean(json.postingComparable),
        sellingComparable: Boolean(json.sellingComparable),
        videos: json.videoCountExact ? json.cards.videos : 0,
        lives: json.liveCountExact ? json.cards.lives : 0,
      }
      setPreviousCards(cards)
      const needVideos = !json.videoCountExact
      const needLives = !json.liveCountExact
      if (!needVideos && !needLives) return true
      const extra = await loadJson(overviewUrl({ counts: true, rangeStart: range.start, rangeEnd: range.end }))
      if (cancelled || extra?.error) return true
      setPreviousCards((current) => {
        if (!current || current.compareStart !== range.start || current.compareEnd !== range.end) return current
        return {
          ...current,
          videos: needVideos && Number(extra.videos) > 0 ? Number(extra.videos) : current.videos,
          lives: needLives && Number(extra.lives) > 0 ? Number(extra.lives) : current.lives,
        }
      })
      return true
    }
    ;(async () => {
      if (monthPrev) {
        const monthJson = await loadJson(overviewUrl({ snapshot: true, rangeStart: monthPrev.start, rangeEnd: monthPrev.end }))
        if (cancelled) return
        if (officialMonth(monthJson, monthPrev)) {
          await applyCards(monthJson, monthPrev)
          return
        }
      }
      if (!samePrev) return
      const json = await loadJson(overviewUrl({ snapshot: true, rangeStart: samePrev.start, rangeEnd: samePrev.end }))
      await applyCards(json, samePrev)
    })().catch(() => {})
    return () => { cancelled = true }
  }, [status?.connected, dateStart, dateEnd])

  useEffect(() => {
    let cancelled = false
    async function run() {
      setLoading(true)
      setTableLoading(true)
      setContentLoading(false)
      try {
        const snap = await loadJson(overviewUrl({ snapshot: true }))
        if (cancelled) return
        const snapReady = !snap.error
          && Number(snap.cards?.gmv) > 0
          && (snap.creators || []).length > 0
          && Number(snap.cards?.refund) > 0
          && Number(snap.cards?.commission) > 0
          && Number(snap.cards?.postingCreators) > 0
          && Number(snap.cards?.sellingCreators) > 0
        if (snap.error) throw new Error(snap.error)
        setOverview(snap)
        setSyncMsg('')
        setLoading(false)
        setTableLoading(false)
        const hasSnap = Number(snap.cards?.gmv) > 0
          || (snap.creators || []).length > 0
          || snap.matchedSnapshot
        if (!noteHasGmvSplit(snap.note)) {
          setSplitLoading(true)
          loadJson(overviewUrl({ live: false }))
            .then((extra) => { if (!cancelled) applyGmvSplit(extra) })
            .finally(() => { if (!cancelled) setSplitLoading(false) })
        } else {
          setSplitLoading(false)
        }
        if (snapReady || hasSnap) {
          setCollabLoading(false)
          setExtrasLoading(false)
          setContentLoading(false)
          setCompassLoading(false)
          return
        }
        setCollabLoading(!snap.collabReady)
        setExtrasLoading(!snap.creatorsReady)
        setCompassLoading(!(
          Number(snap.cards?.refund) > 0
          && Number(snap.cards?.commission) > 0
          && Number(snap.cards?.postingCreators) > 0
          && Number(snap.cards?.sellingCreators) > 0
        ))
        await fillBackground(snap, () => cancelled)
      } catch (err) {
        if (cancelled) return
        setSyncMsg(err.message)
        setLoading(false)
        setTableLoading(false)
        setContentLoading(false)
        setCompassLoading(false)
      }
    }
    run()
    return () => { cancelled = true }
  }, [dateStart, dateEnd])

  const note = overview?.note || {}
  const creators = overview?.creators || []
  const filteredCreators = useMemo(() => {
    const q = creatorQuery.trim().toLowerCase()
    const hasCollab = creators.some((row) => (
      Number(row.collab?.open) > 0 || Number(row.collab?.target) > 0 || Number(row.collab?.partner) > 0
    ))
    return creators.filter((row) => {
      if (hasCollab && collabFilter !== 'all' && !(Number(row.collab?.[collabFilter]) > 0)) return false
      if (!q) return true
      const nama = String(row.nama || '').toLowerCase()
      const nickname = String(row.nickname || '').toLowerCase()
      return nama.includes(q) || nickname.includes(q)
    })
  }, [creators, creatorQuery, collabFilter])
  const coverageNote = useMemo(() => {
    if (!overview || !creators.length) return null
    if (!creators.some((row) => row.official)) {
      return {
        warn: true,
        text: 'Angka di tabel ini perkiraan dari pesanan afiliasi, karena ekspor resmi Affiliate Center untuk rentang ini belum ada. Hasilnya bisa berbeda dari dashboard TikTok Shop.',
      }
    }
    const coverage = overview.creatorCoverage
    if (!coverage?.planned) return null
    if (coverage.missing?.length) {
      const days = coverage.missing.map((seg) => formatDateRangeId(seg.dateStart, seg.dateEnd)).join(', ')
      return {
        warn: true,
        text: `Data resmi Affiliate Center belum mencakup ${days}, jadi tabel ini belum sama dengan dashboard TikTok Shop untuk rentang penuh. Tanggal itu terisi otomatis begitu ekspor kreatornya tersedia dari TikTok.`,
      }
    }
    return {
      warn: false,
      text: `Data resmi Affiliate Center, lengkap untuk ${formatDateRangeId(overview.dateStart, overview.dateEnd)}.`,
    }
  }, [overview, creators])
  const creatorPages = Math.max(1, Math.ceil(filteredCreators.length / creatorPageSize))
  const safeCreatorPage = Math.min(creatorPage, creatorPages)
  const pagedCreators = filteredCreators.slice(
    (safeCreatorPage - 1) * creatorPageSize,
    safeCreatorPage * creatorPageSize,
  )
  const daily = overview?.daily || []
  const cards = overview?.cards || {}
  const gmv = Number(cards.gmv) || 0
  const items = Number(cards.items) || 0
  const commission = Number(cards.commission) || 0
  const videos = Number(cards.videos) || 0
  const lives = Number(cards.lives) || 0
  const refundGmv = Number(cards.refund) || 0
  const postingCreators = Number(cards.postingCreators) || 0
  const sellingCreators = Number(cards.sellingCreators) || 0
  const sameRange = previousComparisonRange(dateStart, dateEnd)
  const monthRange = isFullCalendarMonth(dateStart, dateEnd) ? previousCalendarMonth(dateStart) : null
  const previousReady = Boolean(
    overview
    && overview.dateStart === dateStart
    && overview.dateEnd === dateEnd
    && previousCards
    && (
      (previousCards.monthCompare && monthRange
        && previousCards.compareStart === monthRange.start
        && previousCards.compareEnd === monthRange.end)
      || (!previousCards.monthCompare && sameRange
        && previousCards.compareStart === sameRange.start
        && previousCards.compareEnd === sameRange.end)
    )
  )
  const compareDays = previousReady
    ? rangeDayCount(previousCards.compareStart, previousCards.compareEnd)
    : rangeDayCount(dateStart, dateEnd)
  const sameCardBasis = Boolean(overview?.sellerCenterDaily) === Boolean(previousCards?.sellerCenterDaily)
  const growthOf = (current, previous) => (
    previousReady && sameCardBasis ? growthPct(current, previous) : null
  )
  const growthOfAverage = (current, previous, comparable) => {
    if (!previousReady) return null
    if (overview?.sellerCenterDaily || previousCards?.sellerCenterDaily) {
      return overview?.[comparable] && previousCards?.[comparable]
        ? growthPct(current, previous)
        : null
    }
    return growthPct(current, previous)
  }
  const postingLabel = overview?.postingComparable
    ? 'Rata-rata kreator yang memosting konten harian'
    : 'Kreator yang memosting konten'
  const sellingLabel = overview?.sellingComparable
    ? 'Rata-rata kreator dengan penjualan harian'
    : 'Kreator dengan penjualan'
  const metricText = (n, asRp, pending = false) => {
    if (pending && !(Number(n) > 0)) return 'Memuat'
    return asRp ? fmtRp(n || 0) : fmt(n || 0)
  }
  const collab = note.collab || { open: 0, target: 0, partner: 0 }
  const collabRows = [
    { key: 'open', name: 'Kolaborasi terbuka', value: Number(collab.open) || 0 },
    { key: 'target', name: 'Kolaborasi bertarget', value: Number(collab.target) || 0 },
    { key: 'partner', name: 'Mitra', value: Number(collab.partner) || 0 },
  ].filter((row) => row.value > 0)
  const contentRows = Object.entries(note.content || {})
    .map(([key, value]) => ({
      key,
      name: CONTENT_LABELS[key] || key,
      value: Number(value) || 0,
    }))
    .filter((row) => row.value > 0)
  const useContentPie = detailTab === 'content' || collabRows.length === 0
  const pieRows = useContentPie ? contentRows : collabRows
  const pieColors = useContentPie ? CONTENT_COLORS : COLLAB_COLORS
  const pieTotal = pieRows.reduce((sum, row) => sum + row.value, 0)
  const pieLoading = pieRows.length === 0 && (
    splitLoading || (detailTab === 'collab' && collabLoading)
  )
  const chartDaily = (note.trend?.length ? note.trend : daily).map((row) => ({
    label: String(row.tanggal || '').slice(5),
    gmv: Number(row.gmv ?? row.omzet_affiliate) || 0,
    open: Number(row.open) || 0,
    target: Number(row.target) || 0,
    partner: Number(row.partner) || 0,
  }))

  function catalogSheet(kind, rows) {
    if (!rows?.length) return null
    const product = kind === 'product'
    return {
      name: product ? 'Produk' : kind === 'video' ? 'Video' : 'LIVE',
      columns: product
        ? [
          { label: 'Produk', value: (row) => row.title || row.id || '' },
          { label: 'GMV', value: (row) => Number(row.gmv) || 0 },
          { label: 'Terjual', value: (row) => Number(row.items) || 0 },
          { label: 'Pesanan', value: (row) => Number(row.orders) || 0 },
          { label: 'Video', value: (row) => Number(row.videos) || 0 },
          { label: 'LIVE', value: (row) => Number(row.lives) || 0 },
        ]
        : [
          { label: 'Kreator', value: (row) => row.username || '' },
          { label: 'Judul', value: (row) => row.title || row.id || '' },
          { label: 'Tanggal', value: (row) => row.postedOn || '' },
          { label: 'Tayangan', value: (row) => Number(row.views) || 0 },
          { label: 'GMV', value: (row) => Number(row.gmv) || 0 },
          { label: 'Pesanan', value: (row) => Number(row.orders) || 0 },
        ],
      rows,
    }
  }

  async function fetchCatalog(kind) {
    const rows = []
    let token = ''
    const seen = new Set()
    for (let guard = 0; guard < 40; guard += 1) {
      const json = await loadJson(overviewUrl({ catalog: kind, pageToken: token || undefined }))
      if (json?.error) throw new Error(json.error)
      rows.push(...(json.rows || []))
      const next = String(json?.nextPageToken || '')
      if (!next || seen.has(next)) break
      seen.add(next)
      token = next
    }
    return rows
  }

  async function loadCatalogSheets() {
    const kinds = ['product', 'video', 'live']
    const sheets = await Promise.all(kinds.map(async (kind) => {
      try {
        return catalogSheet(kind, await fetchCatalog(kind))
      } catch {
        return kind === detailTab ? catalogSheet(kind, catalog?.rows || []) : null
      }
    }))
    return sheets.filter(Boolean)
  }

  if (!status) {
    return <p style={{ padding: 24, color: 'var(--accent-primary)' }}>Memuat koneksi TikTok Shop...</p>
  }

  if (!status.connected) {
    return (
      <div className="affiliate-page ds-page" style={pageShellStyle()}>
        <TiktokNav />
        <div className="glass-box" style={{ padding: 20 }}>
          <p style={{ margin: '0 0 16px', fontSize: 13, color: 'var(--accent-primary)' }}>
            Hubungkan TikTok Shop untuk menarik data Affiliate Center.
          </p>
          <a href="/tiktok-shop-auth" style={{
            display: 'inline-block', padding: '10px 18px', borderRadius: 8,
            background: '#FE2C55', color: '#FFFFFF', fontWeight: 600, fontSize: 13,
            textDecoration: 'none',
          }}>
            Hubungkan TikTok Shop
          </a>
        </div>
      </div>
    )
  }

  return (
    <div className="affiliate-page ds-page" style={pageShellStyle()}>
      <TiktokNav />
      <div style={{
        display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap',
        alignItems: 'flex-end', margin: '4px 0 14px', minWidth: 0, maxWidth: '100%',
      }}>
        <div>
          <p style={{ margin: 0, fontSize: 'clamp(22px, 2vw, 28px)', fontWeight: 600, letterSpacing: '-0.02em', color: 'var(--text-primary)', lineHeight: 1.2 }}>{creatorsOnly ? 'Kreator' : 'Performa'}</p>
          <p style={{ margin: '4px 0 0', fontSize: 14, lineHeight: 1.5, color: 'var(--text-secondary)' }}>
            Affiliate Center · GMT+7{status.shop_name ? ` · ${status.shop_name}` : ''}
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <DateRangeBar
            dateStart={dateStart}
            dateEnd={dateEnd}
            onStart={setDateStart}
            onEnd={setDateEnd}
          />
          <ExportButtons
            filename="tiktok-affiliate-kreator"
            sheets={[
              {
                name: 'Ringkasan',
                columns: SUMMARY_COLUMNS,
                rows: [
                  summaryRow('GMV dari kreator', gmv, previousCards?.gmv, growthOf(gmv, previousCards?.gmv)),
                  summaryRow('Produk yang terjual dari kreator', items, previousCards?.items, growthOf(items, previousCards?.items)),
                  summaryRow('Pengembalian dana', refundGmv, previousCards?.refund, growthOf(refundGmv, previousCards?.refund)),
                  summaryRow('Video', videos, previousCards?.videos, growthOf(videos, previousCards?.videos)),
                  summaryRow('Siaran LIVE', lives, previousCards?.lives, growthOf(lives, previousCards?.lives)),
                  summaryRow(postingLabel, postingCreators, previousCards?.postingCreators, growthOfAverage(postingCreators, previousCards?.postingCreators, 'postingComparable')),
                  summaryRow(sellingLabel, sellingCreators, previousCards?.sellingCreators, growthOfAverage(sellingCreators, previousCards?.sellingCreators, 'sellingComparable')),
                  summaryRow('Perkiraan komisi', commission, previousCards?.commission, growthOf(commission, previousCards?.commission)),
                  summaryRow('Sampel terkirim', Number(cards.samples) || 0, previousCards?.samples, growthOf(Number(cards.samples) || 0, previousCards?.samples)),
                  summaryRow('CTOR', Number(cards.ctor) || 0, previousCards?.ctor, growthOf(Number(cards.ctor) || 0, previousCards?.ctor)),
                ],
              },
              {
                name: 'Harian',
                columns: [
                  { label: 'Tanggal', value: (row) => row.tanggal || row.label },
                  { label: 'GMV', value: (row) => Number(row.gmv ?? row.omzet_affiliate) || 0 },
                  { label: 'GMV video', value: (row) => Number(row.video_gmv) || 0 },
                  { label: 'GMV LIVE', value: (row) => Number(row.live_gmv) || 0 },
                  { label: 'GMV kartu produk', value: (row) => Number(row.shop_gmv) || 0 },
                  { label: 'Pesanan', value: (row) => Number(row.pesanan_affiliate ?? row.orders) || 0 },
                  { label: 'Item', value: (row) => Number(row.items) || 0 },
                  { label: 'Komisi', value: (row) => Number(row.commission ?? row.biaya_affiliate) || 0 },
                  { label: 'ROI', value: (row) => Number(row.roi_affiliate) || 0 },
                  { label: 'Refund', value: (row) => Number(row.refund) || 0 },
                  { label: 'Video', value: (row) => Number(row.videos) || 0 },
                  { label: 'LIVE', value: (row) => Number(row.lives) || 0 },
                  { label: 'Kreator posting', value: (row) => Number(row.posting) || 0 },
                  { label: 'Kreator selling', value: (row) => Number(row.selling) || 0 },
                  { label: 'Kolaborasi terbuka', value: (row) => Number(row.open) || 0 },
                  { label: 'Kolaborasi bertarget', value: (row) => Number(row.target) || 0 },
                  { label: 'Mitra', value: (row) => Number(row.partner) || 0 },
                ],
                rows: (() => {
                  const byDate = new Map()
                  for (const row of daily || []) {
                    const key = String(row.tanggal || '')
                    if (key) byDate.set(key, { ...row })
                  }
                  for (const row of note.trend || []) {
                    const key = String(row.tanggal || '')
                    if (!key) continue
                    byDate.set(key, { ...(byDate.get(key) || {}), ...row })
                  }
                  return [...byDate.values()].sort((a, b) => String(a.tanggal).localeCompare(String(b.tanggal)))
                })(),
              },
              {
                name: 'Pecahan GMV',
                columns: [
                  { label: 'Jenis', key: 'name' },
                  { label: 'GMV', key: 'value' },
                ],
                rows: contentRows,
              },
              {
                name: 'Kreator',
                columns: [
                  { label: 'Kreator', key: 'nama' },
                  { label: 'Nickname', key: 'nickname' },
                  { label: 'GMV dari kreator', value: (row) => Number(row.gmv) || 0 },
                  { label: 'Pengembalian dana', value: (row) => Number(row.refund) || 0 },
                  { label: 'Perkiraan komisi', value: (row) => Number(row.cost) || 0 },
                  { label: 'Pesanan teratribusi', value: (row) => Number(row.pesanan) || 0 },
                  { label: 'Produk yang terjual dari kreator', value: (row) => Number(row.items) || 0 },
                  { label: 'Produk yang dikembalikan dananya', value: (row) => Number(row.refundItems) || 0 },
                  { label: 'Video', value: (row) => Number(row.videos) || 0 },
                  { label: 'Siaran LIVE', value: (row) => Number(row.lives) || 0 },
                  { label: 'Sampel terkirim', value: (row) => Number(row.samples) || 0 },
                  { label: 'CTOR', value: (row) => Number(row.ctor) || 0 },
                  { label: 'Tayangan video', value: (row) => Number(row.views) || 0 },
                  { label: 'AOV', value: (row) => Number(row.aov) || (Number(row.pesanan) > 0 ? Math.round(Number(row.gmv) / Number(row.pesanan)) : 0) },
                  { label: 'Pengikut', value: (row) => Number(row.followers) || 0 },
                  { label: 'Rating', value: (row) => row.rating || '' },
                ],
                rows: filteredCreators.map((base) => ({ ...base, ...(detailByName[base.nama] || {}) })),
              },
              {
                name: 'Kolaborasi',
                columns: [
                  { label: 'Jenis', key: 'name' },
                  { label: 'Jumlah', key: 'value' },
                ],
                rows: collabRows,
                keepEmpty: true,
              },
            ]}
            beforeDownload={loadCatalogSheets}
            disabled={loading}
          />
        </div>
      </div>

      {syncMsg ? (
        <p style={{ margin: '0 0 12px', fontSize: 12, color: 'var(--status-negative)' }}>{syncMsg}</p>
      ) : null}

      {creatorsOnly ? null : (
      <AmsAiPanel
        title="Analisis affiliate"
        subtitle={formatDateRangeId(dateStart, dateEnd)}
        disabled={loading}
        contextKey={`tiktok-aff-${dateStart}-${dateEnd}`}
        sampleQuestions={[
          'Kreator mana yang paling menghasilkan GMV?',
          'Komisi sudah sebanding dengan penjualan?',
          'Video atau LIVE yang lebih kuat?',
          'Refund terlalu tinggi di periode ini?',
        ]}
        buildPrompt={(mode) => {
          const prev = previousCards || {}
          const base = `Kamu adalah analis affiliate TikTok Shop untuk brand Kilap Premium.
Gunakan HANYA angka di bawah. Jangan mengarang. Jangan membulatkan menjadi JT/RB.
Bahasa Indonesia. Gunakan **bold** untuk angka penting.

Periode: ${formatDateRangeId(dateStart, dateEnd)} (${dateStart} s/d ${dateEnd})
Pembanding: ${previousReady ? `${previousCards.compareStart} s/d ${previousCards.compareEnd}` : '-'}
Toko: ${status.shop_name || '-'}

METRIK:
- GMV dari kreator: ${fmtRp(gmv)} (pembanding ${fmtRp(prev.gmv || 0)})
- Produk terjual dari kreator: ${fmt(items)} (pembanding ${fmt(prev.items || 0)})
- Pengembalian dana: ${fmtRp(refundGmv)} (pembanding ${fmtRp(prev.refund || 0)})
- Perkiraan komisi: ${fmtRp(commission)} (pembanding ${fmtRp(prev.commission || 0)})
- Video: ${fmt(videos)} (pembanding ${fmt(prev.videos || 0)})
- Siaran LIVE: ${fmt(lives)} (pembanding ${fmt(prev.lives || 0)})
- ${postingLabel}: ${fmt(postingCreators)}
- ${sellingLabel}: ${fmt(sellingCreators)}
- Kreator di tabel: ${fmt(filteredCreators.length)}`
          if (mode === 'chat') {
            return `${base}

Jawab pertanyaan user berdasarkan data di atas. Jika ditanya di luar data, katakan data tersebut tidak tersedia.`
          }
          return `${base}

${reportAnalysisFormat({
  reportName: 'Affiliate TikTok',
  highlight: 'Cakup GMV kreator, produk terjual, komisi, video, LIVE, dan refund bila angkanya ada.',
  issue: 'Bandingkan metrik yang melemah vs pembanding. Jangan mengarang kreator di luar data.',
})}`
        }}
      />
      )}

      {creatorsOnly ? null : (
      <>
      {contentLoading ? (
        <p style={{ margin: '0 0 12px', fontSize: 12, color: 'var(--accent-primary)' }}>Menghitung video dan kreator…</p>
      ) : null}
      <KpiStage
        days={compareDays}
        lead={{ label: 'GMV dari kreator', value: metricText(gmv, true, loading), growth: growthOf(gmv, previousCards?.gmv) }}
        items={[
          { label: 'Produk yang terjual dari kreator', value: metricText(items, false, loading), growth: growthOf(items, previousCards?.items) },
          { label: 'Pengembalian dana', value: metricText(refundGmv, true, loading || compassLoading), growth: growthOf(refundGmv, previousCards?.refund) },
          { label: 'Video', value: metricText(videos, false, loading), growth: growthOf(videos, previousCards?.videos) },
          { label: 'Siaran LIVE', value: metricText(lives, false, loading), growth: growthOf(lives, previousCards?.lives) },
          { label: postingLabel, value: metricText(postingCreators, false, loading || compassLoading), growth: growthOfAverage(postingCreators, previousCards?.postingCreators, 'postingComparable') },
          { label: sellingLabel, value: metricText(sellingCreators, false, loading || compassLoading), growth: growthOfAverage(sellingCreators, previousCards?.sellingCreators, 'sellingComparable') },
          { label: 'Perkiraan komisi', value: metricText(commission, true, loading || compassLoading), growth: growthOf(commission, previousCards?.commission) },
        ]}
      />

      <div className="glass-box" style={{
        padding: '20px 22px', marginBottom: 16, minWidth: 0, maxWidth: '100%',
      }}>
        <div className="widget-head">
          <h2 className="widget-title">Detail</h2>
        </div>
        <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
          {[
            { id: 'creator', label: 'Kreator' },
            { id: 'product', label: 'Produk' },
            { id: 'video', label: 'Video' },
            { id: 'live', label: 'Siaran LIVE' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setDetailTab(tab.id)}
              style={{
                padding: '6px 12px',
                borderRadius: 8,
                border: detailTab === tab.id ? '1px solid var(--accent-primary)' : '1px solid transparent',
                background: detailTab === tab.id ? '#F0FDFA' : 'transparent',
                color: detailTab === tab.id ? 'var(--status-positive)' : 'var(--accent-primary)',
                fontWeight: 600,
                fontSize: 13,
                cursor: 'pointer',
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>
        {detailTab === 'product' || detailTab === 'video' || detailTab === 'live' ? (
          <div>
            {catalogLoading ? <p style={{ color: 'var(--accent-primary)', fontSize: 13 }}>Memuat {detailTab}…</p> : null}
            {catalogError ? <p style={{ color: 'var(--status-negative)', fontSize: 13 }}>{catalogError}</p> : null}
            {!catalogLoading && catalog?.rows?.length ? (
              <div className="table-scroll">
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                  <thead>
                    <tr>
                      {(detailTab === 'product'
                        ? ['Produk', 'GMV', 'Terjual', 'Pesanan', 'Video', 'LIVE']
                        : ['Kreator', 'Judul', 'Tanggal', 'Tayangan', 'GMV', 'Pesanan']
                      ).map((label) => (
                        <th key={label} style={{ textAlign: label === 'Produk' || label === 'Kreator' || label === 'Judul' ? 'left' : 'right', padding: '8px 6px', color: 'var(--accent-primary)', fontWeight: 600 }}>{label}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {catalog.rows.map((row) => (
                      <tr key={row.id || `${row.username}-${row.postedOn}`} style={{ borderTop: '1px solid var(--border-subtle)' }}>
                        {detailTab === 'product' ? (
                          <>
                            <td style={{ padding: '8px 6px' }}>{row.title || row.id}</td>
                            <td style={{ padding: '8px 6px', textAlign: 'right' }}>{fmtRp(row.gmv)}</td>
                            <td style={{ padding: '8px 6px', textAlign: 'right' }}>{fmt(row.items)}</td>
                            <td style={{ padding: '8px 6px', textAlign: 'right' }}>{fmt(row.orders)}</td>
                            <td style={{ padding: '8px 6px', textAlign: 'right' }}>{fmt(row.videos)}</td>
                            <td style={{ padding: '8px 6px', textAlign: 'right' }}>{fmt(row.lives)}</td>
                          </>
                        ) : (
                          <>
                            <td style={{ padding: '8px 6px' }}>{row.username || '—'}</td>
                            <td style={{ padding: '8px 6px', maxWidth: 280 }}>{row.title || row.id}</td>
                            <td style={{ padding: '8px 6px', textAlign: 'right' }}>{row.postedOn || '—'}</td>
                            <td style={{ padding: '8px 6px', textAlign: 'right' }}>{fmt(row.views)}</td>
                            <td style={{ padding: '8px 6px', textAlign: 'right' }}>{fmtRp(row.gmv)}</td>
                            <td style={{ padding: '8px 6px', textAlign: 'right' }}>{fmt(row.orders)}</td>
                          </>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
            {!catalogLoading && catalog && !catalog.rows?.length ? (
              <p style={{ color: 'var(--accent-primary)', fontSize: 13 }}>Belum ada data pada rentang ini.</p>
            ) : null}
            {catalog?.nextPageToken ? (
              <button
                type="button"
                onClick={() => {
                  const token = catalog.nextPageToken
                  setCatalogLoading(true)
                  loadJson(overviewUrl({ catalog: detailTab, pageToken: token }))
                    .then((json) => {
                      if (json.error) throw new Error(json.error)
                      setCatalog((prev) => ({
                        ...json,
                        rows: [...(prev?.rows || []), ...(json.rows || [])],
                      }))
                    })
                    .catch((err) => setCatalogError(err.message))
                    .finally(() => setCatalogLoading(false))
                }}
                style={{
                  marginTop: 12, padding: '8px 12px', borderRadius: 8,
                  border: '1px solid var(--border-default)', background: 'var(--bg-surface)', cursor: 'pointer', fontWeight: 600,
                }}
              >
                Muat lagi{catalog.total ? ` · ${catalog.rows.length} dari ${fmt(catalog.total)}` : ''}
              </button>
            ) : null}
          </div>
        ) : detailTab === 'category' ? (
          <p style={{ color: 'var(--accent-primary)', fontSize: 13 }}>
            Kategori produk belum tersedia dari API Affiliate Seller.
          </p>
        ) : (
          <div className="gmv-split" style={{ marginBottom: 0 }}>
            <div style={{ minWidth: 0 }}>
              {pieLoading ? (
                <p style={{ color: 'var(--accent-primary)', fontSize: 13 }}>Menghitung pecahan GMV…</p>
              ) : pieRows.length === 0 ? (
                <p style={{ color: 'var(--accent-primary)', fontSize: 13 }}>Pecahan GMV belum tersedia untuk rentang ini.</p>
              ) : (
                <>
                  <div style={{ height: 180, position: 'relative', minWidth: 0 }}>
                    <TiktokGmvPie
                      rows={pieRows}
                      colors={pieColors}
                      activeSlice={activeSlice}
                      selectedKey={detailTab === 'collab' ? collabFilter : ''}
                      interactive={detailTab === 'collab'}
                      onHover={setActiveSlice}
                      onLeave={() => setActiveSlice('')}
                      onSelect={(key) => setCollabFilter((prev) => (prev === key ? 'all' : key))}
                      formatter={(value) => fmtRp(value)}
                    />
                    <div style={{
                      position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column',
                      alignItems: 'center', justifyContent: 'center',
                      pointerEvents: 'none', textAlign: 'center',
                    }}>
                      <div style={{ fontSize: 11, color: 'var(--accent-primary)', fontWeight: 600, maxWidth: 96, lineHeight: 1.3 }}>
                        {(pieRows.find((row) => row.key === activeSlice) || {}).name || 'GMV dari kreator'}
                      </div>
                      <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)', marginTop: 2 }}>
                        {fmtCompactRp((pieRows.find((row) => row.key === activeSlice) || { value: pieTotal }).value)}
                      </div>
                    </div>
                  </div>
                  {pieRows.map((row) => {
                    const share = pieTotal > 0 ? (row.value / pieTotal) * 100 : 0
                    const selected = detailTab === 'collab' && collabFilter === row.key
                    return (
                      <button
                        key={row.key}
                        type="button"
                        onMouseEnter={() => setActiveSlice(row.key)}
                        onMouseLeave={() => setActiveSlice('')}
                        onClick={() => {
                          if (detailTab !== 'collab') return
                          setCollabFilter((prev) => (prev === row.key ? 'all' : row.key))
                        }}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          width: '100%',
                          margin: '4px 0',
                          padding: '4px 6px',
                          border: 'none',
                          borderRadius: 6,
                          background: selected || activeSlice === row.key ? 'var(--bg-elevated)' : 'transparent',
                          cursor: detailTab === 'collab' ? 'pointer' : 'default',
                          textAlign: 'left',
                        }}
                      >
                        <span style={{
                          display: 'inline-block', width: 8, height: 8, borderRadius: 99, flexShrink: 0,
                          background: pieColors[row.key],
                        }} />
                        <span style={{ flex: 1, fontSize: 12, color: 'var(--text-secondary)' }}>{row.name}</span>
                        <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-primary)' }}>{fmtCompactRp(row.value)}</span>
                        <span style={{ fontSize: 11, color: 'var(--accent-primary)', minWidth: 42, textAlign: 'right' }}>{fmtPct(share)}</span>
                      </button>
                    )
                  })}
                </>
              )}
            </div>
            <div className="affiliate-chart">
              <TiktokGmvTrend data={chartDaily} formatter={(value) => fmtRp(value)} />
            </div>
          </div>
        )}
      </div>
      </>
      )}

      {detailTab === 'creator' || creatorsOnly ? (
      <div id="kreator" className="glass-box" style={{ minWidth: 0, maxWidth: '100%' }}>
          <div className="creator-toolbar">
            <DateRangeBar
              dateStart={dateStart}
              dateEnd={dateEnd}
              onStart={setDateStart}
              onEnd={setDateEnd}
            />
            <CollabFilter value={collabFilter} onChange={setCollabFilter} />
            <input
              type="search"
              value={creatorQuery}
              onChange={(e) => setCreatorQuery(e.target.value)}
              placeholder="Cari kreator"
              aria-label="Cari kreator"
              className="creator-search"
            />
            {collabLoading ? (
              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Memuat jenis kolaborasi…</span>
            ) : null}
            {compassLoading ? (
              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Menyelaraskan daftar kreator…</span>
            ) : extrasLoading ? (
              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Memuat performa kreator…</span>
            ) : null}
          </div>
          {coverageNote ? (
            <p className={`creator-coverage${coverageNote.warn ? ' is-warn' : ''}`} role="status">{coverageNote.text}</p>
          ) : null}
          <div className="table-scroll creator-table-scroll">
            <table className="creator-table">
              <thead>
                <tr>
                  <th className="is-name">Kreator</th>
                  <th className="is-num">GMV dari kreator</th>
                  <th className="is-num">Pengembalian dana</th>
                  <th className="is-num">Perkiraan komisi</th>
                  <th className="is-num">Pesanan teratribusi</th>
                  <th className="is-num is-wide">Produk yang terjual dari kreator</th>
                  <th className="is-num is-wide">Produk yang dikembalikan dananya</th>
                  <th className="is-num">Video</th>
                  <th className="is-num">Siaran LIVE</th>
                  <th className="is-num">Sampel terkirim</th>
                  <th className="is-num">CTOR</th>
                  <th className="is-num">Tayangan video</th>
                  <th className="is-action"><span className="sr-only">Tindakan</span></th>
                </tr>
              </thead>
              <tbody>
                {loading || tableLoading ? (
                  <tr>
                    <td colSpan={13} className="creator-table-empty">Memuat data...</td>
                  </tr>
                ) : pagedCreators.length === 0 ? (
                  <tr>
                    <td colSpan={13} className="creator-table-empty">
                      {creators.length === 0
                        ? 'Belum ada data. Laporan Affiliate Center ditarik otomatis.'
                        : 'Tidak ada kreator yang cocok dengan filter baris ini.'}
                    </td>
                  </tr>
                ) : pagedCreators.map((base) => {
                  const row = { ...base, ...(detailByName[base.nama] || {}) }
                  const share = gmv > 0 ? (row.gmv / gmv) * 100 : 0
                  const open = openCreator === row.nama
                  const nickname = row.nickname
                  const linked = row.nama !== 'Partner TAP'
                  const profileUrl = linked ? `https://www.tiktok.com/@${row.nama}` : ''
                  const waiting = detailLoadingName === row.nama
                  const collab = row.collab || { open: 0, target: 0, partner: 0 }
                  const detailMetric = (label, value) => (
                    <div style={{ minWidth: 140 }}>
                      <div style={{ fontSize: 11, color: 'var(--accent-primary)' }}>{label}</div>
                      <div style={{ fontWeight: 500, fontSize: 14, marginTop: 2 }}>{waiting && !(Number(value) > 0) && value !== '—' ? '…' : value}</div>
                    </div>
                  )
                  return (
                    <Fragment key={row.nama}>
                    <tr className={open ? 'is-row-active' : undefined}>
                      <td className="is-name">
                        <div className="creator-cell">
                          {row.avatar ? (
                            <img src={row.avatar} alt="" width={36} height={36} className="creator-avatar" />
                          ) : (
                            <div className="creator-avatar is-initial" aria-hidden="true">
                              {(row.nama || '?').slice(0, 1).toUpperCase()}
                            </div>
                          )}
                          <div className="creator-cell-text">
                            {linked ? (
                              <a href={profileUrl} target="_blank" rel="noreferrer" className="creator-name" title={row.nama}>
                                {row.nama}
                              </a>
                            ) : (
                              <span className="creator-name">{row.nama}</span>
                            )}
                            {linked ? (
                              nickname ? <span className="creator-sub" title={nickname}>{nickname}</span> : null
                            ) : (
                              <span className="creator-sub">Pesanan tanpa username kreator</span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="is-num">
                        <div>{fmtRp(row.gmv)}</div>
                        <div className="creator-sub">{fmtPct(share)} dari total GMV</div>
                      </td>
                      <td className="is-num">{fmtRp(row.refund)}</td>
                      <td className="is-num">{fmtRp(row.cost)}</td>
                      <td className="is-num">{fmt(row.pesanan)}</td>
                      <td className="is-num">{fmt(row.items)}</td>
                      <td className="is-num">{fmt(row.refundItems)}</td>
                      <td className="is-num">{fmt(row.videos)}</td>
                      <td className="is-num">{fmt(row.lives)}</td>
                      <td className="is-num">{fmt(row.samples)}</td>
                      <td className="is-num">
                        {Number(row.ctor) > 0 ? fmtPct(row.ctor) : (extrasLoading ? '…' : '—')}
                      </td>
                      <td className="is-num">
                        {Number(row.views) > 0 ? fmtFollowers(row.views) : (extrasLoading ? '…' : '—')}
                      </td>
                      <td className="is-action">
                        <button
                          type="button"
                          onClick={() => toggleCreator(row.nama)}
                          aria-expanded={open}
                          style={{
                            ...rowAction,
                            border: '1px solid var(--border-default)',
                            background: 'var(--bg-surface)',
                            cursor: 'pointer',
                          }}
                        >
                          {open ? 'Tutup' : 'Lihat detail'}
                        </button>
                      </td>
                    </tr>
                    {open ? (
                      <tr className="creator-detail-row">
                        <td colSpan={13}>
                          <div className="creator-detail">
                          <div style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap', marginBottom: 14 }}>
                            {row.avatar ? (
                              <img src={row.avatar} alt="" width={56} height={56} style={{ borderRadius: 99, objectFit: 'cover' }} />
                            ) : (
                              <div style={{
                                width: 56, height: 56, borderRadius: 99, background: 'var(--accent-primary)', color: 'var(--primary-foreground)',
                                display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 600, fontSize: 18,
                              }}>{(row.nama || '?').slice(0, 1).toUpperCase()}</div>
                            )}
                            <div>
                              <div style={{ fontWeight: 500, fontSize: 15 }}>{nickname || row.nama}</div>
                              <div style={{ fontSize: 13, color: 'var(--accent-primary)' }}>
                                {linked ? `@${row.nama}` : 'Tidak terhubung ke akun TikTok'}
                                {row.followers ? ` · ${fmtFollowers(row.followers)} pengikut` : ''}
                                {row.rating ? ` · Rating ${row.rating}` : ''}
                                {waiting ? ' · Menyambungkan data Affiliate Center…' : ''}
                              </div>
                            </div>
                            {linked ? (
                              <a
                                href={profileUrl}
                                target="_blank"
                                rel="noreferrer"
                                style={{
                                  marginLeft: 'auto',
                                  padding: '8px 12px',
                                  borderRadius: 8,
                                  background: 'var(--accent-primary)',
                                  color: 'var(--primary-foreground)',
                                  fontSize: 12,
                                  fontWeight: 600,
                                  textDecoration: 'none',
                                }}
                              >
                                Buka profil TikTok
                              </a>
                            ) : (
                              <span style={{ marginLeft: 'auto', fontSize: 12, color: 'var(--accent-primary)', maxWidth: 280 }}>
                                GMV ini dari pesanan afiliasi tanpa username kreator, jadi tidak bisa dipasangkan ke akun TikTok.
                              </span>
                            )}
                          </div>
                          <div style={{
                            display: 'grid',
                            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 160px), 1fr))',
                            gap: 16,
                          }}>
                            {detailMetric('GMV dari kreator', fmtRp(row.gmv))}
                            {detailMetric('Produk yang terjual dari kreator', fmt(row.items))}
                            {detailMetric('Pengembalian dana', fmtRp(row.refund))}
                            {detailMetric('AOV (teratribusi)', fmtRp(row.aov || (row.pesanan > 0 ? Math.round(row.gmv / row.pesanan) : 0)))}
                            {detailMetric('CTOR', Number(row.ctor) > 0 ? fmtPct(row.ctor) : (waiting ? '…' : '—'))}
                            {detailMetric('Produk yang dikembalikan dananya', fmt(row.refundItems))}
                            {detailMetric('Pesanan dari kreator', fmt(row.pesanan))}
                            {detailMetric('Siaran LIVE', fmt(row.lives))}
                            {detailMetric('Video', fmt(row.videos))}
                            {detailMetric('Sampel terkirim', fmt(row.samples))}
                            {detailMetric('Tayangan', Number(row.views) > 0 ? fmt(row.views) : (waiting ? '…' : '0'))}
                            {detailMetric('Perkiraan komisi', fmtRp(row.cost))}
                          </div>
                          </div>
                        </td>
                      </tr>
                    ) : null}
                    </Fragment>
                  )
                })}
              </tbody>
            </table>
          </div>
          <CreatorPager
            total={filteredCreators.length}
            page={safeCreatorPage}
            pageSize={creatorPageSize}
            onPage={setCreatorPage}
            onPageSize={setCreatorPageSize}
          />
      </div>
      ) : null}
    </div>
  )
}
