'use client'
import { useEffect, useState } from 'react'
import scDailyLock from '../../data/sc-daily-lock.json'
import { fetchPenjualanHarian, peekPenjualanHarian } from '../../lib/penjualanHarianQuery'
import {
  lastDayOfMonth,
  isFullCalendarMonth,
  previousComparisonRange,
  rangeDayCount,
  findPengunjungPeriode,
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
import ExportButtons, { SUMMARY_COLUMNS, summaryRow } from '../../components/ExportButtons'
import AmsAiPanel from '../affiliate/AmsAiPanel'
import { reportAnalysisFormat } from '../../lib/ai/reportFormat'
import MarketplaceNav from './MarketplaceNav'
import TiktokTopProducts from './TiktokTopProducts'
import { DataReveal, FilterBar, FilterLabel, KpiStage, LoadingState, SectionCard, tdStyle, thStyle, ui } from '../../components/ui'
import {
  clearDashboardDates,
  clampDateRange,
  readDashboardDates,
  readDashboardDatesFromUrl,
  writeDashboardDates,
} from '../../lib/dashboard/dateFilter'
import { cachedFetchJson } from '../../lib/clientQueryCache'
import { useUndo } from '../../components/undo-toast'

const fmtRp  = n => 'Rp ' + (Number(n)||0).toLocaleString('id-ID')
const fmt    = n => (Number(n)||0).toLocaleString('id-ID')
const fmtPct = n => (Number(n)||0).toFixed(2) + '%'
const sum    = (arr, f) => arr.reduce((a, b) => a + (Number(b[f]) || 0), 0)
const growthPct = (curr, prev) => prev > 0 ? ((curr - prev) / prev * 100) : 0
const scLockDays = scDailyLock?.days || {}

function fmtDateId(iso) {
  if (!iso) return ''
  return new Date(`${iso}T12:00:00+07:00`).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  })
}

function isShopifyRow(row) {
  return String(row?.channel || '') === 'Shopify' || String(row?.source || '') === 'shopify_api'
}

function sameMarketplaceChannel(rowChannel, locked) {
  return String(rowChannel || '').toLowerCase().replace(/\s+/g, '')
    === String(locked || '').toLowerCase().replace(/\s+/g, '')
}

function omzetBatalOf(row, filterId = DEFAULT_SELLER_CENTRE_FILTER) {
  if (filterId === 'siap_dikirim') {
    const locked = scLockDays[row?.tanggal]
    if (locked && locked.omzet_batal != null) return Number(locked.omzet_batal) || 0
  }
  return Number(row?.omzet_batal) || 0
}

function todayWib() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' })
}

function addIsoDays(iso, days) {
  const date = new Date(`${iso}T12:00:00+07:00`)
  date.setDate(date.getDate() + days)
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(date)
}

function applyMarketplaceFilter(rows, lockedChannel) {
  return (rows || []).filter((row) => (
    !isShopifyRow(row)
    && (!lockedChannel || sameMarketplaceChannel(row.channel, lockedChannel))
  ))
}

export default function AnalyticsBoard({ lockedChannel = 'Shopee', refreshKey = 0 }) {
  const [allData, setAllData] = useState(() => applyMarketplaceFilter(peekPenjualanHarian(), lockedChannel))
  const [loading, setLoading] = useState(() => !peekPenjualanHarian())
  const [error, setError] = useState('')
  const [retryTick, setRetryTick] = useState(0)
  const [filterStart, setFilterStart] = useState('')
  const [filterEnd, setFilterEnd] = useState('')
  const [filterBrand, setFilterBrand] = useState('')
  const [filterPesanan, setFilterPesanan] = useState(DEFAULT_SELLER_CENTRE_FILTER)
  const [rowLimit, setRowLimit] = useState('100')
  const [shopMetrics, setShopMetrics] = useState(null)
  const [prevShopMetrics, setPrevShopMetrics] = useState(null)
  const { push: pushUndo } = useUndo()

  useEffect(() => {
    const stored = readDashboardDatesFromUrl() || readDashboardDates()
    if (!stored) return
    setFilterStart(stored.start)
    setFilterEnd(stored.end)
    writeDashboardDates(stored.start, stored.end)
  }, [])

  const todayStr = todayWib()
  const bulanIni = todayStr.slice(0, 7)

  useEffect(() => {
    let cancelled = false
    async function load() {
      setError('')
      const cached = peekPenjualanHarian()
      if (cached) {
        setAllData(applyMarketplaceFilter(cached, lockedChannel))
        setLoading(false)
      } else {
        setLoading(true)
      }
      try {
        const data = await fetchPenjualanHarian({ force: refreshKey > 0 || retryTick > 0 })
        const rows = applyMarketplaceFilter(data, lockedChannel)
        if (!cancelled) setAllData(rows)
      } catch (err) {
        if (!cancelled) {
          setError(err.message || 'Gagal memuat data analytics.')
          setAllData([])
        }
      }
      if (!cancelled) setLoading(false)
    }
    load()
    return () => { cancelled = true }
  }, [lockedChannel, refreshKey, retryTick])

  const brandOptions = [...new Set(allData.map((r) => r.brand).filter(Boolean))].sort()

  const bulanTampil = (() => {
    const dates = allData.map((r) => r.tanggal).filter(Boolean).sort()
    if (dates.some((d) => d.startsWith(bulanIni))) return bulanIni
    const latest = dates[dates.length - 1]
    return latest ? String(latest).slice(0, 7) : bulanIni
  })()

  const isTiktok = String(lockedChannel || '') === 'TikTok'
  const defaultStart = `${bulanTampil}-01`
  const defaultEnd = bulanTampil === bulanIni
    ? (isTiktok ? addIsoDays(todayStr, -1) : todayStr)
    : lastDayOfMonth(bulanTampil)
  const activeRange = clampDateRange(filterStart || defaultStart, filterEnd || defaultEnd)
    || { start: defaultStart, end: defaultEnd }

  function commitRange(start, end) {
    const range = clampDateRange(start, end)
    if (!range) return
    setFilterStart(range.start)
    setFilterEnd(range.end)
    writeDashboardDates(range.start, range.end)
  }
  const prevRange = previousComparisonRange(activeRange.start, activeRange.end)
  const compareDays = rangeDayCount(activeRange.start, activeRange.end)

  useEffect(() => {
    let cancelled = false
    const params = new URLSearchParams({
      channel: lockedChannel,
      dateStart: activeRange.start,
      dateEnd: activeRange.end,
      filter: filterPesanan,
      brand: filterBrand,
    })
    const requests = [
      cachedFetchJson(`/api/marketplace-metrics?${params}`, { ttl: 60_000 }),
    ]
    if (prevRange) {
      const previous = new URLSearchParams(params)
      previous.set('dateStart', prevRange.start)
      previous.set('dateEnd', prevRange.end)
      requests.push(cachedFetchJson(`/api/marketplace-metrics?${previous}`, { ttl: 60_000 }))
    }
    Promise.all(requests)
      .then(([current, previous]) => {
        if (cancelled) return
        setShopMetrics(current?.error ? null : current)
        setPrevShopMetrics(previous && !previous.error ? previous : null)
      })
      .catch(() => {
        if (cancelled) return
        setShopMetrics(null)
        setPrevShopMetrics(null)
      })
    return () => { cancelled = true }
  }, [
    lockedChannel,
    activeRange.start,
    activeRange.end,
    prevRange?.start,
    prevRange?.end,
    filterPesanan,
    filterBrand,
  ])

  function passRow(row, start, end) {
    if (!row.tanggal) return false
    if (row.tanggal < start || row.tanggal > end) return false
    if (filterBrand && row.brand !== filterBrand) return false
    if (lockedChannel && !sameMarketplaceChannel(row.channel, lockedChannel)) return false
    if (isShopifyRow(row)) return false
    if (!passSellerCentreRow(row, filterPesanan)) return false
    return true
  }

  const filtered = allData.filter((r) => passRow(r, activeRange.start, activeRange.end))
  const filteredPrev = prevRange
    ? allData.filter((r) => passRow(r, prevRange.start, prevRange.end))
    : []
  const visitorRows = withLockedPengunjung(
    visitorSourceRows(allData, { brand: filterBrand, channel: lockedChannel || '' }),
    scLockDays
  )

  const visitorPeriod = activeRange.start === activeRange.end
    ? null
    : resolvePengunjungPeriode(activeRange.start, activeRange.end)
  const totalGmv = sum(filtered, 'omzet')
  const prevGmv = sum(filteredPrev, 'omzet')
  const omzetAds = sum(filtered, 'omzet_ads')
  const prevOmzetAds = sum(filteredPrev, 'omzet_ads')
  const gmvAffiliate = sum(filtered, 'omzet_affiliate')
  const prevGmvAff = sum(filteredPrev, 'omzet_affiliate')
  const totalVisitor = uniquePengunjungPeriode(activeRange.start, activeRange.end, visitorRows)
  const prevVisitor = prevRange
    ? uniquePengunjungPeriode(prevRange.start, prevRange.end, visitorRows)
    : null
  const pesananMasuk = sum(filtered, 'pesanan_masuk')
  const prevPesanan = sum(filteredPrev, 'pesanan_masuk')
  const pesananBatal = sum(filtered, 'pesanan_batal')
  const prevPesananBatal = sum(filteredPrev, 'pesanan_batal')
  const omzetBatal = filtered.reduce((total, row) => total + omzetBatalOf(row, filterPesanan), 0)
  const prevOmzetBatal = filteredPrev.reduce((total, row) => total + omzetBatalOf(row, filterPesanan), 0)
  const visitorOrders = visitorPeriod
    ? sum(
        filtered.filter((row) =>
          row.tanggal >= visitorPeriod.dateStart && row.tanggal <= visitorPeriod.dateEnd
        ),
        'pesanan_masuk'
      )
    : pesananMasuk
  const tiktokVisitor = sum(filtered, 'pengunjung_toko')
  const tiktokPrevVisitor = sum(filteredPrev, 'pengunjung_toko')
  const visitorForCvr = isTiktok ? tiktokVisitor : totalVisitor
  const prevVisitorForCvr = isTiktok ? tiktokPrevVisitor : prevVisitor
  const visitorOrdersForCvr = isTiktok ? pesananMasuk : visitorOrders
  const visitorCvr = visitorForCvr > 0 ? visitorOrdersForCvr / visitorForCvr * 100 : 0
  const prevCvr = prevVisitorForCvr > 0 ? prevPesanan / prevVisitorForCvr * 100 : 0
  const aovOrder = pesananMasuk > 0 ? totalGmv / pesananMasuk : 0
  const prevAov = prevPesanan > 0 ? prevGmv / prevPesanan : 0
  const cancelRate = pesananMasuk > 0 ? pesananBatal / pesananMasuk * 100 : 0
  const prevCancelRate = prevPesanan > 0 ? prevPesananBatal / prevPesanan * 100 : 0
  const visitorPeriodFull = Boolean(
    visitorPeriod && isFullCalendarMonth(visitorPeriod.dateStart, visitorPeriod.dateEnd)
  )

  function shopeeWindowCtr(start, end) {
    if (!start || !end) return null
    if (start === end) {
      const day = scLockDays[start]
      const clicks = Number(day?.produk_diklik) || 0
      const visitors = Number(day?.pengunjung_toko) || 0
      if (clicks <= 0 || visitors <= 0) return null
      return (clicks / visitors) * 100
    }
    const exact = findPengunjungPeriode(start, end)
    if (!exact?.pengunjung || !exact?.produkDiklik) return null
    return (exact.produkDiklik / exact.pengunjung) * 100
  }

  function tiktokWindowCtr(rows) {
    const clicks = sum(rows, 'produk_diklik_ads')
    const impressions = sum(rows, 'produk_dilihat_ads')
    if (impressions <= 0) return null
    return (clicks / impressions) * 100
  }

  const visitorValue = isTiktok ? tiktokVisitor : totalVisitor
  const prevVisitorValue = isTiktok ? tiktokPrevVisitor : prevVisitor
  const ctr = isTiktok
    ? tiktokWindowCtr(filtered)
    : shopeeWindowCtr(activeRange.start, activeRange.end)
  const prevCtr = isTiktok
    ? tiktokWindowCtr(filteredPrev)
    : (prevRange ? shopeeWindowCtr(prevRange.start, prevRange.end) : null)
  const gCtr = ctr != null && prevCtr != null ? growthPct(ctr, prevCtr) : undefined
  const metricGrowth = (field) => (
    shopMetrics?.[field] != null && prevShopMetrics?.[field] != null
      ? growthPct(shopMetrics[field], prevShopMetrics[field])
      : undefined
  )

  const gGmv = growthPct(totalGmv, prevGmv)
  const gOmzetAds = growthPct(omzetAds, prevOmzetAds)
  const gGmvAff = growthPct(gmvAffiliate, prevGmvAff)
  const gCvr = isTiktok
    ? (prevVisitorForCvr > 0 ? growthPct(visitorCvr, prevCvr) : undefined)
    : (visitorPeriodFull && prevVisitor > 0 ? growthPct(visitorCvr, prevCvr) : undefined)
  const gAov = growthPct(aovOrder, prevAov)
  const gCancelRate = growthPct(cancelRate, prevCancelRate)

  const visibleRows = rowLimit === 'all'
    ? filtered
    : filtered.slice(0, Number(rowLimit) || 100)

  const periodeLabel = `${fmtDateId(activeRange.start)} – ${fmtDateId(activeRange.end)}`
  const exportCols = [
    { label: 'Tanggal', key: 'tanggal' },
    { label: 'Brand', key: 'brand' },
    { label: 'GMV', value: (row) => Number(row.omzet) || 0 },
    { label: 'Visitor', value: (row) => (
      isTiktok
        ? Number(row.pengunjung_toko) || 0
        : pengunjungTokoOf(row.tanggal, visitorRows, scLockDays)
    ) },
    { label: 'Pesanan', key: 'pesanan_masuk' },
    { label: 'Pesanan batal', key: 'pesanan_batal' },
    { label: 'Cancel Rate', value: (row) => Number(row.cancel_rate || 0) },
    { label: 'Penjualan Dibatalkan', value: (row) => omzetBatalOf(row, filterPesanan) },
    { label: 'Produk terjual', key: 'jumlah_produk_terjual' },
    { label: 'Omzet ads', key: 'omzet_ads' },
    { label: 'Biaya ads', key: 'biaya_ads' },
    { label: 'Pesanan ads', key: 'pesanan_ads' },
    { label: 'Penjualan affiliate', key: 'omzet_affiliate' },
    { label: 'Biaya affiliate', key: 'biaya_affiliate' },
    { label: 'Pesanan affiliate', key: 'pesanan_affiliate' },
    { label: 'AOV', value: (row) => (
      Number(row.pesanan_masuk) > 0
        ? Math.round(Number(row.omzet) / Number(row.pesanan_masuk))
        : Number(row.aov_order) || 0
    ) },
    { label: 'CVR', value: (row) => {
      const vis = isTiktok
        ? Number(row.pengunjung_toko) || 0
        : pengunjungTokoOf(row.tanggal, visitorRows, scLockDays)
      const orders = Number(row.pesanan_masuk) || 0
      return vis > 0 ? Number(((orders / vis) * 100).toFixed(2)) : Number(row.visitor_cvr || 0)
    } },
    { label: 'CTR', value: (row) => {
      if (isTiktok) {
        const impressions = Number(row.produk_dilihat_ads) || 0
        const clicks = Number(row.produk_diklik_ads) || 0
        return impressions > 0 ? Number(((clicks / impressions) * 100).toFixed(2)) : 0
      }
      const day = scLockDays[row.tanggal]
      const visitors = Number(day?.pengunjung_toko) || 0
      const clicks = Number(day?.produk_diklik) || 0
      return visitors > 0 && clicks > 0 ? Number(((clicks / visitors) * 100).toFixed(2)) : 0
    } },
    { label: 'Galpick', value: (row) => shopMetrics?.daily?.[row.tanggal]?.gagalPickup ?? '' },
    { label: 'Customer Baru', value: (row) => shopMetrics?.customersReady ? (shopMetrics?.daily?.[row.tanggal]?.newCustomers || 0) : '' },
    { label: 'Repeat Order', value: (row) => shopMetrics?.customersReady ? (shopMetrics?.daily?.[row.tanggal]?.repeatCustomers || 0) : '' },
    { label: 'Repeat Order %', value: (row) => {
      const day = shopMetrics?.daily?.[row.tanggal]
      if (!shopMetrics?.customersReady || !day) return ''
      const total = (Number(day.newCustomers) || 0) + (Number(day.repeatCustomers) || 0)
      return total > 0 ? Number(((day.repeatCustomers / total) * 100).toFixed(2)) : 0
    } },
  ]
  const exportName = `marketplace-${String(lockedChannel || 'report').toLowerCase().replace(/\s+/g, '-')}`
  const exportSheets = [
    {
      name: 'Ringkasan',
      columns: SUMMARY_COLUMNS,
      rows: [
        summaryRow('GMV', totalGmv, prevGmv, gGmv),
        summaryRow('Pesanan', pesananMasuk, prevPesanan, growthPct(pesananMasuk, prevPesanan)),
        summaryRow('Cancel Rate %', Number(cancelRate.toFixed(2)), Number(prevCancelRate.toFixed(2)), gCancelRate),
        summaryRow('Pesanan batal', pesananBatal, prevPesananBatal, growthPct(pesananBatal, prevPesananBatal)),
        summaryRow('Omzet batal', omzetBatal, prevOmzetBatal, growthPct(omzetBatal, prevOmzetBatal)),
        summaryRow('Galpick', shopMetrics?.gagalPickup, prevShopMetrics?.gagalPickup, metricGrowth('gagalPickup')),
        summaryRow('Customer baru', shopMetrics?.newCustomers, prevShopMetrics?.newCustomers, metricGrowth('newCustomers')),
        summaryRow('Repeat order', shopMetrics?.repeatCustomers, prevShopMetrics?.repeatCustomers, metricGrowth('repeatCustomers')),
        summaryRow('Repeat order %', shopMetrics?.repeatRate, prevShopMetrics?.repeatRate, metricGrowth('repeatRate')),
        summaryRow('Visitor', visitorValue, prevVisitorValue, visitorValue != null && prevVisitorValue != null ? growthPct(visitorValue, prevVisitorValue) : ''),
        summaryRow('CTR %', ctr, prevCtr, gCtr),
        summaryRow('CVR %', visitorForCvr > 0 ? Number(visitorCvr.toFixed(2)) : '', prevVisitorForCvr > 0 ? Number(prevCvr.toFixed(2)) : '', gCvr),
        summaryRow('AOV', Math.round(aovOrder), Math.round(prevAov), gAov),
        summaryRow('Omzet ads', omzetAds, prevOmzetAds, gOmzetAds),
        summaryRow('Penjualan affiliate', gmvAffiliate, prevGmvAff, gGmvAff),
      ],
    },
    { name: 'Harian', columns: exportCols, rows: filtered },
  ]

  return (
    <div className="ds-page" style={ui.page}>
      <MarketplaceNav />
      <FilterBar>
        <FilterLabel>Periode</FilterLabel>
        <input type="date" value={activeRange.start}
          min="2026-01-01" max={todayStr}
          onChange={(e) => {
            const next = e.target.value
            if (!next) return
            commitRange(next, filterEnd || activeRange.end)
          }} style={ui.field} />
        <span style={{ color: 'var(--text-muted)' }}>—</span>
        <input type="date" value={activeRange.end}
          min="2026-01-01" max={todayStr}
          onChange={(e) => {
            const next = e.target.value
            if (!next) return
            commitRange(filterStart || activeRange.start, next)
          }} style={ui.field} />

        <FilterLabel>Brand</FilterLabel>
        <select value={filterBrand} onChange={(e) => setFilterBrand(e.target.value)} style={ui.field}>
          <option value="">Semua Brand</option>
          {brandOptions.map((b) => <option key={b} value={b}>{b}</option>)}
        </select>

        {!isTiktok && (
          <>
            <FilterLabel>Pesanan</FilterLabel>
            <select value={filterPesanan} onChange={(e) => setFilterPesanan(e.target.value)} style={ui.field}>
              {SELLER_CENTRE_ORDER_FILTERS.map((item) => (
                <option key={item.id} value={item.id}>{item.label}</option>
              ))}
            </select>
          </>
        )}

        {(filterStart || filterEnd || filterBrand || filterPesanan !== DEFAULT_SELLER_CENTRE_FILTER) && (
          <button onClick={() => {
            const snap = { filterStart, filterEnd, filterBrand, filterPesanan }
            setFilterStart(''); setFilterEnd('')
            setFilterBrand('')
            setFilterPesanan(DEFAULT_SELLER_CENTRE_FILTER)
            clearDashboardDates()
            pushUndo({
              label: 'Filter direset',
              restore: () => {
                setFilterStart(snap.filterStart)
                setFilterEnd(snap.filterEnd)
                setFilterBrand(snap.filterBrand)
                setFilterPesanan(snap.filterPesanan)
                if (snap.filterStart && snap.filterEnd) writeDashboardDates(snap.filterStart, snap.filterEnd)
                else clearDashboardDates()
              },
            })
          }}
            className="filter-toolbar-ghost">
            Reset
          </button>
        )}

        <span className="filter-toolbar-meta">
          {periodeLabel}
        </span>
      </FilterBar>

      <AmsAiPanel
        title={`Analisis ${lockedChannel}`}
        subtitle={`${periodeLabel}${filterBrand ? ` · ${filterBrand}` : ''}`}
        disabled={loading || !filtered.length}
        contextKey={`${lockedChannel}-${activeRange.start}-${activeRange.end}-${filterBrand}-${filterPesanan}`}
        sampleQuestions={[
          'Kenapa GMV naik atau turun di periode ini?',
          'Cancel rate sudah wajar atau perlu ditekan?',
          'Visitor dan CVR sedang sehat?',
          'Channel ini kalah atau unggul vs periode lalu?',
        ]}
        buildPrompt={(mode) => {
          if (!filtered.length) return ''
          const batalOmzet = filtered.reduce((total, row) => total + omzetBatalOf(row, filterPesanan), 0)
          const prevBatalOmzet = filteredPrev.reduce((total, row) => total + omzetBatalOf(row, filterPesanan), 0)
          const base = `Kamu adalah analis marketplace Kilap Premium untuk ${lockedChannel}.
Gunakan HANYA angka di bawah. Jangan mengarang. Jangan membulatkan menjadi JT/RB.
Bahasa Indonesia. Gunakan **bold** untuk angka penting.

Channel: ${lockedChannel}
Periode: ${periodeLabel} (${activeRange.start} s/d ${activeRange.end})
Pembanding jumlah hari yang sama: ${prevRange ? `${prevRange.start} s/d ${prevRange.end}` : '-'}
Brand: ${filterBrand || 'Semua'}
${isTiktok ? '' : `Filter pesanan: ${filterPesanan}`}
Hari: ${fmt(filtered.length)}

METRIK:
- GMV: ${fmtRp(totalGmv)} (pembanding ${fmtRp(prevGmv)}, growth ${gGmv.toFixed(1)}%)
- Pesanan: ${fmt(pesananMasuk)} (pembanding ${fmt(prevPesanan)})
- Cancel Rate: ${fmtPct(cancelRate.toFixed(2))} (pembanding ${fmtPct(prevCancelRate.toFixed(2))})
- Pesanan batal: ${fmt(pesananBatal)}
- Omzet batal: ${fmtRp(batalOmzet)} (pembanding ${fmtRp(prevBatalOmzet)})
- AOV: ${fmtRp(Math.round(aovOrder))} (pembanding ${fmtRp(Math.round(prevAov))})
- Visitor: ${visitorValue == null ? 'tidak tersedia' : fmt(visitorValue)}
- CVR: ${visitorForCvr > 0 ? fmtPct(visitorCvr.toFixed(2)) : '—'}
- CTR: ${ctr == null ? '—' : fmtPct(ctr.toFixed(2))}
- Omzet ads: ${fmtRp(omzetAds)}
- GMV affiliate: ${fmtRp(gmvAffiliate)}
- Galpick: ${shopMetrics?.gagalPickup == null ? '—' : fmt(shopMetrics.gagalPickup)}
- Customer baru: ${shopMetrics?.newCustomers == null ? '—' : fmt(shopMetrics.newCustomers)}
- Repeat order: ${shopMetrics?.repeatCustomers == null ? '—' : fmt(shopMetrics.repeatCustomers)}`
          if (mode === 'chat') {
            return `${base}

Jawab pertanyaan user berdasarkan data di atas. Jika ditanya di luar data, katakan data tersebut tidak tersedia.`
          }
          return `${base}

${reportAnalysisFormat({
  reportName: lockedChannel,
  highlight: 'Cakup GMV, pesanan, AOV, cancel rate, visitor, dan CVR bila angkanya ada.',
  issue: 'Bandingkan metrik yang melemah vs pembanding. Jangan mengarang iklan atau stok jika datanya tidak ada.',
})}`
        }}
      />

      {!loading && !error && filtered.length > 0 && (
        <KpiStage
          days={compareDays}
          hint={`${fmt(filtered.length)} hari · ${fmt(pesananMasuk)} pesanan`}
          lead={{ label: 'GMV', value: fmtRp(totalGmv), growth: gGmv }}
          items={[
            {
              label: 'Cancel Rate',
              value: fmtPct(cancelRate.toFixed(2)),
              growth: gCancelRate,
              lowerIsBetter: true,
              warning: cancelRate > 5,
              sub: `${fmt(pesananBatal)} batal ÷ ${fmt(pesananMasuk)} pesanan`,
            },
            {
              label: 'Galpick',
              value: shopMetrics?.gagalPickup == null ? '—' : fmt(shopMetrics.gagalPickup),
              growth: metricGrowth('gagalPickup'),
              lowerIsBetter: true,
              sub: 'Masih belum pickup kurir setelah batas 16.00 WIB',
            },
            {
              label: 'Customer Baru',
              value: shopMetrics?.newCustomers == null ? '—' : fmt(shopMetrics.newCustomers),
              growth: metricGrowth('newCustomers'),
              sub: shopMetrics?.customersReady
                ? 'Pembeli unik, pembelian pertama di periode ini'
                : 'Data pembeli belum lengkap',
            },
            {
              label: 'Repeat Order',
              value: shopMetrics?.repeatCustomers == null ? '—' : fmt(shopMetrics.repeatCustomers),
              growth: metricGrowth('repeatCustomers'),
              sub: shopMetrics?.customersReady
                ? 'Pembeli unik yang beli lagi di periode ini'
                : 'Data pembeli belum lengkap',
            },
            {
              label: 'Visitor',
              value: visitorValue == null ? '—' : fmt(visitorValue),
              growth: visitorValue != null && prevVisitorValue != null ? growthPct(visitorValue, prevVisitorValue) : undefined,
              sub: isTiktok ? 'Pengunjung toko' : (visitorValue == null ? 'Total periode Seller Centre belum ada' : 'Pengunjung unik'),
            },
            {
              label: 'CTR',
              value: ctr == null ? '—' : fmtPct(ctr.toFixed(2)),
              growth: gCtr,
              sub: isTiktok ? 'Klik produk ÷ impresi produk' : 'Produk diklik ÷ pengunjung',
            },
            {
              label: 'CVR',
              value: visitorForCvr > 0 ? fmtPct(visitorCvr.toFixed(2)) : '—',
              growth: gCvr,
              sub: visitorForCvr > 0
                ? `${fmt(visitorOrdersForCvr)} pesanan ÷ ${fmt(visitorForCvr)} pengunjung`
                : 'Pengunjung periode belum tersedia',
            },
            {
              label: 'Repeat Order %',
              value: shopMetrics?.repeatRate == null ? '—' : fmtPct(Number(shopMetrics.repeatRate).toFixed(2)),
              growth: metricGrowth('repeatRate'),
              sub: 'Repeat order ÷ seluruh pembeli unik',
            },
            {
              label: 'AOV',
              value: fmtRp(Math.round(aovOrder)),
              growth: gAov,
              sub: `GMV ÷ ${fmt(pesananMasuk)} pesanan`,
            },
            {
              label: 'Omzet Ads',
              value: fmtRp(omzetAds),
              growth: gOmzetAds,
              sub: isTiktok ? 'Belum tersedia dari API TikTok Shop' : 'Penjualan dari iklan',
            },
            {
              label: 'Penjualan Affiliate',
              value: fmtRp(gmvAffiliate),
              growth: gGmvAff,
              sub: isTiktok ? 'Affiliate Center · sales' : 'AMS · sales',
            },
          ]}
        />
      )}

      {isTiktok && (
        <TiktokTopProducts
          dateStart={activeRange.start}
          dateEnd={activeRange.end}
          brandFiltered={Boolean(filterBrand)}
        />
      )}

      <SectionCard>
        <div style={{
          display: 'flex', justifyContent: 'space-between',
          alignItems: 'center', marginBottom: 16, gap: 12, flexWrap: 'wrap',
        }}>
          <p style={{ margin: 0, fontWeight: 600, fontSize: 14, color: ui.ink }}>
            Rincian harian ({filtered.length} hari)
          </p>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <ExportButtons filename={exportName} sheets={exportSheets} disabled={loading} />
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: ui.muted }}>
            Tampilkan
            <select value={rowLimit} onChange={(e) => setRowLimit(e.target.value)}
              style={ui.field}>
              <option value="20">20 baris</option>
              <option value="50">50 baris</option>
              <option value="100">100 baris</option>
              <option value="all">Tampilkan seluruh baris</option>
            </select>
          </label>
          </div>
        </div>

        {error ? (
          <div className="widget-retry-row">
            <p style={{ margin: 0, color: 'var(--status-negative)', fontSize: 13 }}>{error}</p>
            <button type="button" className="widget-retry" onClick={() => setRetryTick((n) => n + 1)}>
              Coba lagi
            </button>
          </div>
        ) : (
        <DataReveal loading={loading} skeleton={<LoadingState label="Memuat data..." />}>
        {filtered.length === 0 ? (
          <div className="empty-state">
            <p className="empty-state-title">Belum ada data penjualan untuk periode ini</p>
          </div>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  {['Tanggal', 'Brand', 'GMV', 'Visitor', 'Pesanan', 'Cancel Rate', 'Penjualan Dibatalkan', 'AOV', 'CVR', 'CTR', 'Galpick', 'Customer Baru', 'Repeat', 'Repeat %'].map((h) => (
                    <th key={h} style={thStyle(h === 'Tanggal' || h === 'Brand' ? 'left' : 'right')}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visibleRows.map((row) => (
                  <tr key={row.id}>
                    <td style={tdStyle('left')}>{row.tanggal}</td>
                    <td style={tdStyle('left', { strong: true })}>{row.brand || '-'}</td>
                    <td style={tdStyle('right', { strong: true })}>
                      {fmtRp(row.omzet)}
                    </td>
                    <td style={tdStyle('right')}>
                      {fmt(isTiktok ? row.pengunjung_toko : pengunjungTokoOf(row.tanggal, visitorRows, scLockDays))}
                    </td>
                    <td style={tdStyle('right')}>
                      {fmt(row.pesanan_masuk)}
                    </td>
                    <td style={tdStyle('right', { danger: Number(row.cancel_rate) > 5 })}>
                      {fmtPct(Number(row.cancel_rate || 0).toFixed(2))}
                    </td>
                    <td style={tdStyle('right', { danger: omzetBatalOf(row, filterPesanan) > 0 })}>
                      {fmtRp(omzetBatalOf(row, filterPesanan))}
                    </td>
                    <td style={tdStyle('right')}>
                      {fmtRp(Number(row.pesanan_masuk) > 0
                        ? Math.round(Number(row.omzet) / Number(row.pesanan_masuk))
                        : row.aov_order)}
                    </td>
                    <td style={tdStyle('right')}>
                      {fmtPct((() => {
                        const vis = isTiktok
                          ? Number(row.pengunjung_toko) || 0
                          : pengunjungTokoOf(row.tanggal, visitorRows, scLockDays)
                        const orders = Number(row.pesanan_masuk) || 0
                        return vis > 0 ? (orders / vis * 100).toFixed(2) : Number(row.visitor_cvr || 0).toFixed(2)
                      })())}
                    </td>
                    <td style={tdStyle('right')}>
                      {(() => {
                        if (isTiktok) {
                          const impressions = Number(row.produk_dilihat_ads) || 0
                          const clicks = Number(row.produk_diklik_ads) || 0
                          return impressions > 0 ? fmtPct((clicks / impressions * 100).toFixed(2)) : '—'
                        }
                        const day = scLockDays[row.tanggal]
                        const visitors = Number(day?.pengunjung_toko) || 0
                        const clicks = Number(day?.produk_diklik) || 0
                        return visitors > 0 && clicks > 0 ? fmtPct((clicks / visitors * 100).toFixed(2)) : '—'
                      })()}
                    </td>
                    <td style={tdStyle('right')}>
                      {shopMetrics?.gagalPickup == null ? '—' : fmt(shopMetrics.daily?.[row.tanggal]?.gagalPickup || 0)}
                    </td>
                    <td style={tdStyle('right')}>
                      {shopMetrics?.customersReady ? fmt(shopMetrics.daily?.[row.tanggal]?.newCustomers || 0) : '—'}
                    </td>
                    <td style={tdStyle('right')}>
                      {shopMetrics?.customersReady ? fmt(shopMetrics.daily?.[row.tanggal]?.repeatCustomers || 0) : '—'}
                    </td>
                    <td style={tdStyle('right')}>
                      {(() => {
                        const day = shopMetrics?.daily?.[row.tanggal]
                        if (!shopMetrics?.customersReady || !day) return '—'
                        const total = (Number(day.newCustomers) || 0) + (Number(day.repeatCustomers) || 0)
                        return total > 0 ? fmtPct(((day.repeatCustomers / total) * 100).toFixed(2)) : fmtPct('0.00')
                      })()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {visibleRows.length < filtered.length && (
              <p style={{ margin: '10px 0 0', fontSize: 12, color: 'var(--text-muted)', textAlign: 'center' }}>
                Menampilkan {visibleRows.length} dari {filtered.length} baris
              </p>
            )}
          </div>
        )}
        </DataReveal>
        )}
      </SectionCard>
    </div>
  )
}
