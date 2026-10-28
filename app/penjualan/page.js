'use client'
import { useState, useEffect } from 'react'
import { fetchLivestreamRows, invalidateLivestreamCache, peekLivestreamRows, isKilapHostSession } from '../../lib/livestream'
import { fetchPenjualanHarian, invalidatePenjualanHarian, peekPenjualanHarian } from '../../lib/penjualanHarianQuery'
import scDailyLock from '../../data/sc-daily-lock.json'
import {
  lastDayOfMonth,
  isFullCalendarMonth,
  previousComparisonRange,
  resolvePengunjungPeriode,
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
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer
} from 'recharts'

// ─── Format helpers ───────────────────────────────────────
const fmtRp  = n => 'Rp ' + (Number(n)||0).toLocaleString('id-ID')
const fmt    = n => (Number(n)||0).toLocaleString('id-ID')
const fmtPct = n => (Number(n)||0).toFixed(2) + '%'
const fmtX   = n => (Number(n)||0).toFixed(2) + 'x'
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

// ─── GrowthBadge ─────────────────────────────────────────
function GrowthBadge({ value, light, lowerIsBetter }) {
  const n = Number(value) || 0
  const up = n >= 0
  const good = lowerIsBetter ? n <= 0 : n >= 0
  return (
    <span style={{
      fontSize:11, fontWeight:600, padding:'2px 8px',
      borderRadius:20, display:'inline-flex',
      alignItems:'center', gap:3,
      background: light
        ? (good ? 'rgba(255,255,255,0.25)' : 'rgba(0,0,0,0.15)')
        : (good ? '#DCFCE7' : '#FEE2E2'),
      color: light ? '#fff' : (good ? '#166534' : '#991B1B'),
    }}>
      {up ? '▲' : '▼'} {Math.abs(n).toFixed(1)}%
      <span style={{ fontWeight:400, opacity:0.75, fontSize:10 }}>
        vs periode sblm
      </span>
    </span>
  )
}

// ─── MetricCard ───────────────────────────────────────────
function MetricCard({ label, value, growth, sub, highlight, warning, lowerIsBetter }) {
  return (
    <div style={{
      background: highlight
        ? 'linear-gradient(135deg,#FF6B35,#FF8C00)' : '#fff',
      border: warning ? '1px solid #FECACA'
        : highlight ? 'none' : '1px solid #FFE0CC',
      borderRadius:12, padding:'16px 18px',
      boxShadow:'0 2px 8px rgba(255,100,0,0.08)',
    }}>
      <p style={{ margin:'0 0 4px', fontSize:12, fontWeight:500,
        color: highlight ? 'rgba(255,255,255,0.8)' : '#999' }}>
        {label}
      </p>
      <p style={{ margin:'0 0 8px', fontSize:22, fontWeight:700,
        lineHeight:1.2,
        color: highlight ? '#fff' : warning ? '#DC2626' : '#1A1A1A' }}>
        {value}
      </p>
      {growth !== undefined && (
        <GrowthBadge value={growth} light={highlight} lowerIsBetter={lowerIsBetter} />
      )}
      {sub && (
        <p style={{ margin:'4px 0 0', fontSize:10,
          color: highlight ? 'rgba(255,255,255,0.6)' : '#bbb' }}>
          {sub}
        </p>
      )}
    </div>
  )
}

const DASHBOARD_LIVE_QUERY = {
  select: 'tanggal,gmv,pesanan,durasi_jam,nama_host,platform,jadwal_sesi,bukti_screenshot',
  gte: '2026-01-01',
}

export default function DashboardPage() {
  // ─── State ───────────────────────────────────────────────
  const [allData, setAllData]         = useState(() => peekPenjualanHarian() || [])
  const [allLive, setAllLive]         = useState(() => peekLivestreamRows(DASHBOARD_LIVE_QUERY) || [])
  const [loading, setLoading]         = useState(() => !peekPenjualanHarian())
  const [error, setError]             = useState('')

  // Filter states
  const [filterStart, setFilterStart] = useState('')
  const [filterEnd, setFilterEnd]     = useState('')
  const [filterBrand, setFilterBrand] = useState('')
  const [filterChannel, setFilterChannel] = useState('')
  const [filterPesanan, setFilterPesanan] = useState(DEFAULT_SELLER_CENTRE_FILTER)
  const [rowLimit, setRowLimit]       = useState('100')

  // AI states
  const [aiLoading, setAiLoading]     = useState(false)
  const [aiText, setAiText]           = useState('')
  const [aiError, setAiError]         = useState('')
  const [aiStart, setAiStart]         = useState('')
  const [aiEnd, setAiEnd]             = useState('')
  const [syncLoading, setSyncLoading] = useState(false)
  const [syncMsg, setSyncMsg]         = useState('')

  // ─── Fetch semua data dari Supabase ──────────────────────
  useEffect(() => {
    fetchAll()
  }, [])

  async function fetchAll({ force = false } = {}) {
    const cachedSales = peekPenjualanHarian()
    const cachedLive = peekLivestreamRows(DASHBOARD_LIVE_QUERY)
    if (cachedSales && !force) {
      setAllData(cachedSales)
      if (cachedLive) setAllLive(cachedLive)
      setLoading(false)
    } else {
      setLoading(true)
    }
    setError('')

    try {
      const [sales, liveRes] = await Promise.all([
        fetchPenjualanHarian({ force }),
        fetchLivestreamRows({ ...DASHBOARD_LIVE_QUERY, force }),
      ])
      setAllData(sales)
      setAllLive(liveRes || [])
    } catch (err) {
      setError(err.message || 'Gagal memuat dashboard.')
      if (!cachedSales) {
        setAllData([])
        setAllLive([])
      }
    } finally {
      setLoading(false)
    }
  }

  async function handleSyncShopee() {
    setSyncLoading(true)
    setSyncMsg('')
    try {
      const res = await fetch('/api/marketplace/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: 'shopee',
          dateStart: filterStart || undefined,
          dateEnd: filterEnd || undefined,
        }),
      })
      const json = await res.json()
      if (json.error) throw new Error(json.error)
      setSyncMsg(`✅ Sync Shopee berhasil · ${json.synced_days || 0} hari · ${json.total_orders || 0} pesanan · ${json.inserted_rows || 0} insert / ${json.updated_rows || 0} update`)
      invalidatePenjualanHarian()
      invalidateLivestreamCache()
      await fetchAll({ force: true })
    } catch (err) {
      setSyncMsg(`❌ Gagal sync: ${err.message}`)
    }
    setSyncLoading(false)
  }

  // ─── Daftar pilihan filter ────────────────────────────────
  const brandOptions = [...new Set(allData.map(r => r.brand).filter(Boolean))].sort()
  const channelOptions = [...new Set(allData.map(r => r.channel).filter(Boolean))].sort()

  // ─── Default periode: bulan ini, atau bulan terakhir yang ada datanya
  const today = new Date()
  const bulanIni = `${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}`
  const bulanTampil = (() => {
    const dates = allData.map(r => r.tanggal).filter(Boolean).sort()
    if (dates.some(d => d.startsWith(bulanIni))) return bulanIni
    const latest = dates[dates.length - 1]
    return latest ? String(latest).slice(0, 7) : bulanIni
  })()
  const todayStr = todayWib()
  const activeRange = filterStart && filterEnd
    ? { start: filterStart, end: filterEnd }
    : {
        start: `${bulanTampil}-01`,
        end: bulanTampil === bulanIni ? todayStr : lastDayOfMonth(bulanTampil),
      }
  const prevRange = previousComparisonRange(activeRange.start, activeRange.end)

  // ─── Filter data utama ────────────────────────────────────
  function applyFilters(arr, start, end) {
    return arr.filter(r => {
      if (!r.tanggal) return false
      // Filter periode
      if (start && end) {
        if (r.tanggal < start || r.tanggal > end) return false
      } else {
        if (!r.tanggal.startsWith(bulanTampil)) return false
      }
      // Filter brand
      if (filterBrand && r.brand !== filterBrand) return false
      // Filter channel
      if (filterChannel && r.channel !== filterChannel) return false
      if (String(r.channel || '') === 'Shopify') return false
      if (!passSellerCentreRow(r, filterPesanan)) return false
      return true
    })
  }

  function applyFiltersPrev(arr) {
    if (!prevRange) return []
    return arr.filter(r => {
      if (!r.tanggal) return false
      if (r.tanggal < prevRange.start || r.tanggal > prevRange.end) return false
      if (filterBrand && r.brand !== filterBrand) return false
      if (filterChannel && r.channel !== filterChannel) return false
      if (String(r.channel || '') === 'Shopify') return false
      if (!passSellerCentreRow(r, filterPesanan)) return false
      return true
    })
  }

  function applyLiveFilters(arr, start, end) {
    return arr.filter(r => {
      if (!isKilapHostSession(r)) return false
      if (!r.tanggal) return false
      if (start && end) {
        if (r.tanggal < start || r.tanggal > end) return false
      } else {
        if (!r.tanggal.startsWith(bulanTampil)) return false
      }
      return true
    })
  }

  function applyLiveFiltersPrev(arr) {
    if (!prevRange) return []
    return arr.filter(r =>
      isKilapHostSession(r)
      && r.tanggal && r.tanggal >= prevRange.start && r.tanggal <= prevRange.end
    )
  }

  const filtered     = applyFilters(allData, filterStart, filterEnd)
  const filteredPrev = applyFiltersPrev(allData)
  const liveFiltered = applyLiveFilters(allLive, filterStart, filterEnd)
  const livePrev     = applyLiveFiltersPrev(allLive)
  const visitorRows  = withLockedPengunjung(
    visitorSourceRows(allData, { brand: filterBrand, channel: filterChannel }),
    scLockDays
  )

  const visitorRange = activeRange
  const prevVisitorRange = prevRange

  // ─── Kalkulasi metrik (total sesuai filter aktif) ─────────
  const totalGmv       = sum(filtered, 'omzet')
  const prevGmv        = sum(filteredPrev, 'omzet')
  const omzetAds       = sum(filtered, 'omzet_ads')
  const prevOmzetAds   = sum(filteredPrev, 'omzet_ads')
  const gmvAffiliate   = sum(filtered, 'omzet_affiliate')
  const prevGmvAff     = sum(filteredPrev, 'omzet_affiliate')
  const biayaAffiliate = sum(filtered, 'biaya_affiliate')
  const prevBiayaAff   = sum(filteredPrev, 'biaya_affiliate')
  const pesananAffiliate = sum(filtered, 'pesanan_affiliate')
  const prevPesananAff = sum(filteredPrev, 'pesanan_affiliate')
  const roiAffiliate   = biayaAffiliate > 0 ? gmvAffiliate / biayaAffiliate : 0
  const prevRoiAff     = prevBiayaAff > 0 ? prevGmvAff / prevBiayaAff : 0
  const visitorPeriod  = visitorRange.start === visitorRange.end
    ? null
    : resolvePengunjungPeriode(visitorRange.start, visitorRange.end)
  const totalVisitor   = uniquePengunjungPeriode(
    visitorRange.start, visitorRange.end, visitorRows
  )
  const prevVisitor    = prevVisitorRange
    ? uniquePengunjungPeriode(prevVisitorRange.start, prevVisitorRange.end, visitorRows)
    : null
  const pesananMasuk   = sum(filtered, 'pesanan_masuk')
  const prevPesanan    = sum(filteredPrev, 'pesanan_masuk')
  const pesananBatal   = sum(filtered, 'pesanan_batal')
  const prevPesananBatal = sum(filteredPrev, 'pesanan_batal')
  const omzetBatal     = filtered.reduce((total, row) => total + omzetBatalOf(row, filterPesanan), 0)
  const prevOmzetBatal = filteredPrev.reduce((total, row) => total + omzetBatalOf(row, filterPesanan), 0)
  const gagalPickup    = sum(filtered, 'jumlah_gagal_pickup')
  const visitorOrders  = visitorPeriod
    ? sum(
        filtered.filter((row) =>
          row.tanggal >= visitorPeriod.dateStart && row.tanggal <= visitorPeriod.dateEnd
        ),
        'pesanan_masuk'
      )
    : pesananMasuk

  // Dari livestream
  const gmvLive        = sum(liveFiltered, 'gmv')
  const prevGmvLive    = sum(livePrev, 'gmv')

  const visitorCvr     = totalVisitor > 0 ? visitorOrders/totalVisitor*100 : 0
  const prevCvr        = prevVisitor > 0
    ? prevPesanan/prevVisitor*100 : 0
  const aovOrder       = pesananMasuk > 0 ? totalGmv/pesananMasuk : 0
  const prevAov        = prevPesanan > 0 ? prevGmv/prevPesanan : 0
  const cancelRate     = pesananMasuk > 0 ? pesananBatal/pesananMasuk*100 : 0
  const prevCancelRate = prevPesanan > 0 ? prevPesananBatal/prevPesanan*100 : 0
  const failPickupRate = pesananMasuk > 0 ? gagalPickup/pesananMasuk*100 : 0

  // Growth
  const gGmv     = growthPct(totalGmv, prevGmv)
  const gOmzetAds = growthPct(omzetAds, prevOmzetAds)
  const gGmvAff  = growthPct(gmvAffiliate, prevGmvAff)
  const gBiayaAff = growthPct(biayaAffiliate, prevBiayaAff)
  const gPesananAff = growthPct(pesananAffiliate, prevPesananAff)
  const gRoiAff  = growthPct(roiAffiliate, prevRoiAff)
  const gGmvLive = growthPct(gmvLive, prevGmvLive)
  const visitorPeriodFull = Boolean(
    visitorPeriod && isFullCalendarMonth(visitorPeriod.dateStart, visitorPeriod.dateEnd)
  )
  const gVisitor = visitorPeriodFull && prevVisitor > 0
    ? growthPct(totalVisitor, prevVisitor)
    : undefined
  const gCvr     = visitorPeriodFull && prevVisitor > 0
    ? growthPct(visitorCvr, prevCvr)
    : undefined
  const gAov     = growthPct(aovOrder, prevAov)
  const gOmzetBatal = growthPct(omzetBatal, prevOmzetBatal)
  const gCancelRate = growthPct(cancelRate, prevCancelRate)

  const grafikData = [...filtered]
    .sort((a, b) => String(a.tanggal || '').localeCompare(String(b.tanggal || '')))
    .map(r => ({
      label: String(r.tanggal || '').slice(5),
      omzet: Number(r.omzet) || 0,
      pesanan_masuk: Number(r.pesanan_masuk) || 0,
    }))

  const visibleRows = rowLimit === 'all'
    ? filtered
    : filtered.slice(0, Number(rowLimit) || 100)

  const hasSalesData = allData.length > 0

  const fmtAxis = v => {
    if (v >= 1000000000) return (v/1000000000).toFixed(1)+'M'
    if (v >= 1000000) return (v/1000000).toFixed(0)+'jt'
    if (v >= 1000) return (v/1000).toFixed(0)+'rb'
    return v
  }

  // ─── Label periode ────────────────────────────────────────
  const periodeLabel = filterStart && filterEnd
    ? `${filterStart} s/d ${filterEnd}`
    : bulanTampil === bulanIni
      ? `Bulan ini (${bulanIni})`
      : `Data terakhir (${bulanTampil})`

  const compareLabel = prevRange
    ? `${prevRange.start} s/d ${prevRange.end}`
    : ''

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
  const aiPeriodeLabel = aiDateStart === aiDateEnd
    ? `${HARI_ID[weekdayMon0(aiDateStart)]} ${aiDateStart}`
    : `${aiDateStart} s/d ${aiDateEnd} (${aiDayCount} hari)`

  function applyAiDates(start, end) {
    setAiStart(start)
    setAiEnd(end)
    setAiText('')
    setAiError('')
  }

  function passAiRow(row) {
    if (!row.tanggal) return false
    if (filterBrand && row.brand !== filterBrand) return false
    if (filterChannel && row.channel !== filterChannel) return false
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
    const liveRows = allLive.filter(
      (row) => isKilapHostSession(row) && row.tanggal && row.tanggal >= start && row.tanggal <= end
    )
    const livePrevRows = prev
      ? allLive.filter(
          (row) => isKilapHostSession(row) && row.tanggal && row.tanggal >= prevStart && row.tanggal <= prevEnd
        )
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
    const ads = sum(dailySorted, 'omzet_ads')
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
    const hasOct9 = dailySorted.some((row) => row.tanggal === '2026-10-09')
    const spanNote = dayCount === 1
      ? 'Ini analisis 1 hari. Bandingkan dengan hari sebelumnya di blok pembanding.'
      : dayCount <= 7
        ? 'Ini rentang sekitar 1 minggu. Bahas tiap hari yang menonjol, jangan rata-rata saja.'
        : 'Ini rentang multi-hari. Ringkas tren, lalu sebut hari terkuat dan terlemah.'

    const prompt = `Kamu adalah analis marketplace e-commerce Shopee.
Analisis dalam Bahasa Indonesia. Gunakan **bold** untuk angka penting. Jangan pakai heading markdown #.
Pakai HANYA angka di bawah. Jangan mengarang iklan/voucher/stok jika kolomnya 0 atau tidak ada.
Omzet Shopee (kolom omzet) terpisah dari GMV livestream.
${spanNote}

Periode analisis (custom): ${aiPeriodeLabel}
Filter Brand: ${filterBrand || 'Semua'}
Filter Channel: ${filterChannel || 'Semua'}
Pembanding bulan kalender sebelumnya: ${prevStart} s/d ${prevEnd}

Ringkasan periode analisis:
- GMV Shopee: ${fmtRp(omzet)} (${growthPct(omzet, prevOmzet).toFixed(1)}% vs pembanding)
- Pesanan: ${fmt(pesanan)} (pembanding ${fmt(prevPesanan)})
- Omzet Ads: ${fmtRp(ads)}
- GMV Affiliate: ${fmtRp(affiliate)}
- GMV Livestream: ${fmtRp(liveGmv)} (pembanding ${fmtRp(prevLive)})
- Visitor unik periode: ${visitorUnik == null ? 'tidak tersedia' : fmt(visitorUnik)}
- Visitor CVR: ${visitorUnik > 0 ? fmtPct(visitorCvrAi.toFixed(2)) : '—'}
- AOV: ${fmtRp(aov.toFixed(0))}
- Cancel Rate: ${fmtPct(cancel.toFixed(2))}
- Penjualan dibatalkan: ${fmtRp(dailySorted.reduce((total, row) => total + omzetBatalOf(row, filterPesanan), 0))}
- Hari terkuat: ${bestDay ? `${bestDay.tanggal} (${fmtRp(bestDay.omzet)})` : '-'}
- Hari terlemah: ${worstDay ? `${worstDay.tanggal} (${fmtRp(worstDay.omzet)})` : '-'}

Data harian di periode analisis: tanggal, hari, omzet, pesanan, batal, omzet_batal, visitor, cvr%, aov, omzet_ads, omzet_affiliate, gmv_live, sesi_live
${['tanggal','hari','omzet','pesanan','batal','omzet_batal','visitor','cvr','aov','omzet_ads','omzet_affiliate','gmv_live','sesi_live'].join('\t')}
${dailyLines.join('\n')}

${hasOct9 ? 'FOKUS TAMBAHAN: jelaskan penurunan omzet 2026-10-09 vs 8 Okt dan vs 7 Okt jika tanggal itu masuk periode. Jika 7 Okt terlihat seperti hari campaign (pesanan tinggi, AOV rendah), sebutkan sebagai normalisasi pasca-promo, bukan kerusakan toko.' : dropFocus ? `FOKUS TAMBAHAN: jelaskan penurunan omzet terbesar: ${dropFocus}.` : ''}

Berikan: 1) Ringkasan periode yang dipilih 2) Penyebab paling mungkin dari angka di atas 3) Rekomendasi singkat`

    try {
      const res = await fetch('/api/ai-analysis', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt }),
      })
      const json = await res.json()
      if (json.error) throw new Error(json.error)
      setAiText(json.text)
    } catch (err) {
      setAiError('Gagal memuat analisis AI: ' + err.message)
    }
    setAiLoading(false)
  }

  // ─── Tanggal ──────────────────────────────────────────────
  const tglLabel = new Date().toLocaleDateString('id-ID', {
    weekday:'long', year:'numeric', month:'long', day:'numeric'
  })

  return (
    <div style={{ maxWidth:1200, margin:'0 auto', fontFamily:'sans-serif' }}>

      {/* ── HEADER ── */}
      <div style={{ display:'flex', justifyContent:'space-between',
        alignItems:'center', marginBottom:20, flexWrap:'wrap', gap:10 }}>
        <div>
          <p style={{ margin:0, fontSize:20, fontWeight:700, color:'#1A1A1A' }}>
            Dashboard Utama
          </p>
          <p style={{ margin:0, fontSize:12, color:'#999' }}>📅 {tglLabel}</p>
        </div>
        <div style={{ display:'flex', gap:8, flexWrap:'wrap' }}>
          <button onClick={handleSyncShopee} disabled={syncLoading}
            style={{
              padding:'8px 18px', borderRadius:8, fontSize:13, fontWeight:600,
              cursor: syncLoading ? 'default' : 'pointer', border:'1.5px solid #EE4D2D',
              background: syncLoading ? '#FFD4B8' : '#FFF0E6', color:'#993C1D',
              display:'flex', alignItems:'center', gap:6,
            }}>
            {syncLoading ? 'Mensinkronkan...' : '🔄 Sync Shopee Sales'}
          </button>
        </div>
      </div>

      {syncMsg && (
        <div style={{
          marginBottom:16, padding:'10px 14px', borderRadius:8, fontSize:13,
          background: syncMsg.startsWith('✅') ? '#DCFCE7' : '#FEE2E2',
          color: syncMsg.startsWith('✅') ? '#166534' : '#991B1B',
          border: syncMsg.startsWith('✅') ? '1px solid #BBF7D0' : '1px solid #FECACA',
        }}>
          {syncMsg}
        </div>
      )}

      {/* ── FILTER BAR ── */}
      <div style={{ background:'#fff', border:'1px solid #FFE0CC',
        borderRadius:12, padding:'14px 18px', marginBottom:20,
        display:'flex', alignItems:'center', gap:10, flexWrap:'wrap',
        boxShadow:'0 1px 4px rgba(255,100,0,0.06)' }}>

        {/* Filter Periode */}
        <span style={{ fontSize:12, color:'#FF8C00', fontWeight:600,
          whiteSpace:'nowrap' }}>Periode:</span>
        <input type="date" value={filterStart}
          onChange={e => setFilterStart(e.target.value)}
          style={{ padding:'6px 10px', borderRadius:8,
            border:'1px solid #FFD4B8', fontSize:12, color:'#1A1A1A',
            background:'#fff', outline:'none' }} />
        <span style={{ fontSize:12, color:'#ccc' }}>—</span>
        <input type="date" value={filterEnd}
          onChange={e => setFilterEnd(e.target.value)}
          style={{ padding:'6px 10px', borderRadius:8,
            border:'1px solid #FFD4B8', fontSize:12, color:'#1A1A1A',
            background:'#fff', outline:'none' }} />

        {/* Filter Brand */}
        <span style={{ fontSize:12, color:'#FF8C00', fontWeight:600,
          whiteSpace:'nowrap', marginLeft:8 }}>Brand:</span>
        <select value={filterBrand}
          onChange={e => setFilterBrand(e.target.value)}
          style={{ padding:'6px 10px', borderRadius:8,
            border:'1px solid #FFD4B8', fontSize:12, color:'#1A1A1A',
            background:'#fff', outline:'none' }}>
          <option value="">Semua Brand</option>
          {brandOptions.map(b => (
            <option key={b} value={b}>{b}</option>
          ))}
        </select>

        {/* Filter Channel */}
        <span style={{ fontSize:12, color:'#FF8C00', fontWeight:600,
          whiteSpace:'nowrap' }}>Channel:</span>
        <select value={filterChannel}
          onChange={e => setFilterChannel(e.target.value)}
          style={{ padding:'6px 10px', borderRadius:8,
            border:'1px solid #FFD4B8', fontSize:12, color:'#1A1A1A',
            background:'#fff', outline:'none' }}>
          <option value="">Semua Channel</option>
          {channelOptions.map(c => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>

        <span style={{ fontSize:12, color:'#FF8C00', fontWeight:600,
          whiteSpace:'nowrap' }}>Pesanan:</span>
        <select value={filterPesanan}
          onChange={e => setFilterPesanan(e.target.value)}
          style={{ padding:'6px 10px', borderRadius:8,
            border:'1px solid #FFD4B8', fontSize:12, color:'#1A1A1A',
            background:'#fff', outline:'none' }}>
          {SELLER_CENTRE_ORDER_FILTERS.map((item) => (
            <option key={item.id} value={item.id}>{item.label}</option>
          ))}
        </select>

        {/* Reset */}
        {(filterStart || filterEnd || filterBrand || filterChannel || filterPesanan !== DEFAULT_SELLER_CENTRE_FILTER) && (
          <button onClick={() => {
            setFilterStart(''); setFilterEnd('')
            setFilterBrand(''); setFilterChannel('')
            setFilterPesanan(DEFAULT_SELLER_CENTRE_FILTER)
          }}
            style={{ padding:'6px 12px', borderRadius:8, fontSize:12,
              border:'1px solid #FFE0CC', background:'#FFF3ED',
              color:'#FF6B35', cursor:'pointer', whiteSpace:'nowrap' }}>
            ✕ Reset semua
          </button>
        )}

        {/* Label periode aktif */}
        <span style={{ fontSize:11, color:'#FFB899',
          whiteSpace:'nowrap', marginLeft:'auto' }}>
          {periodeLabel} · vs {compareLabel}
        </span>
      </div>

      {loading ? (
        <div style={{ textAlign:'center', padding:'60px 0' }}>
          <div style={{
            width:40, height:40, borderRadius:'50%',
            border:'3px solid #FFE0CC', borderTop:'3px solid #FF6B35',
            animation:'spin 1s linear infinite', margin:'0 auto 12px',
          }} />
          <p style={{ color:'#999' }}>Memuat data...</p>
          <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
        </div>
      ) : error ? (
        <div style={{
          textAlign:'center', padding:'48px 20px',
          background:'#FEF2F2', border:'1px solid #FECACA', borderRadius:12,
        }}>
          <p style={{ margin:'0 0 8px', fontSize:16, fontWeight:600, color:'#991B1B' }}>
            Gagal memuat dashboard
          </p>
          <p style={{ margin:'0 0 16px', fontSize:13, color:'#B91C1C' }}>
            {error}
          </p>
          <button onClick={fetchAll}
            style={{
              padding:'10px 20px', borderRadius:8, fontSize:13, fontWeight:600,
              cursor:'pointer', border:'none',
              background:'linear-gradient(135deg,#FF6B35,#FF8C00)', color:'#fff',
            }}>
            Coba lagi
          </button>
        </div>
      ) : !hasSalesData ? (
        <div style={{
          textAlign:'center', padding:'64px 20px',
          background:'#fff', border:'1px dashed #FFD4B8', borderRadius:12,
        }}>
          <p style={{ margin:'0 0 8px', fontSize:16, fontWeight:600, color:'#1A1A1A' }}>
            No sales data yet.
          </p>
          <p style={{ margin:'0 0 16px', fontSize:13, color:'#999' }}>
            Klik &quot;Sync Shopee Sales&quot; untuk menarik data penjualan dari Shopee API.
          </p>
          <button onClick={handleSyncShopee} disabled={syncLoading}
            style={{
              padding:'10px 20px', borderRadius:8, fontSize:13, fontWeight:600,
              cursor: syncLoading ? 'default' : 'pointer', border:'none',
              background:'linear-gradient(135deg,#FF6B35,#FF8C00)', color:'#fff',
            }}>
            {syncLoading ? 'Mensinkronkan...' : '🔄 Sync Shopee Sales'}
          </button>
        </div>
      ) : (
        <>
          {/* ── INFO JUMLAH DATA ── */}
          <div style={{ display:'flex', gap:12, marginBottom:16,
            fontSize:12, color:'#999', flexWrap:'wrap' }}>
            <span>📊 {filtered.length} baris dari penjualan_harian</span>
            {filterBrand && <span>· Brand: <b style={{color:'#FF6B35'}}>{filterBrand}</b></span>}
            {filterChannel && <span>· Channel: <b style={{color:'#FF6B35'}}>{filterChannel}</b></span>}
          </div>

          {/* ── SUMMARY CARDS ── */}
          <div style={{ display:'grid',
            gridTemplateColumns:'repeat(auto-fit, minmax(200px,1fr))',
            gap:14, marginBottom:24 }}>

            <MetricCard label="GMV"
              value={fmtRp(totalGmv)}
              growth={gGmv}
              sub={`Total periode filter · ${fmt(filtered.length)} hari`}
              highlight />

            <MetricCard label="Omzet Ads"
              value={fmtRp(omzetAds)} growth={gOmzetAds}
              sub="penjualan_harian · kolom omzet_ads" />

            <MetricCard label="Penjualan Affiliate"
              value={fmtRp(gmvAffiliate)} growth={gGmvAff}
              sub="AMS · sales" />

            <MetricCard label="Estimasi Komisi"
              value={fmtRp(biayaAffiliate)} growth={gBiayaAff}
              sub="AMS · est. commission" />

            <MetricCard label="Pesanan Affiliate"
              value={fmt(pesananAffiliate)} growth={gPesananAff}
              sub="AMS · orders" />

            <MetricCard label="ROI Affiliate"
              value={fmtX(roiAffiliate)} growth={gRoiAff}
              sub="sales ÷ estimasi komisi" />

            <MetricCard label="GMV Livestream"
              value={fmtRp(gmvLive)} growth={gGmvLive}
              sub={`tabel livestream · ${liveFiltered.length} sesi`} />

            <MetricCard label="Visitor"
              value={totalVisitor == null ? '—' : fmt(totalVisitor)}
              growth={gVisitor}
              sub={totalVisitor == null
                ? 'unik periode Seller Centre · isi shop-stats bulan ini'
                : visitorRange.start === visitorRange.end
                  ? 'pengunjung unik harian · Seller Centre'
                  : visitorPeriod && visitorPeriod.dateEnd !== visitorRange.end
                    ? `pengunjung unik ${visitorPeriod.dateStart.slice(8)}–${visitorPeriod.dateEnd.slice(8)} ${visitorPeriod.dateEnd.slice(5, 7)} · Seller Centre`
                    : 'pengunjung unik periode · Seller Centre'} />

            <MetricCard label="Visitor CVR"
              value={totalVisitor > 0 ? fmtPct(visitorCvr.toFixed(2)) : '—'}
              growth={gCvr}
              sub={totalVisitor > 0
                ? `${fmt(visitorOrders)} pesanan ÷ ${fmt(totalVisitor)} pengunjung unik`
                : 'butuh pengunjung unik periode'} />

            <MetricCard label="AOV Order"
              value={fmtRp(aovOrder.toFixed(0))}
              growth={gAov}
              sub={`Total omzet ÷ ${fmt(pesananMasuk)} pesanan`} />

            <MetricCard label="Cancel Rate"
              value={fmtPct(cancelRate.toFixed(2))}
              growth={gCancelRate}
              lowerIsBetter
              warning={cancelRate > 5}
              sub={`${fmt(pesananBatal)} batal ÷ ${fmt(pesananMasuk)} pesanan`} />

            <MetricCard label="Penjualan Dibatalkan"
              value={fmtRp(omzetBatal)}
              growth={gOmzetBatal}
              lowerIsBetter
              warning={omzetBatal > 0}
              sub="Omzet dari pesanan yang batal · vs periode filter sebelumnya" />

            <MetricCard label="Fail to Pick Up Rate"
              value={fmtPct(failPickupRate.toFixed(2))}
              warning={failPickupRate > 2}
              sub={`${fmt(gagalPickup)} gagal ÷ ${fmt(pesananMasuk)} pesanan`} />

          </div>

          {/* ── AI ANALYSIS ── */}
          <div style={{ background:'#fff', border:'1px solid #FFE0CC',
            borderRadius:12, padding:20, marginBottom:24,
            boxShadow:'0 2px 8px rgba(255,100,0,0.06)' }}>
            <div style={{ display:'flex', justifyContent:'space-between',
              alignItems:'center', marginBottom:12, flexWrap:'wrap', gap:10 }}>
              <div style={{ display:'flex', alignItems:'center', gap:10 }}>
                <div style={{ width:32, height:32, borderRadius:8,
                  background:'linear-gradient(135deg,#FF6B35,#FF8C00)',
                  display:'flex', alignItems:'center',
                  justifyContent:'center', fontSize:16 }}>✦</div>
                <div>
                  <p style={{ margin:0, fontWeight:700, fontSize:14,
                    color:'#1A1A1A' }}>Ringkasan AI</p>
                  <p style={{ margin:0, fontSize:11, color:'#999' }}>
                    Tanggal analisis bisa dipilih sendiri · {aiPeriodeLabel}
                    {filterBrand ? ` · ${filterBrand}` : ''}
                    {filterChannel ? ` · ${filterChannel}` : ''}
                  </p>
                </div>
              </div>
              <button onClick={generateAI} disabled={aiLoading}
                style={{ padding:'8px 18px', borderRadius:8, fontSize:13,
                  fontWeight:600, border:'none',
                  background: aiLoading ? '#FFE0CC'
                    : 'linear-gradient(135deg,#FF6B35,#FF8C00)',
                  color: aiLoading ? '#FFB899' : '#fff',
                  cursor: aiLoading ? 'default' : 'pointer' }}>
                {aiLoading ? '⏳ Menganalisis...' : '✦ Generate Analisis'}
              </button>
            </div>

            <div style={{ display:'flex', alignItems:'center', gap:8,
              flexWrap:'wrap', marginBottom:12 }}>
              <span style={{ fontSize:12, color:'#FF8C00', fontWeight:600 }}>
                Tanggal ringkasan:
              </span>
              <input type="date" value={aiDateStart} min="2026-01-01" max={todayStr}
                onChange={e => applyAiDates(e.target.value, aiDateEnd || e.target.value)}
                style={{ padding:'6px 10px', borderRadius:8,
                  border:'1px solid #FFD4B8', fontSize:12, color:'#1A1A1A',
                  background:'#fff', outline:'none' }} />
              <span style={{ fontSize:12, color:'#ccc' }}>—</span>
              <input type="date" value={aiDateEnd} min="2026-01-01" max={todayStr}
                onChange={e => applyAiDates(aiDateStart || e.target.value, e.target.value)}
                style={{ padding:'6px 10px', borderRadius:8,
                  border:'1px solid #FFD4B8', fontSize:12, color:'#1A1A1A',
                  background:'#fff', outline:'none' }} />
            </div>
            <div style={{ display:'flex', gap:6, flexWrap:'wrap', marginBottom:14 }}>
              {aiPresets.map((preset) => {
                const active = activeAiPreset === preset.id
                return (
                  <button key={preset.id} type="button"
                    onClick={() => applyAiDates(preset.start, preset.end)}
                    style={{
                      padding:'5px 10px', borderRadius:20, fontSize:11, fontWeight:600,
                      cursor:'pointer',
                      border: active ? '1px solid #FF6B35' : '1px solid #FFD4B8',
                      background: active ? '#FF6B35' : '#FFF8F5',
                      color: active ? '#fff' : '#993C1D',
                    }}>
                    {preset.label}
                  </button>
                )
              })}
            </div>

            {aiError && (
              <p style={{ color:'#DC2626', fontSize:13 }}>{aiError}</p>
            )}

            {!aiText && !aiLoading && (
              <div style={{ textAlign:'center', padding:'28px 0',
                border:'1px dashed #FFD4B8', borderRadius:10,
                background:'#FFF8F5' }}>
                <p style={{ fontSize:13, color:'#999', margin:0 }}>
                  Pilih tanggal (satu hari, satu minggu, atau rentang bebas), lalu klik &quot;Generate Analisis&quot;
                </p>
              </div>
            )}

            {aiText && (
              <div style={{ fontSize:14, lineHeight:1.7, color:'#374151',
                background:'#FFF8F5', borderRadius:10,
                padding:'16px 20px', border:'1px solid #FFE0CC' }}
                dangerouslySetInnerHTML={{
                  __html: aiText
                    .replace(/\*\*(.*?)\*\*/g,
                      '<strong style="color:#FF6B35">$1</strong>')
                    .replace(/\n\n/g,
                      '</p><p style="margin:0 0 10px">')
                    .replace(/\n/g, '<br/>')
                    .replace(/^/,
                      '<p style="margin:0 0 10px">')
                    .replace(/$/, '</p>')
                }}
              />
            )}
          </div>

          {/* ── GRAFIK HARIAN ── */}
          {grafikData.length > 0 && (
            <div style={{ background:'#fff', border:'1px solid #FFE0CC',
              borderRadius:12, padding:20, marginBottom:24,
              boxShadow:'0 2px 8px rgba(255,100,0,0.06)' }}>
              <p style={{ margin:'0 0 4px', fontWeight:700,
                fontSize:14, color:'#1A1A1A' }}>
                Tren GMV Harian
              </p>
              <p style={{ margin:'0 0 16px', fontSize:12, color:'#999' }}>
                {periodeLabel} · penjualan_harian
              </p>
              <ResponsiveContainer width="100%" height={260}>
                <LineChart data={grafikData}
                  margin={{ top:5, right:10, left:10, bottom:5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#FFF3ED" />
                  <XAxis dataKey="label"
                    tick={{ fontSize:11, fill:'#999' }}
                    tickLine={false}
                    axisLine={{ stroke:'#FFE0CC' }} />
                  <YAxis tickFormatter={fmtAxis}
                    tick={{ fontSize:11, fill:'#999' }}
                    tickLine={false} axisLine={false} width={65} />
                  <Tooltip
                    formatter={v => ['Rp '+Number(v).toLocaleString('id-ID'),'GMV']}
                    labelFormatter={l => 'Tanggal: '+l}
                    contentStyle={{ fontSize:12, borderRadius:8,
                      border:'1px solid #FFE0CC' }} />
                  <Line type="monotone" dataKey="omzet"
                    stroke="#FF6B35" strokeWidth={2.5}
                    dot={{ r:3, fill:'#FF6B35', strokeWidth:0 }}
                    activeDot={{ r:5 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}

          {/* ── TABEL DATA TERBARU ── */}
          <div style={{ background:'#fff', border:'1px solid #FFE0CC',
            borderRadius:12, padding:20,
            boxShadow:'0 1px 4px rgba(255,100,0,0.06)' }}>
            <div style={{ display:'flex', justifyContent:'space-between',
              alignItems:'center', marginBottom:16, gap:12, flexWrap:'wrap' }}>
              <p style={{ margin:0, fontWeight:700,
                fontSize:14, color:'#1A1A1A' }}>
                Detail Data Penjualan ({filtered.length} baris)
              </p>
              <label style={{ display:'flex', alignItems:'center', gap:8,
                fontSize:12, color:'#666' }}>
                Tampilkan
                <select value={rowLimit}
                  onChange={e => setRowLimit(e.target.value)}
                  style={{ padding:'6px 10px', borderRadius:8,
                    border:'1px solid #FFD4B8', fontSize:12, color:'#1A1A1A',
                    background:'#fff', outline:'none' }}>
                  <option value="20">20 baris</option>
                  <option value="50">50 baris</option>
                  <option value="100">100 baris</option>
                  <option value="all">Tampilkan seluruh baris</option>
                </select>
              </label>
            </div>
            {filtered.length === 0 ? (
              <p style={{ color:'#999', fontSize:13 }}>
                No sales data yet.
              </p>
            ) : (
              <div style={{ overflowX:'auto' }}>
                <table style={{ width:'100%', borderCollapse:'collapse',
                  fontSize:12 }}>
                  <thead>
                    <tr style={{ background:'#FFF3ED' }}>
                      {['Tanggal','Brand','Channel','GMV','Visitor',
                        'Pesanan','Cancel Rate','Penjualan Dibatalkan','AOV','CVR',
                        'Penjualan Affiliate','Omzet Ads'].map(h => (
                        <th key={h} style={{ padding:'8px 10px',
                          color:'#FF6B35', fontWeight:500, fontSize:11,
                          whiteSpace:'nowrap',
                          textAlign: h==='Tanggal'||h==='Brand'||h==='Channel'
                            ? 'left' : 'right',
                          borderBottom:'1px solid #FFE0CC' }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {visibleRows.map(row => (
                      <tr key={row.id}
                        style={{ borderBottom:'0.5px solid #FFF3ED' }}>
                        <td style={{ padding:'7px 10px', color:'#666',
                          whiteSpace:'nowrap' }}>{row.tanggal}</td>
                        <td style={{ padding:'7px 10px', color:'#1A1A1A',
                          fontWeight:500 }}>{row.brand || '-'}</td>
                        <td style={{ padding:'7px 10px' }}>
                          <span style={{ fontSize:11, padding:'2px 8px',
                            borderRadius:20, fontWeight:500,
                            background: row.channel==='Shopee' ? '#FFF0E6'
                              : row.channel==='Tiktok'||row.channel==='TikTok'
                                ? '#F0F0FF'
                              : row.channel==='Tokopedia' ? '#E6FBF0'
                              : row.channel==='Shopify' ? '#F3F8E8'
                              : '#F3F4F6',
                            color: row.channel==='Shopee' ? '#993C1D'
                              : row.channel==='Tiktok'||row.channel==='TikTok'
                                ? '#3C3489'
                              : row.channel==='Tokopedia' ? '#0C5C2E'
                              : row.channel==='Shopify' ? '#3D5A1F'
                              : '#374151',
                          }}>{row.channel}</span>
                        </td>
                        <td style={{ padding:'7px 10px', textAlign:'right',
                          fontWeight:600, color:'#1A1A1A', whiteSpace:'nowrap' }}>
                          {fmtRp(row.omzet)}</td>
                        <td style={{ padding:'7px 10px', textAlign:'right',
                          color:'#666' }}>{fmt(pengunjungTokoOf(row.tanggal, visitorRows, scLockDays))}</td>
                        <td style={{ padding:'7px 10px', textAlign:'right',
                          color:'#666' }}>{fmt(row.pesanan_masuk)}</td>
                        <td style={{ padding:'7px 10px', textAlign:'right',
                          color: Number(row.cancel_rate)>5 ? '#DC2626':'#666' }}>
                          {fmtPct(Number(row.cancel_rate||0).toFixed(2))}</td>
                        <td style={{ padding:'7px 10px', textAlign:'right',
                          color: omzetBatalOf(row, filterPesanan) > 0 ? '#DC2626' : '#666',
                          whiteSpace:'nowrap' }}>
                          {fmtRp(omzetBatalOf(row, filterPesanan))}</td>
                        <td style={{ padding:'7px 10px', textAlign:'right',
                          color:'#666', whiteSpace:'nowrap' }}>
                          {fmtRp(row.aov_order)}</td>
                        <td style={{ padding:'7px 10px', textAlign:'right',
                          color:'#666' }}>
                          {fmtPct((() => {
                            const vis = pengunjungTokoOf(row.tanggal, visitorRows, scLockDays)
                            const orders = Number(row.pesanan_masuk) || 0
                            return vis > 0 ? (orders / vis * 100).toFixed(2) : Number(row.visitor_cvr || 0).toFixed(2)
                          })())}</td>
                        <td style={{ padding:'7px 10px', textAlign:'right',
                          color:'#166534', whiteSpace:'nowrap' }}>
                          {fmtRp(row.omzet_affiliate)}</td>
                        <td style={{ padding:'7px 10px', textAlign:'right',
                          color:'#666', whiteSpace:'nowrap' }}>
                          {fmtRp(row.omzet_ads)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {visibleRows.length < filtered.length && (
                  <p style={{ margin:'10px 0 0', fontSize:12,
                    color:'#999', textAlign:'center' }}>
                    Menampilkan {visibleRows.length} dari {filtered.length} baris
                  </p>
                )}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  )
}