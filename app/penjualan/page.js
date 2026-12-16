'use client'
import { useState, useEffect, useCallback, useMemo } from 'react'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import {
  fetchLivestreamRows,
  peekLivestreamRows,
  isKilapHostSession,
  isTiktokShopApiLiveSession,
} from '../../lib/livestream'
import {
  fetchPenjualanHarian,
  fetchShopifyPenjualan,
  peekPenjualanHarian,
  peekShopifyPenjualan,
} from '../../lib/penjualanHarianQuery'
import {
  adsPlatformsForChannel,
  adsRowsInRange,
  fetchAdsTables,
  peekAdsTables,
} from '../../lib/adsTablesQuery'
import { DASHBOARD_CHANNELS, channelIdOf, channelMetaOf, livePlatformId } from '../../lib/dashboard/channels'
import { reportAnalysisFormat } from '../../lib/ai/reportFormat'
import AskAiPanel from '../../components/AskAiPanel'
import {
  clearDashboardDates,
  dashboardRangeQuery,
  readDashboardDates,
  readDashboardDatesFromUrl,
  writeDashboardDates,
  clampDateRange,
} from '../../lib/dashboard/dateFilter'
import ChannelLogo from '../../components/ChannelLogo'
import { DataReveal, GrowthBadge, KpiStage, ui } from '../../components/ui'
import { SubtleNumberDisplay } from '../../components/dashboard/subtle-number'
import { MotionRow, useRankHighlight } from '../../components/motion-row'
import { ChartSkeleton, useChartSeries } from '../../components/dashboard/chart-card'
import { GmvContribution } from '../../components/dashboard/gmv-contribution'
import { CardContent, CardHeader, DashboardCard, DataTableCard } from '../../components/dashboard/shell'
import { ChannelSegment, FilterChip, FilterChipBar, FilterSegGroup, FilterToolbar, FilterToolbarRow } from '../../components/dashboard/filter-toolbar'
import { useUndo } from '../../components/undo-toast'
import { TableScroll } from '../../components/dashboard/data-table'
import {
  Button,
  DashSkeleton,
  DateField,
  ExportActions,
  FilterPill,
  FilterSelect,
  SectionCard,
} from '../../components/penjualan/chrome'
import { SUMMARY_COLUMNS, summaryRow } from '../../components/ExportButtons'
import { computeLiveMetrics } from '../../lib/liveMetrics'
import {
  SlidersHorizontal,
  X,
} from 'lucide-react'
import { MorphIcon } from '../../components/motion-ui'
import { ExpandingItem, ExpandingShell } from '../../components/expanding-shell'
import scDailyLock from '../../data/sc-daily-lock.json'
import {
  lastDayOfMonth,
  previousComparisonRange,
  rangeDayCount,
  uniquePengunjungPeriode,
} from '../../lib/marketplace/pengunjungPeriode'
import {
  DEFAULT_SELLER_CENTRE_FILTER,
  SELLER_CENTRE_ORDER_FILTERS,
  passSellerCentreRow,
  pengunjungTokoOf,
  visitorSourceRows,
  withLockedPengunjung,
} from '../../lib/marketplace/sellerCentreFilters'
const TrendGmvChart = dynamic(
  () => import('../../components/penjualan/trend-gmv-chart'),
  { ssr: false, loading: () => <ChartSkeleton minHeight={320} /> },
)

// ─── Format helpers ───────────────────────────────────────
const fmtRp  = n => 'Rp ' + (Number(n)||0).toLocaleString('id-ID')
const fmt    = n => (Number(n)||0).toLocaleString('id-ID')
const fmtPct = n => (Number(n)||0).toFixed(2) + '%'
const sum    = (arr, f) => arr.reduce((a,b) => a+(Number(b[f])||0), 0)
const growthPct = (curr, prev) => prev > 0 ? ((curr-prev)/prev*100) : 0
const scLockDays = scDailyLock?.days || {}

function omzetBatalOf(row, filterId = DEFAULT_SELLER_CENTRE_FILTER) {
  if (filterId === 'siap_dikirim') {
    const locked = scLockDays[row?.tanggal]
    if (locked && locked.omzet_batal != null) return Number(locked.omzet_batal) || 0
  }
  return Number(row?.omzet_batal) || 0
}
const HARI_ID = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu']

function addDaysYmd(dateStr, days) {
  const d = new Date(`${dateStr}T12:00:00+07:00`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

function weekdayMon0(dateStr) {
  return (new Date(`${dateStr}T12:00:00+07:00`).getUTCDay() + 6) % 7
}

function mondayOf(dateStr) {
  return addDaysYmd(dateStr, -weekdayMon0(dateStr))
}

function todayWib() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' })
}

function fmtDateId(iso) {
  if (!iso) return ''
  return new Date(`${iso}T12:00:00+07:00`).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  })
}

const DASHBOARD_LIVE_QUERY = {
  select: 'tanggal,gmv,pesanan,durasi_jam,durasi_ditonton,nama_host,platform,brand,jadwal_sesi,bukti_screenshot,penonton,total_penonton,penonton_puncak,gpm_tayangan,klik_produk_tiktok,ctr_tiktok,err_tiktok',
  gte: '2026-01-01',
}

function isDashboardLiveSession(row) {
  return isKilapHostSession(row) || isTiktokShopApiLiveSession(row)
}

function isPurfressLive(row) {
  return /purfress|pufress/i.test(
    [row?.brand, row?.nama_host, row?.jadwal_sesi].filter(Boolean).join(' ')
  )
}

export default function DashboardPage() {
  // ─── State ───────────────────────────────────────────────
  const [allData, setAllData]         = useState(() => [
    ...(peekPenjualanHarian() || []),
    ...(peekShopifyPenjualan() || []),
  ])
  const [allLive, setAllLive]         = useState(() => peekLivestreamRows(DASHBOARD_LIVE_QUERY) || [])
  const [allAds, setAllAds]           = useState(() => peekAdsTables() || { shopee: [], tiktok: [], meta: [] })
  const [loading, setLoading]         = useState(() => !peekPenjualanHarian())
  const [error, setError]             = useState('')

  // Filter states
  const [filterStart, setFilterStart] = useState('')
  const [filterEnd, setFilterEnd]     = useState('')
  const [filterBrand, setFilterBrand] = useState('')
  const [filterChannel, setFilterChannel] = useState('')
  const [filterPesanan, setFilterPesanan] = useState(DEFAULT_SELLER_CENTRE_FILTER)
  const [showMoreFilters, setShowMoreFilters] = useState(false)
  const { hidden: hiddenTrend, onLegendClick: onTrendLegendClick } = useChartSeries()

  // AI states
  const [aiLoading, setAiLoading]     = useState(false)
  const [aiText, setAiText]           = useState('')
  const [aiError, setAiError]         = useState('')
  const [aiStart, setAiStart]         = useState('')
  const [aiEnd, setAiEnd]             = useState('')
  const [aiOpen, setAiOpen]           = useState(false)
  const { push: pushUndo } = useUndo()

  function snapshotFilters() {
    return {
      filterStart,
      filterEnd,
      filterBrand,
      filterChannel,
      filterPesanan,
      showMoreFilters,
      aiStart,
      aiEnd,
      aiText,
      aiError,
    }
  }

  function restoreFilters(snap) {
    setFilterStart(snap.filterStart)
    setFilterEnd(snap.filterEnd)
    setFilterBrand(snap.filterBrand)
    setFilterChannel(snap.filterChannel)
    setFilterPesanan(snap.filterPesanan)
    setShowMoreFilters(snap.showMoreFilters)
    setAiStart(snap.aiStart)
    setAiEnd(snap.aiEnd)
    setAiText(snap.aiText)
    setAiError(snap.aiError)
    if (snap.filterStart && snap.filterEnd) writeDashboardDates(snap.filterStart, snap.filterEnd)
    else clearDashboardDates()
  }

  const fetchAll = useCallback(async ({ force = false } = {}) => {
    const cachedSales = peekPenjualanHarian()
    const cachedShopify = peekShopifyPenjualan()
    const cachedLive = peekLivestreamRows(DASHBOARD_LIVE_QUERY)
    const cachedAds = peekAdsTables()
    if (cachedSales && !force) {
      setAllData([...(cachedSales || []), ...(cachedShopify || [])])
      if (cachedLive) setAllLive(cachedLive)
      if (cachedAds) setAllAds(cachedAds)
      setLoading(false)
    } else {
      setLoading(true)
    }
    setError('')

    try {
      const [sales, shopify, liveRes, adsRes] = await Promise.all([
        fetchPenjualanHarian({ force }),
        fetchShopifyPenjualan({ force }),
        fetchLivestreamRows({ ...DASHBOARD_LIVE_QUERY, force }),
        fetchAdsTables({ force }),
      ])
      setAllData([...(sales || []), ...(shopify || [])])
      setAllLive(liveRes || [])
      setAllAds(adsRes || { shopee: [], tiktok: [], meta: [] })
    } catch (err) {
      setError(err.message || 'Gagal memuat dashboard.')
      if (!cachedSales) {
        setAllData([])
        setAllLive([])
      }
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchAll()
  }, [fetchAll])

  useEffect(() => {
    const stored = readDashboardDatesFromUrl() || readDashboardDates()
    if (!stored) return
    setFilterStart(stored.start)
    setFilterEnd(stored.end)
    writeDashboardDates(stored.start, stored.end)
  }, [])

  function commitRange(start, end) {
    const range = clampDateRange(start, end)
    if (!range) return
    setFilterStart(range.start)
    setFilterEnd(range.end)
    writeDashboardDates(range.start, range.end)
    setAiStart('')
    setAiEnd('')
    setAiText('')
    setAiError('')
  }

  // ─── Daftar pilihan filter ────────────────────────────────
  const brandOptions = useMemo(
    () => [...new Set(allData.map(r => r.brand).filter(Boolean))].sort(),
    [allData],
  )

  // ─── Default periode: bulan ini (WIB), atau bulan terakhir yang ada datanya
  const todayStr = todayWib()
  const bulanIni = todayStr.slice(0, 7)
  const bulanTampil = useMemo(() => {
    const dates = allData.map(r => r.tanggal).filter(Boolean).sort()
    if (dates.some(d => d.startsWith(bulanIni))) return bulanIni
    const latest = dates[dates.length - 1]
    return latest ? String(latest).slice(0, 7) : bulanIni
  }, [allData, bulanIni])
  const defaultStart = `${bulanTampil}-01`
  const defaultEnd = bulanTampil === bulanIni ? todayStr : lastDayOfMonth(bulanTampil)
  const applied = clampDateRange(filterStart || defaultStart, filterEnd || defaultEnd)
    || { start: defaultStart, end: defaultEnd }
  const appliedStart = applied.start
  const appliedEnd = applied.end
  const activeRange = { start: appliedStart, end: appliedEnd }
  const prevRange = previousComparisonRange(activeRange.start, activeRange.end)
  const prevStart = prevRange?.start || ''
  const prevEnd = prevRange?.end || ''
  const compareDays = rangeDayCount(activeRange.start, activeRange.end)

  const applyLiveFilters = useCallback((arr, start, end) => {
    return (arr || []).filter((row) => {
      if (!row?.tanggal) return false
      if (start && end) {
        if (row.tanggal < start || row.tanggal > end) return false
      } else if (!String(row.tanggal).startsWith(bulanTampil)) {
        return false
      }
      if (!isDashboardLiveSession(row) || isPurfressLive(row)) return false
      if (filterBrand && row.brand !== filterBrand) return false
      if (filterChannel) {
        if (filterChannel === 'Shopify') return false
        if (livePlatformId(row) !== filterChannel) return false
      }
      return true
    })
  }, [bulanTampil, filterBrand, filterChannel])

  const {
    visitorRows,
    totalGmv,
    prevGmv,
    pesananMasuk,
    prevPesanan,
    aovOrder,
    prevAov,
    gGmv,
    gAov,
    adsOmzet,
    prevAdsOmzet,
    adsBiaya,
    prevAdsBiaya,
    adsRoas,
    prevAdsRoas,
    affOmzet,
    prevAffOmzet,
    liveOmzet,
    prevLiveOmzet,
    channelStats,
    grafikData,
    dailyExportRows,
    exportRows,
    gmvSlices,
    gmvItems,
    heroMetrics,
  } = useMemo(() => {
    const applyFilters = (arr, start, end) => arr.filter(r => {
      if (!r.tanggal) return false
      if (start && end) {
        if (r.tanggal < start || r.tanggal > end) return false
      } else {
        if (!r.tanggal.startsWith(bulanTampil)) return false
      }
      if (filterBrand && r.brand !== filterBrand) return false
      const channelId = channelIdOf(r)
      if (!DASHBOARD_CHANNELS.some((channel) => channel.id === channelId)) return false
      if (filterChannel && channelId !== filterChannel) return false
      if (!passSellerCentreRow(r, filterPesanan)) return false
      return true
    })

    const applyFiltersPrev = (arr) => {
      if (!prevStart || !prevEnd) return []
      return arr.filter(r => {
        if (!r.tanggal) return false
        if (r.tanggal < prevStart || r.tanggal > prevEnd) return false
        if (filterBrand && r.brand !== filterBrand) return false
        const channelId = channelIdOf(r)
        if (!DASHBOARD_CHANNELS.some((channel) => channel.id === channelId)) return false
        if (filterChannel && channelId !== filterChannel) return false
        if (!passSellerCentreRow(r, filterPesanan)) return false
        return true
      })
    }

    const filtered = applyFilters(allData, appliedStart, appliedEnd)
    const filteredPrev = applyFiltersPrev(allData)
    const visitorRows = withLockedPengunjung(
      visitorSourceRows(allData, { brand: filterBrand, channel: filterChannel }),
      scLockDays
    )

    const totalGmv = sum(filtered, 'omzet')
    const prevGmv = sum(filteredPrev, 'omzet')
    const pesananMasuk = sum(filtered, 'pesanan_masuk')
    const prevPesanan = sum(filteredPrev, 'pesanan_masuk')
    const aovOrder = pesananMasuk > 0 ? totalGmv/pesananMasuk : 0
    const prevAov = prevPesanan > 0 ? prevGmv/prevPesanan : 0
    const gGmv = growthPct(totalGmv, prevGmv)
    const gAov = growthPct(aovOrder, prevAov)

    const adsPlatforms = adsPlatformsForChannel(filterChannel)
    const adsRows = adsRowsInRange(allAds, adsPlatforms, appliedStart, appliedEnd, bulanTampil)
    const adsRowsPrev = adsRowsInRange(allAds, adsPlatforms, prevStart, prevEnd)
    const adsOmzet = sum(adsRows, 'omzet')
    const prevAdsOmzet = sum(adsRowsPrev, 'omzet')
    const adsBiaya = sum(adsRows, 'biaya_iklan')
    const prevAdsBiaya = sum(adsRowsPrev, 'biaya_iklan')
    const adsRoas = adsBiaya > 0 ? adsOmzet / adsBiaya : null
    const prevAdsRoas = prevAdsBiaya > 0 ? prevAdsOmzet / prevAdsBiaya : null
    const affOmzet = sum(filtered, 'omzet_affiliate')
    const prevAffOmzet = sum(filteredPrev, 'omzet_affiliate')

    const liveFiltered = applyLiveFilters(allLive, appliedStart, appliedEnd)
    const liveFilteredPrev = prevStart && prevEnd
      ? applyLiveFilters(allLive, prevStart, prevEnd)
      : []
    const liveOmzet = sum(liveFiltered, 'gmv')
    const prevLiveOmzet = sum(liveFilteredPrev, 'gmv')

    const channelStats = DASHBOARD_CHANNELS.map((channel) => {
      const rows = filtered.filter((row) => channelIdOf(row) === channel.id)
      const prevRows = filteredPrev.filter((row) => channelIdOf(row) === channel.id)
      const gmv = sum(rows, 'omzet')
      const prev = sum(prevRows, 'omzet')
      return {
        ...channel,
        gmv,
        prev,
        pesanan: sum(rows, 'pesanan_masuk'),
        growth: growthPct(gmv, prev),
        days: rows.length,
      }
    })
    const grafikMap = {}
    for (const row of filtered) {
      const day = String(row.tanggal || '')
      if (!day) continue
      if (!grafikMap[day]) {
        grafikMap[day] = { tanggal: day, label: day.slice(5), Shopee: 0, TikTok: 0, Shopify: 0, total: 0 }
      }
      const key = channelIdOf(row)
      if (grafikMap[day][key] == null) continue
      const omzet = Number(row.omzet) || 0
      grafikMap[day][key] += omzet
      grafikMap[day].total += omzet
    }
    const grafikData = Object.keys(grafikMap).sort().map((day) => grafikMap[day])
    const adsByDay = {}
    for (const row of adsRows) {
      const day = String(row.tanggal || '')
      if (!day) continue
      if (!adsByDay[day]) adsByDay[day] = { omzet: 0, biaya: 0, pesanan: 0 }
      adsByDay[day].omzet += Number(row.omzet) || 0
      adsByDay[day].biaya += Number(row.biaya_iklan) || 0
      adsByDay[day].pesanan += Number(row.pesanan) || 0
    }
    const liveByDay = new Map()
    for (const row of liveFiltered) {
      const day = String(row.tanggal || '')
      if (!day) continue
      if (!liveByDay.has(day)) liveByDay.set(day, [])
      liveByDay.get(day).push(row)
    }
    const dayMap = {}
    const ensureDay = (day) => {
      if (!dayMap[day]) {
        dayMap[day] = {
          tanggal: day,
          hari: HARI_ID[weekdayMon0(day)] || '',
          Shopee: 0,
          TikTok: 0,
          Shopify: 0,
          total: 0,
          pesanan_shopee: 0,
          pesanan_tiktok: 0,
          pesanan_website: 0,
          pesanan: 0,
          produk: 0,
          pesanan_batal: 0,
          omzet_batal: 0,
          omzet_affiliate: 0,
          biaya_affiliate: 0,
          pesanan_affiliate: 0,
        }
      }
      return dayMap[day]
    }
    for (const row of filtered) {
      const day = String(row.tanggal || '')
      if (!day) continue
      const bucket = ensureDay(day)
      const key = channelIdOf(row)
      const omzet = Number(row.omzet) || 0
      const orders = Number(row.pesanan_masuk) || 0
      if (bucket[key] != null) bucket[key] += omzet
      bucket.total += omzet
      if (key === 'Shopee') bucket.pesanan_shopee += orders
      else if (key === 'TikTok') bucket.pesanan_tiktok += orders
      else if (key === 'Shopify') bucket.pesanan_website += orders
      bucket.pesanan += orders
      bucket.produk += Number(row.jumlah_produk_terjual) || 0
      bucket.pesanan_batal += Number(row.pesanan_batal) || 0
      bucket.omzet_batal += omzetBatalOf(row, filterPesanan)
      bucket.omzet_affiliate += Number(row.omzet_affiliate) || 0
      bucket.biaya_affiliate += Number(row.biaya_affiliate) || 0
      bucket.pesanan_affiliate += Number(row.pesanan_affiliate) || 0
    }
    for (const day of Object.keys(adsByDay)) ensureDay(day)
    for (const day of liveByDay.keys()) ensureDay(day)
    const dailyExportRows = Object.keys(dayMap).sort().map((day) => {
      const row = dayMap[day]
      const ads = adsByDay[day] || { omzet: 0, biaya: 0, pesanan: 0 }
      const sessions = liveByDay.get(day) || []
      const live = computeLiveMetrics(sessions)
      const visitorShopee = pengunjungTokoOf(day, visitorRows, scLockDays)
      const visitorTiktok = filtered
        .filter((item) => item.tanggal === day && channelIdOf(item) === 'TikTok')
        .reduce((total, item) => total + (Number(item.pengunjung_toko) || 0), 0)
      return {
        ...row,
        aov: row.pesanan > 0 ? Math.round(row.total / row.pesanan) : 0,
        cancel_rate: row.pesanan > 0 ? Number(((row.pesanan_batal / row.pesanan) * 100).toFixed(2)) : 0,
        visitor_shopee: visitorShopee,
        cvr_shopee: visitorShopee > 0 ? Number(((row.pesanan_shopee / visitorShopee) * 100).toFixed(2)) : 0,
        visitor_tiktok: visitorTiktok,
        cvr_tiktok: visitorTiktok > 0 ? Number(((row.pesanan_tiktok / visitorTiktok) * 100).toFixed(2)) : 0,
        omzet_ads: Math.round(ads.omzet),
        biaya_ads: Math.round(ads.biaya),
        pesanan_ads: ads.pesanan,
        roas: ads.biaya > 0 ? Number((ads.omzet / ads.biaya).toFixed(2)) : 0,
        gmv_live: Math.round(live.gmv),
        pesanan_live: Math.round(live.pesanan),
        sesi_live: live.sesi,
        durasi_live: Number(live.durasi.toFixed(2)),
        views_live: Math.round(live.views),
        ctr_live: Number(live.ctr.toFixed(2)),
        err_live: Number(live.err.toFixed(2)),
        cvr_live: Number(live.cvr.toFixed(2)),
        gpm_live: Math.round(live.gpm),
        aov_live: Math.round(live.aov),
        klik_live: sessions.reduce((total, item) => total + (Number(item.klik_produk_tiktok) || 0), 0),
        peak_live: sessions.reduce((max, item) => Math.max(max, Number(item.penonton_puncak) || 0), 0),
      }
    })
    const exportRows = channelStats.map((channel) => ({
      channel: channel.label,
      gmv: channel.gmv,
      pesanan: channel.pesanan,
      aov: channel.pesanan > 0 ? Math.round(channel.gmv / channel.pesanan) : 0,
      share: totalGmv > 0 ? channel.gmv / totalGmv : 0,
      growth: channel.growth,
    }))
    const pieData = channelStats
      .filter((channel) => channel.gmv > 0)
      .map((channel) => ({
        name: channel.label,
        value: channel.gmv,
        color: channel.color,
      }))
    const gmvSlices = pieData.map((slice) => ({
      ...slice,
      id: channelStats.find((channel) => channel.label === slice.name)?.id || slice.name,
      shareLabel: totalGmv > 0 ? `${((Number(slice.value) || 0) / totalGmv * 100).toFixed(1)}%` : '0%',
      gmvLabel: fmtRp(slice.value),
    }))
    const gmvItems = channelStats.map((channel) => ({
      id: channel.id,
      name: channel.label,
      color: channel.color,
      value: channel.gmv,
      shareLabel: totalGmv > 0 ? `${((channel.gmv / totalGmv) * 100).toFixed(1)}%` : '0%',
      gmvLabel: fmtRp(channel.gmv),
    }))
    const heroMetrics = [
      {
        label: 'Pesanan',
        value: fmt(pesananMasuk),
        growth: growthPct(pesananMasuk, prevPesanan),
      },
      {
        label: 'AOV',
        value: fmtRp(aovOrder.toFixed(0)),
        growth: gAov,
      },
    ]

    return {
      visitorRows,
      totalGmv,
      prevGmv,
      pesananMasuk,
      prevPesanan,
      aovOrder,
      prevAov,
      gGmv,
      gAov,
      adsOmzet,
      prevAdsOmzet,
      adsBiaya,
      prevAdsBiaya,
      adsRoas,
      prevAdsRoas,
      affOmzet,
      prevAffOmzet,
      liveOmzet,
      prevLiveOmzet,
      channelStats,
      grafikData,
      dailyExportRows,
      exportRows,
      gmvSlices,
      gmvItems,
      heroMetrics,
    }
  }, [
    allData,
    allAds,
    allLive,
    appliedStart,
    appliedEnd,
    applyLiveFilters,
    bulanTampil,
    filterBrand,
    filterChannel,
    filterPesanan,
    prevStart,
    prevEnd,
  ])

  const hasSalesData = allData.length > 0

  // ─── Label periode ────────────────────────────────────────
  const periodeLabel = appliedStart === appliedEnd
    ? fmtDateId(appliedStart)
    : `${fmtDateId(appliedStart)} – ${fmtDateId(appliedEnd)}`

  const dashboardStart = activeRange.start
  const dashboardEnd = activeRange.end
  const aiRangeStart = aiStart || dashboardStart
  const aiRangeEnd = aiEnd || dashboardEnd
  const aiDateStart = aiRangeStart <= aiRangeEnd ? aiRangeStart : aiRangeEnd
  const aiDateEnd = aiRangeStart <= aiRangeEnd ? aiRangeEnd : aiRangeStart
  const aiDayCount = Math.round(
    (new Date(`${aiDateEnd}T12:00:00+07:00`) - new Date(`${aiDateStart}T12:00:00+07:00`))
    / (1000 * 60 * 60 * 24)
  ) + 1
  const aiFollowsFilter = !aiStart && !aiEnd
  const aiPeriodeLabel = aiDateStart === aiDateEnd
    ? fmtDateId(aiDateStart)
    : `${fmtDateId(aiDateStart)} – ${fmtDateId(aiDateEnd)}`

  function applyAiDates(start, end) {
    setAiStart(start)
    setAiEnd(end)
    setAiText('')
    setAiError('')
  }

  function passAiRow(row) {
    if (!row.tanggal) return false
    if (filterBrand && row.brand !== filterBrand) return false
    if (filterChannel && channelIdOf(row) !== filterChannel) return false
    if (!passSellerCentreRow(row, filterPesanan)) return false
    return true
  }

  const aiPresets = (() => {
    const today = todayStr
    const yesterday = addDaysYmd(today, -1)
    const thisMonday = mondayOf(today)
    const lastMonday = addDaysYmd(thisMonday, -7)
    const lastSunday = addDaysYmd(thisMonday, -1)
    const monthStart = `${today.slice(0, 7)}-01`
    return [
      { id: 'today', label: 'Hari ini', start: today, end: today },
      { id: 'yesterday', label: 'Kemarin', start: yesterday, end: yesterday },
      { id: 'week', label: 'Minggu ini', start: thisMonday, end: today },
      { id: 'lastweek', label: 'Minggu lalu', start: lastMonday, end: lastSunday },
      { id: 'month', label: 'Bulan ini', start: monthStart, end: today },
      { id: 'filter', label: 'Ikuti filter', start: dashboardStart, end: dashboardEnd },
    ]
  })()
  const activeAiPreset = aiPresets.find(
    (p) => p.start === aiDateStart && p.end === aiDateEnd
  )?.id || 'custom'

  // ─── AI Analysis ─────────────────────────────────────────
  async function generateAI() {
    setAiLoading(true)
    setAiText('')
    setAiError('')

    const start = aiDateStart
    const end = aiDateEnd
    const dayCount = aiDayCount
    const prev = previousComparisonRange(start, end)
    const prevStart = prev?.start || ''
    const prevEnd = prev?.end || ''

    const dailySorted = allData
      .filter((row) => passAiRow(row) && row.tanggal >= start && row.tanggal <= end)
      .sort((a, b) => String(a.tanggal).localeCompare(String(b.tanggal)))
    const prevRows = prev
      ? allData.filter(
          (row) => passAiRow(row) && row.tanggal >= prevStart && row.tanggal <= prevEnd
        )
      : []
    const liveRows = applyLiveFilters(allLive, start, end)
    const livePrevRows = prev
      ? applyLiveFilters(allLive, prevStart, prevEnd)
      : []

    if (dailySorted.length === 0) {
      setAiError(`Tidak ada data penjualan untuk ${start === end ? start : `${start} s/d ${end}`}.`)
      setAiLoading(false)
      return
    }

    const liveByDay = {}
    for (const row of liveRows) {
      const d = row.tanggal
      if (!liveByDay[d]) liveByDay[d] = { gmv: 0, pesanan: 0, sesi: 0 }
      liveByDay[d].gmv += Number(row.gmv) || 0
      liveByDay[d].pesanan += Number(row.pesanan) || 0
      liveByDay[d].sesi += 1
    }

    const omzet = sum(dailySorted, 'omzet')
    const prevOmzet = sum(prevRows, 'omzet')
    const pesanan = sum(dailySorted, 'pesanan_masuk')
    const prevPesanan = sum(prevRows, 'pesanan_masuk')
    const batal = sum(dailySorted, 'pesanan_batal')
    const ads = sum(adsRowsInRange(allAds, adsPlatformsForChannel(filterChannel), start, end), 'omzet')
    const affiliate = sum(dailySorted, 'omzet_affiliate')
    const liveGmv = sum(liveRows, 'gmv')
    const prevLive = sum(livePrevRows, 'gmv')
    const visitorUnik = uniquePengunjungPeriode(start, end, visitorRows)
    const visitorCvrAi = visitorUnik > 0 ? (pesanan / visitorUnik) * 100 : 0
    const aov = pesanan > 0 ? omzet / pesanan : 0
    const cancel = pesanan > 0 ? (batal / pesanan) * 100 : 0

    const dailyLines = dailySorted.map((row) => {
      const d = row.tanggal
      const orders = Number(row.pesanan_masuk) || 0
      const dayOmzet = Number(row.omzet) || 0
      const vis = pengunjungTokoOf(d, visitorRows, scLockDays)
      const live = liveByDay[d] || { gmv: 0, pesanan: 0, sesi: 0 }
      return [
        d,
        HARI_ID[weekdayMon0(d)] || '',
        dayOmzet,
        orders,
        Number(row.pesanan_batal) || 0,
        omzetBatalOf(row, filterPesanan),
        vis,
        vis > 0 ? (orders / vis * 100).toFixed(2) : '-',
        orders > 0 ? Math.round(dayOmzet / orders) : 0,
        Number(row.omzet_ads) || 0,
        Number(row.omzet_affiliate) || 0,
        Math.round(live.gmv),
        live.sesi,
      ].join('\t')
    })

    let dropFocus = ''
    let maxDrop = 0
    for (let i = 1; i < dailySorted.length; i += 1) {
      const prev = Number(dailySorted[i - 1].omzet) || 0
      const curr = Number(dailySorted[i].omzet) || 0
      const drop = prev - curr
      if (drop > maxDrop) {
        maxDrop = drop
        dropFocus = `${dailySorted[i].tanggal} vs ${dailySorted[i - 1].tanggal} (omzet ${fmtRp(curr)} vs ${fmtRp(prev)}, selisih ${fmtRp(drop)})`
      }
    }
    const bestDay = dailySorted.reduce(
      (best, row) => (!best || Number(row.omzet) > Number(best.omzet) ? row : best),
      null
    )
    const worstDay = dailySorted.reduce(
      (worst, row) => (!worst || Number(row.omzet) < Number(worst.omzet) ? row : worst),
      null
    )
    const spanNote = dayCount === 1
      ? 'Ini analisis 1 hari. Bandingkan dengan hari sebelumnya di blok pembanding.'
      : dayCount <= 7
        ? 'Ini rentang sekitar 1 minggu. Bahas tiap hari yang menonjol, jangan rata-rata saja.'
        : 'Ini rentang multi-hari. Ringkas tren, lalu sebut hari terkuat dan terlemah.'

    const byChannel = {}
    for (const row of dailySorted) {
      const id = channelIdOf(row)
      if (!byChannel[id]) byChannel[id] = { gmv: 0, pesanan: 0 }
      byChannel[id].gmv += Number(row.omzet) || 0
      byChannel[id].pesanan += Number(row.pesanan_masuk) || 0
    }
    const channelLines = Object.entries(byChannel)
      .map(([id, item]) => `- ${channelMetaOf(id).label}: ${fmtRp(item.gmv)} · ${fmt(item.pesanan)} pesanan`)
      .join('\n')

    const prompt = `Kamu adalah analis omnichannel Kilap Premium (Shopee, TikTok Shop, Website Shopify, Livestream).
Analisis dalam Bahasa Indonesia. Gunakan **bold** untuk angka penting. Jangan pakai heading markdown #.
Pakai HANYA angka di bawah. Jangan mengarang iklan/voucher/stok jika kolomnya 0 atau tidak ada.
GMV penjualan harian terpisah dari GMV livestream.
${spanNote}

Periode analisis (custom): ${aiPeriodeLabel}
Filter Brand: ${filterBrand || 'Semua'}
Filter Channel: ${filterChannel || 'Semua channel'}
Pembanding jumlah hari yang sama: ${prevStart} s/d ${prevEnd}

Ringkasan periode analisis:
- GMV semua channel: ${fmtRp(omzet)} (${growthPct(omzet, prevOmzet).toFixed(1)}% vs pembanding)
${channelLines || '- Belum ada breakdown channel'}
- Pesanan: ${fmt(pesanan)} (pembanding ${fmt(prevPesanan)})
- Omzet Ads: ${fmtRp(ads)}
- GMV Affiliate: ${fmtRp(affiliate)}
- GMV Livestream: ${fmtRp(liveGmv)} (pembanding ${fmtRp(prevLive)})
- Visitor unik Shopee: ${visitorUnik == null ? 'tidak tersedia' : fmt(visitorUnik)}
- Visitor CVR Shopee: ${visitorUnik > 0 ? fmtPct(visitorCvrAi.toFixed(2)) : '—'}
- AOV: ${fmtRp(aov.toFixed(0))}
- Cancel Rate: ${fmtPct(cancel.toFixed(2))}
- Penjualan dibatalkan: ${fmtRp(dailySorted.reduce((total, row) => total + omzetBatalOf(row, filterPesanan), 0))}
- Hari terkuat: ${bestDay ? `${bestDay.tanggal} (${fmtRp(bestDay.omzet)})` : '-'}
- Hari terlemah: ${worstDay ? `${worstDay.tanggal} (${fmtRp(worstDay.omzet)})` : '-'}

Data harian di periode analisis: tanggal, hari, omzet, pesanan, batal, omzet_batal, visitor, cvr%, aov, omzet_ads, omzet_affiliate, gmv_live, sesi_live
${['tanggal','hari','omzet','pesanan','batal','omzet_batal','visitor','cvr','aov','omzet_ads','omzet_affiliate','gmv_live','sesi_live'].join('\t')}
${dailyLines.join('\n')}

${dropFocus ? `FOKUS TAMBAHAN: jelaskan penurunan omzet terbesar: ${dropFocus}.` : ''}

${reportAnalysisFormat({
  reportName: 'Penjualan',
  highlight: 'Cakup GMV per channel, pesanan, AOV, cancel rate, serta kontribusi ads, affiliate, dan livestream bila angkanya ada.',
  issue: 'Bandingkan channel yang tumbuh dan yang melemah. Jangan mengarang iklan, voucher, atau stok jika datanya tidak ada.',
})}`

    try {
      const res = await fetch('/api/ai-analysis', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt, max_tokens: 4096 }),
      })
      const json = await res.json()
      if (json.error) throw new Error(json.error)
      setAiText(json.text)
    } catch (err) {
      setAiError('Gagal memuat analisis AI: ' + err.message)
    }
    setAiLoading(false)
  }

  const extraFilterCount = [filterBrand, filterPesanan !== DEFAULT_SELLER_CENTRE_FILTER].filter(Boolean).length
  const aiWidget = (
          <AskAiPanel
            title="Analisis penjualan"
            subtitle={`${aiPeriodeLabel}${filterChannel ? ` · ${channelMetaOf(filterChannel).label}` : ''}`}
            extraOpen={aiOpen}
            onToggleExtra={() => setAiOpen((open) => !open)}
            extra={(
              <>
                <DateField
                  id="ai-date-start"
                  label="Dari"
                  value={aiDateStart}
                  min="2026-01-01"
                  max={todayStr}
                  aria-label="Tanggal mulai analisis"
                  onChange={(e) => applyAiDates(e.target.value, aiDateEnd || e.target.value)}
                />
                <span className="filter-date-dash" aria-hidden="true">—</span>
                <DateField
                  id="ai-date-end"
                  label="Sampai"
                  value={aiDateEnd}
                  min="2026-01-01"
                  max={todayStr}
                  aria-label="Tanggal akhir analisis"
                  onChange={(e) => applyAiDates(aiDateStart || e.target.value, e.target.value)}
                />
                <FilterSegGroup id="penjualan-ai-dates" label="Preset analisis">
                  {aiPresets.map((preset) => {
                    const active = preset.id === 'filter' ? aiFollowsFilter : (!aiFollowsFilter && activeAiPreset === preset.id)
                    return (
                      <FilterPill
                        key={preset.id}
                        active={active}
                        onClick={() => {
                          if (preset.id === 'filter') {
                            setAiStart('')
                            setAiEnd('')
                            setAiText('')
                            setAiError('')
                            return
                          }
                          applyAiDates(preset.start, preset.end)
                        }}
                      >
                        {preset.label}
                      </FilterPill>
                    )
                  })}
                </FilterSegGroup>
              </>
            )}
            report={aiText}
            reportLoading={aiLoading}
            reportError={aiError}
            onGenerate={() => { setAiOpen(true); generateAI() }}
          />
  )

  return (
    <div className="ds-page">
      <FilterToolbar stacked>
        <FilterToolbarRow>
          <div className="filter-toolbar-zone">
            <DateField
              id="dashboard-date-start"
              label="Dari"
              value={appliedStart}
              min="2026-01-01"
              max={todayStr}
              aria-label="Tanggal mulai"
              onChange={(e) => {
                const next = e.target.value
                if (!next) return
                commitRange(next, filterEnd || appliedEnd)
              }}
            />
            <span className="filter-date-dash" aria-hidden="true">—</span>
            <DateField
              id="dashboard-date-end"
              label="Sampai"
              value={appliedEnd}
              min="2026-01-01"
              max={todayStr}
              aria-label="Tanggal akhir"
              onChange={(e) => {
                const next = e.target.value
                if (!next) return
                commitRange(filterStart || appliedStart, next)
              }}
            />
            <FilterSegGroup id="penjualan-dates" label="Preset periode">
              {[
                { id: 'today', label: 'Hari ini', start: todayStr, end: todayStr },
                { id: 'yesterday', label: 'Kemarin', start: addDaysYmd(todayStr, -1), end: addDaysYmd(todayStr, -1) },
                { id: 'week', label: '7 hari', start: addDaysYmd(todayStr, -6), end: todayStr },
                { id: 'month', label: 'Bulan ini', start: defaultStart, end: defaultEnd },
              ].map((preset) => {
                const active = appliedStart === preset.start && appliedEnd === preset.end
                return (
                  <FilterPill
                    key={preset.id}
                    active={active}
                    onClick={() => commitRange(preset.start, preset.end)}
                  >
                    {preset.label}
                  </FilterPill>
                )
              })}
            </FilterSegGroup>
          </div>
          <div className="filter-toolbar-actions">
            <ExpandingShell
              open={showMoreFilters}
              onClose={() => setShowMoreFilters(false)}
              layoutId="penjualan-filter"
              trigger={(
                <FilterPill
                  active={showMoreFilters || extraFilterCount > 0}
                  onClick={() => setShowMoreFilters(true)}
                >
                  <MorphIcon
                    icon={extraFilterCount > 0 ? X : SlidersHorizontal}
                    iconKey={extraFilterCount > 0 ? 'close' : 'filter'}
                    size={13}
                  />
                  Filter
                  {extraFilterCount > 0 ? ` (${extraFilterCount})` : ''}
                </FilterPill>
              )}
            >
              {(firstRef) => (
                <div className="expanding-panel-body filter-expand-body">
                  <p className="expanding-panel-title">Filter</p>
                  <ExpandingItem index={0}>
                    <FilterSelect
                      id="dashboard-brand"
                      label="Brand"
                      value={filterBrand}
                      onChange={(e) => setFilterBrand(e.target.value)}
                      ref={firstRef}
                    >
                      <option value="">Semua brand</option>
                      {brandOptions.map((brand) => <option key={brand} value={brand}>{brand}</option>)}
                    </FilterSelect>
                  </ExpandingItem>
                  {(!filterChannel || filterChannel === 'Shopee') ? (
                    <ExpandingItem index={1}>
                      <FilterSelect
                        id="dashboard-pesanan"
                        label="Pesanan Shopee"
                        value={filterPesanan}
                        onChange={(e) => setFilterPesanan(e.target.value)}
                      >
                        {SELLER_CENTRE_ORDER_FILTERS.map((item) => (
                          <option key={item.id} value={item.id}>{item.label}</option>
                        ))}
                      </FilterSelect>
                    </ExpandingItem>
                  ) : null}
                </div>
              )}
            </ExpandingShell>
            {(filterStart || filterEnd || extraFilterCount > 0 || filterChannel) && (
              <FilterPill
                onClick={() => {
                  const snap = snapshotFilters()
                  setFilterStart(''); setFilterEnd('')
                  setFilterBrand(''); setFilterChannel('')
                  setFilterPesanan(DEFAULT_SELLER_CENTRE_FILTER)
                  setShowMoreFilters(false)
                  clearDashboardDates()
                  setAiStart(''); setAiEnd(''); setAiText(''); setAiError('')
                  pushUndo({
                    label: 'Filter direset',
                    restore: () => restoreFilters(snap),
                  })
                }}
              >
                Reset
              </FilterPill>
            )}
            <ExportActions
              filename="dashboard-utama"
              sheets={[
                {
                  name: 'Ringkasan',
                  columns: SUMMARY_COLUMNS,
                  rows: [
                    summaryRow('GMV semua channel', totalGmv, prevGmv, gGmv),
                    summaryRow('Pesanan', pesananMasuk, prevPesanan, growthPct(pesananMasuk, prevPesanan)),
                    summaryRow('AOV', Math.round(aovOrder), Math.round(prevAov), gAov),
                    summaryRow('Omzet ads', adsOmzet, prevAdsOmzet, growthPct(adsOmzet, prevAdsOmzet)),
                    summaryRow('Biaya ads', adsBiaya, prevAdsBiaya, growthPct(adsBiaya, prevAdsBiaya)),
                    summaryRow('ROAS ads', adsRoas == null ? '' : Number(adsRoas.toFixed(2)), prevAdsRoas == null ? '' : Number(prevAdsRoas.toFixed(2)), prevAdsRoas > 0 && adsRoas != null ? growthPct(adsRoas, prevAdsRoas) : ''),
                    summaryRow('GMV affiliate', affOmzet, prevAffOmzet, growthPct(affOmzet, prevAffOmzet)),
                    summaryRow('GMV live', liveOmzet, prevLiveOmzet, growthPct(liveOmzet, prevLiveOmzet)),
                  ],
                },
                {
                  name: 'Channel',
                  columns: [
                    { key: 'channel', label: 'Channel' },
                    { key: 'gmv', label: 'GMV' },
                    { key: 'pesanan', label: 'Pesanan' },
                    { key: 'aov', label: 'AOV' },
                    { key: 'share', label: 'Share %', value: (row) => Number(((row.share || 0) * 100).toFixed(1)) },
                    { key: 'growth', label: 'Growth %', value: (row) => Number(Number(row.growth || 0).toFixed(1)) },
                  ],
                  rows: exportRows,
                },
                {
                  name: 'Harian',
                  columns: [
                    { key: 'tanggal', label: 'Tanggal' },
                    { key: 'hari', label: 'Hari' },
                    { key: 'Shopee', label: 'GMV Shopee' },
                    { key: 'TikTok', label: 'GMV TikTok' },
                    { key: 'Shopify', label: 'GMV Website' },
                    { key: 'total', label: 'GMV total' },
                    { key: 'pesanan_shopee', label: 'Pesanan Shopee' },
                    { key: 'pesanan_tiktok', label: 'Pesanan TikTok' },
                    { key: 'pesanan_website', label: 'Pesanan Website' },
                    { key: 'pesanan', label: 'Pesanan' },
                    { key: 'produk', label: 'Produk terjual' },
                    { key: 'pesanan_batal', label: 'Pesanan batal' },
                    { key: 'omzet_batal', label: 'Omzet batal' },
                    { key: 'cancel_rate', label: 'Cancel rate %' },
                    { key: 'aov', label: 'AOV' },
                    { key: 'visitor_shopee', label: 'Visitor Shopee' },
                    { key: 'cvr_shopee', label: 'CVR Shopee %' },
                    { key: 'visitor_tiktok', label: 'Visitor TikTok' },
                    { key: 'cvr_tiktok', label: 'CVR TikTok %' },
                    { key: 'omzet_ads', label: 'Omzet ads' },
                    { key: 'biaya_ads', label: 'Biaya ads' },
                    { key: 'pesanan_ads', label: 'Pesanan ads' },
                    { key: 'roas', label: 'ROAS' },
                    { key: 'omzet_affiliate', label: 'GMV affiliate' },
                    { key: 'biaya_affiliate', label: 'Biaya affiliate' },
                    { key: 'pesanan_affiliate', label: 'Pesanan affiliate' },
                    { key: 'gmv_live', label: 'GMV live' },
                    { key: 'pesanan_live', label: 'Pesanan live' },
                    { key: 'sesi_live', label: 'Sesi live' },
                    { key: 'durasi_live', label: 'Durasi live jam' },
                    { key: 'views_live', label: 'Views live' },
                    { key: 'ctr_live', label: 'CTR live %' },
                    { key: 'err_live', label: 'ERR live %' },
                    { key: 'cvr_live', label: 'CVR live %' },
                    { key: 'gpm_live', label: 'GPM live' },
                    { key: 'aov_live', label: 'AOV live' },
                    { key: 'klik_live', label: 'Klik produk live' },
                    { key: 'peak_live', label: 'Peak CCU live' },
                  ],
                  rows: dailyExportRows,
                },
              ]}
            />
          </div>
        </FilterToolbarRow>
        <FilterToolbarRow>
          <ChannelSegment>
            <FilterPill active={!filterChannel} onClick={() => setFilterChannel('')}>Semua</FilterPill>
            {DASHBOARD_CHANNELS.map((channel) => (
              <FilterPill
                key={channel.id}
                active={filterChannel === channel.id}
                onClick={() => setFilterChannel(channel.id)}
              >
                <ChannelLogo channel={channel.id} size={16} />
                {channel.label}
              </FilterPill>
            ))}
          </ChannelSegment>
        </FilterToolbarRow>
      </FilterToolbar>
      {(filterBrand || filterChannel || filterPesanan !== DEFAULT_SELLER_CENTRE_FILTER) ? (
        <FilterChipBar>
          {filterChannel ? (
            <FilterChip
              key="chip-channel"
              id="chip-channel"
              label={channelMetaOf(filterChannel).label}
              onRemove={() => {
                const snap = snapshotFilters()
                setFilterChannel('')
                pushUndo({
                  label: `Filter ${channelMetaOf(filterChannel).label} dihapus`,
                  restore: () => restoreFilters(snap),
                })
              }}
            />
          ) : null}
          {filterBrand ? (
            <FilterChip
              key="chip-brand"
              id="chip-brand"
              label={filterBrand}
              onRemove={() => {
                const snap = snapshotFilters()
                setFilterBrand('')
                pushUndo({
                  label: `Filter ${filterBrand} dihapus`,
                  restore: () => restoreFilters(snap),
                })
              }}
            />
          ) : null}
          {filterPesanan !== DEFAULT_SELLER_CENTRE_FILTER ? (
            <FilterChip
              key="chip-pesanan"
              id="chip-pesanan"
              label={SELLER_CENTRE_ORDER_FILTERS.find((item) => item.id === filterPesanan)?.label || filterPesanan}
              onRemove={() => {
                const snap = snapshotFilters()
                const label = SELLER_CENTRE_ORDER_FILTERS.find((item) => item.id === filterPesanan)?.label || filterPesanan
                setFilterPesanan(DEFAULT_SELLER_CENTRE_FILTER)
                pushUndo({
                  label: `Filter ${label} dihapus`,
                  restore: () => restoreFilters(snap),
                })
              }}
            />
          ) : null}
        </FilterChipBar>
      ) : null}

      {aiWidget}

      {error ? (
        <SectionCard className="border-destructive/30 bg-[var(--status-danger-bg)] p-12 text-center">
          <p className="mb-2 text-base font-semibold text-destructive">Gagal memuat dashboard</p>
          <p className="mb-4 text-[13px] text-destructive">{error}</p>
          <Button type="button" size="sm" className="rounded-[10px]" onClick={() => fetchAll()}>
            Coba lagi
          </Button>
        </SectionCard>
      ) : (
      <DataReveal loading={loading} skeleton={<DashSkeleton />}>
      {!hasSalesData ? (
        <SectionCard className="empty-state border-dashed p-14">
          <p className="empty-state-title mb-2">
            Belum ada data penjualan
          </p>
          <p className="empty-state-sub mb-4">
            Data channel ditarik otomatis. Ringkasannya muncul di sini setelah sinkron selesai.
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            {DASHBOARD_CHANNELS.map((channel) => (
              <Button key={channel.id} asChild size="sm" variant="outline" className="rounded-[10px]">
                <Link href={`${channel.href}?${dashboardRangeQuery(appliedStart, appliedEnd)}`}>
                  <ChannelLogo channel={channel.id} size={16} />
                  {channel.label}
                </Link>
              </Button>
            ))}
          </div>
        </SectionCard>
      ) : (
        <>
          <KpiStage
            days={compareDays}
            hint={periodeLabel}
            lead={{
              label: 'GMV semua channel',
              value: fmtRp(totalGmv),
              growth: gGmv,
            }}
            items={[
              ...heroMetrics,
              {
                label: 'Omzet ads',
                value: fmtRp(adsOmzet),
                growth: prevAdsOmzet > 0 ? growthPct(adsOmzet, prevAdsOmzet) : null,
                href: '/ads',
              },
              {
                label: 'GMV affiliate',
                value: fmtRp(affOmzet),
                growth: prevAffOmzet > 0 ? growthPct(affOmzet, prevAffOmzet) : null,
                href: filterChannel === 'TikTok' ? '/affiliate/tiktok' : '/affiliate/shopee',
              },
              {
                label: 'GMV live',
                value: fmtRp(liveOmzet),
                growth: prevLiveOmzet > 0 ? growthPct(liveOmzet, prevLiveOmzet) : null,
                href: filterChannel === 'TikTok' ? '/livestream/tiktok-shop' : '/livestream/shopee',
              },
              {
                label: 'ROAS ads',
                value: adsRoas == null ? '—' : `${adsRoas.toFixed(2)}x`,
                growth: prevAdsRoas > 0 && adsRoas != null ? growthPct(adsRoas, prevAdsRoas) : null,
                href: '/ads',
              },
            ]}
          />
          <p className="text-xs text-[var(--text-muted)]">
            GMV live tidak ditambahkan ke GMV semua channel.
          </p>

          <div className="report-featured">
            <DashboardCard className="flex h-full min-h-0 flex-col">
              <CardHeader>
                <h2 className="widget-title">Kontribusi GMV</h2>
              </CardHeader>
              <CardContent className="flex min-h-0 flex-1">
              <GmvContribution
                selectedId={filterChannel}
                onSelect={setFilterChannel}
                totalLabel={fmtRp(totalGmv)}
                slices={gmvSlices}
                items={gmvItems}
              />
              </CardContent>
            </DashboardCard>
            <DataTableCard title="GMV per channel">
              <TableScroll>
                <table className="standings-table data-table">
                  <thead>
                    <tr>
                      <th className="is-rank">#</th>
                      <th>Channel</th>
                      <th className="is-num">GMV</th>
                      <th className="is-num">Pesanan</th>
                      <th className="is-num">Share</th>
                      <th className="is-num">Growth</th>
                    </tr>
                  </thead>
                  <ChannelStandings
                    channels={channelStats}
                    totalGmv={totalGmv}
                    compareDays={compareDays}
                    filterChannel={filterChannel}
                    rangeQuery={dashboardRangeQuery(appliedStart, appliedEnd)}
                  />
                </table>
              </TableScroll>
            </DataTableCard>
          </div>

          <TrendGmvChart
            data={grafikData}
            channels={DASHBOARD_CHANNELS}
            hidden={hiddenTrend}
            onLegendClick={onTrendLegendClick}
            subtitle={periodeLabel}
          />
        </>
      )}
      </DataReveal>
      )}
    </div>
  )
}

function ChannelStandings({ channels, totalGmv, compareDays, filterChannel, rangeQuery }) {
  const ranked = [...channels].sort((a, b) => b.gmv - a.gmv)
  const risen = useRankHighlight(ranked.map((channel) => channel.id))
  return (
    <tbody>
      {ranked.map((channel, index) => (
        <MotionRow
          key={channel.id}
          id={channel.id}
          risen={risen.has(channel.id)}
          className={filterChannel === channel.id ? 'is-row-active' : undefined}
        >
          <td className="is-rank">{index + 1}</td>
          <td>
            <Link href={`${channel.href}?${rangeQuery}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 8, textDecoration: 'none', color: 'inherit', fontWeight: 600 }}>
              <ChannelLogo channel={channel.id} size={16} />
              {channel.label}
            </Link>
          </td>
          <td className="is-num" style={{ fontWeight: 500 }}><SubtleNumberDisplay value={fmtRp(channel.gmv)} /></td>
          <td className="is-num"><SubtleNumberDisplay value={fmt(channel.pesanan)} /></td>
          <td className="is-num"><SubtleNumberDisplay value={totalGmv > 0 ? `${((channel.gmv / totalGmv) * 100).toFixed(1)}%` : '0%'} /></td>
          <td className="is-num"><GrowthBadge value={channel.growth} days={compareDays} /></td>
        </MotionRow>
      ))}
    </tbody>
  )
}
