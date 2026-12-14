'use client'
import { useState, useEffect } from 'react'
import dynamic from 'next/dynamic'
import {
  lastDayOfMonth,
  previousCalendarMonth,
  previousComparisonRange,
  rangeDayCount,
} from '../../lib/marketplace/pengunjungPeriode'
import ExportButtons, { SUMMARY_COLUMNS, summaryRow } from '../../components/ExportButtons'
import { KpiStage, PageHeader, SectionCard, ui } from '../../components/ui'
import { FilterInlineField, FilterToolbar, FilterToolbarRow } from '../../components/dashboard/filter-toolbar'
import { toastClass, toastText } from '../../components/dashboard/toast'
import WebsiteReportTabs from './WebsiteReportTabs'
import WebsiteAnalysisCard, { WEBSITE_ANALYSIS_FORMAT } from './WebsiteAnalysisCard'
import { ArrowDown, ArrowUp, Link2, Minus } from 'lucide-react'
import { cachedFetchJson } from '../../lib/clientQueryCache'
import { fetchShopifyPenjualan, peekShopifyPenjualan } from '../../lib/penjualanHarianQuery'
import { syncShopifySales } from '../../lib/autoSync'
import {
  clampDateRange,
  readDashboardDates,
  readDashboardDatesFromUrl,
  writeDashboardDates,
} from '../../lib/dashboard/dateFilter'

const CHANNEL = 'Shopify'

function websiteStoreDaily(salesRows, sessionRows) {
  const byDate = new Map()
  const ensure = (tanggal) => {
    if (!byDate.has(tanggal)) {
      byDate.set(tanggal, {
        tanggal,
        omzet: 0,
        pesanan: 0,
        produk: 0,
        batal: 0,
        sessions: 0,
        visitors: 0,
        organicSessions: 0,
        adsSessions: 0,
        socialSessions: 0,
        addToCart: 0,
        addToCartRate: 0,
        checkout: 0,
        checkoutRate: 0,
      })
    }
    return byDate.get(tanggal)
  }
  for (const row of sessionRows || []) {
    if (!row?.tanggal) continue
    const bucket = ensure(row.tanggal)
    bucket.sessions = Number(row.sessions) || 0
    bucket.visitors = Number(row.visitors) || 0
    bucket.organicSessions = Number(row.organicSessions) || 0
    bucket.adsSessions = Number(row.adsSessions) || 0
    bucket.socialSessions = Number(row.socialSessions) || 0
    bucket.addToCart = Number(row.addToCart) || 0
    bucket.addToCartRate = Number(row.addToCartRate) || 0
    bucket.checkout = Number(row.checkout) || 0
    bucket.checkoutRate = Number(row.checkoutRate) || 0
  }
  for (const row of salesRows || []) {
    if (!row?.tanggal) continue
    const bucket = ensure(row.tanggal)
    bucket.omzet += Number(row.omzet) || 0
    bucket.pesanan += Number(row.pesanan_masuk) || 0
    bucket.produk += Number(row.jumlah_produk_terjual) || 0
    bucket.batal += Number(row.pesanan_batal) || 0
  }
  return [...byDate.values()].sort((a, b) => a.tanggal.localeCompare(b.tanggal))
}

const GmvTrendChart = dynamic(
  () => import('./WebsiteSalesCharts').then((mod) => mod.GmvTrendChart),
  { ssr: false, loading: () => <div className="skeleton-block" style={{ minHeight: 320 }} /> },
)
const ProductBarChart = dynamic(
  () => import('./WebsiteSalesCharts').then((mod) => mod.ProductBarChart),
  { ssr: false, loading: () => <div className="skeleton-block" style={{ minHeight: 280 }} /> },
)

const fmtRp  = n => 'Rp ' + Math.trunc(Number(n) || 0).toLocaleString('id-ID', { maximumFractionDigits: 0 })
const fmt    = n => (Number(n)||0).toLocaleString('id-ID')
const fmtPct = n => (Number(n)||0).toFixed(2) + '%'
const trafficCell = {
  padding: '7px 10px',
  textAlign: 'right',
  color: 'var(--text-secondary)',
  whiteSpace: 'nowrap',
}
const sum    = (arr, f) => arr.reduce((a,b) => a+(Number(b[f])||0), 0)
const growthPct = (curr, prev) => prev > 0 ? ((curr-prev)/prev*100) : 0

function productTitleKey(title) {
  return String(title || '').trim().toLowerCase()
}

function productPriceOriginal(row) {
  const n = Number(row?.priceOriginal)
  return n > 0 ? n : null
}

function productPriceDiscounted(row) {
  const n = Number(row?.priceDiscounted)
  return n > 0 ? n : null
}

function productTakeRate(net, totalNet) {
  if (!(totalNet > 0)) return null
  return ((Number(net) || 0) / totalNet) * 100
}

function skuNetTrend(currNet, prevRow) {
  const curr = Number(currNet) || 0
  if (!prevRow) return { dir: curr > 0 ? 'new' : 'flat', pct: null }
  const prev = Number(prevRow.net) || 0
  if (prev <= 0 && curr <= 0) return { dir: 'flat', pct: 0 }
  if (prev <= 0) return { dir: 'up', pct: null }
  const pct = ((curr - prev) / prev) * 100
  if (pct > 0.05) return { dir: 'up', pct }
  if (pct < -0.05) return { dir: 'down', pct }
  return { dir: 'flat', pct }
}

function SkuTrendMark({ dir, pct }) {
  if (dir === 'new') {
    return (
      <span style={{
        display: 'inline-flex', alignItems: 'center', fontSize: 11, fontWeight: 500,
        letterSpacing: 0, color: 'var(--text-secondary)',
      }}>
        baru
      </span>
    )
  }
  const Icon = dir === 'up' ? ArrowUp : dir === 'down' ? ArrowDown : Minus
  const color = dir === 'up'
    ? 'var(--status-positive)'
    : dir === 'down'
      ? 'var(--status-negative)'
      : 'var(--text-muted)'
  const label = dir === 'up'
    ? `Naik ${pct == null ? '' : `${pct.toFixed(1)}% `}vs bulan sebelumnya`
    : dir === 'down'
      ? `Turun ${pct == null ? '' : `${Math.abs(pct).toFixed(1)}% `}vs bulan sebelumnya`
      : 'Stabil vs bulan sebelumnya'
  return (
    <span
      className="tabular-nums"
      title={label}
      aria-label={label}
      style={{
        display: 'inline-flex', alignItems: 'center', justifyContent: 'flex-end', gap: 2,
        color, fontWeight: 600, fontSize: 11, whiteSpace: 'nowrap', minWidth: 76,
      }}
    >
      <Icon size={14} aria-hidden />
      {pct == null || dir === 'flat' ? null : `${pct > 0 ? '+' : ''}${pct.toFixed(1)}%`}
    </span>
  )
}

function todayWib() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' })
}

function previousMonthStartIso(today) {
  const [year, month] = String(today).slice(0, 7).split('-').map(Number)
  const prevMonth = month === 1 ? 12 : month - 1
  const prevYear = month === 1 ? year - 1 : year
  return `${prevYear}-${String(prevMonth).padStart(2, '0')}-01`
}

function isShopifyRow(row) {
  const channel = String(row?.channel || '')
  const source = String(row?.source || '')
  return channel === CHANNEL || source === 'shopify_api'
}

function pesananExpiredOf(row) {
  return Number(row?.pesanan_expired ?? row?.jumlah_gagal_pickup) || 0
}

function omzetExpiredOf(row) {
  return Number(row?.omzet_expired ?? row?.jumlah_chat_masuk) || 0
}

function omzetBatalOf(row) {
  return Number(row?.omzet_batal ?? row?.apv_produk) || 0
}

function pesananLainOf(row) {
  return Number(row?.basket_size) || 0
}

function seluruhPesananOf(rows) {
  return rows.reduce((total, row) => (
    total
    + (Number(row.pesanan_masuk) || 0)
    + (Number(row.pesanan_batal) || 0)
    + pesananExpiredOf(row)
    + pesananLainOf(row)
  ), 0)
}

function aovOf(row) {
  const orders = (Number(row.pesanan_masuk) || 0) + (Number(row.pesanan_batal) || 0) + pesananExpiredOf(row) + pesananLainOf(row)
  const omzet = Number(row.omzet) || 0
  return orders > 0 ? omzet / orders : 0
}

export default function WebsiteSalesPage() {
  const [allData, setAllData]         = useState(() => (peekShopifyPenjualan() || []).filter(isShopifyRow))
  const [loading, setLoading]         = useState(() => !peekShopifyPenjualan())
  const [error, setError]             = useState('')
  const [filterStart, setFilterStart] = useState(() => previousMonthStartIso(todayWib()))
  const [filterEnd, setFilterEnd]     = useState(() => todayWib())
  const [filterBrand, setFilterBrand] = useState('')
  const [rowLimit, setRowLimit]       = useState('100')
  const [syncMsg, setSyncMsg]         = useState('')
  const [shopifySales, setShopifySales] = useState(null)
  const [shopifyPrev, setShopifyPrev] = useState(null)
  const [shopifySkuPrev, setShopifySkuPrev] = useState(null)
  const [rangeReady, setRangeReady] = useState(false)

  useEffect(() => {
    fetchAll()
  }, [])

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const stored = readDashboardDatesFromUrl() || readDashboardDates()
    if (stored) {
      setFilterStart(stored.start)
      setFilterEnd(stored.end)
    }
    setRangeReady(true)
    if (params.get('shopify') !== 'connected') return undefined
    setSyncMsg('ok:Toko Shopify terhubung. Penjualan ditarik otomatis.')
    let ignore = false
    syncShopifySales()
      .then(async (json) => {
        if (ignore) return
        setSyncMsg(`ok:Penjualan website diperbarui · ${json.synced_days || 0} hari · ${json.sale_orders ?? json.total_orders ?? 0} pesanan fulfilled`)
        await fetchAll({ force: true })
      })
      .catch((err) => {
        if (!ignore) setSyncMsg(`Gagal memperbarui penjualan website: ${err.message}`)
      })
    return () => { ignore = true }
  }, [])

  async function fetchAll({ force = false } = {}) {
    const cached = peekShopifyPenjualan()
    if (cached && !force) {
      setAllData((cached || []).filter(isShopifyRow))
      setLoading(false)
    } else if (!cached) {
      setLoading(true)
    }
    setError('')

    try {
      const data = await fetchShopifyPenjualan({ force })
      setAllData((data || []).filter(isShopifyRow))
    } catch (err) {
      setError(err.message || 'Gagal memuat Website Sales Report.')
      if (!cached) setAllData([])
    } finally {
      setLoading(false)
    }
  }

  const brandOptions = [...new Set(allData.map(r => r.brand).filter(Boolean))].sort()
  const todayStr = todayWib()
  const bulanIni = todayStr.slice(0, 7)
  const bulanTampil = (() => {
    const dates = allData.map(r => r.tanggal).filter(Boolean).sort()
    if (dates.some(d => d.startsWith(bulanIni))) return bulanIni
    const latest = dates[dates.length - 1]
    return latest ? String(latest).slice(0, 7) : bulanIni
  })()
  const defaultStart = filterStart || previousMonthStartIso(todayStr)
  const defaultEnd = filterEnd || todayStr
  const activeRange = clampDateRange(defaultStart, defaultEnd)
    || { start: defaultStart, end: defaultEnd }
  const prevRange = previousComparisonRange(activeRange.start, activeRange.end)
  const skuPrevRange = previousCalendarMonth(activeRange.start)
  const compareDays = rangeDayCount(activeRange.start, activeRange.end)

  useEffect(() => {
    if (!rangeReady) return undefined
    let ignore = false
    const load = (start, end) => {
      const params = new URLSearchParams({ dateStart: start, dateEnd: end, detail: '1' })
      return cachedFetchJson(`/api/shopify-website-analytics?${params}`, { ttl: 60_000, timeout: 90_000 })
        .then((json) => (json?.error ? null : json))
        .catch(() => null)
    }
    const reusePrevForSku = Boolean(
      prevRange && skuPrevRange
      && prevRange.start === skuPrevRange.start
      && prevRange.end === skuPrevRange.end
    )
    ;(async () => {
      const current = await load(activeRange.start, activeRange.end)
      if (ignore) return
      setShopifySales(current)
      const previous = prevRange ? await load(prevRange.start, prevRange.end) : null
      if (ignore) return
      setShopifyPrev(previous)
      const skuPrevious = skuPrevRange && !reusePrevForSku
        ? await load(skuPrevRange.start, skuPrevRange.end)
        : undefined
      if (ignore) return
      setShopifySkuPrev(skuPrevious === undefined ? previous : skuPrevious)
    })()
    return () => { ignore = true }
  }, [rangeReady, activeRange.start, activeRange.end, prevRange?.start, prevRange?.end, skuPrevRange?.start, skuPrevRange?.end])

  function applyFilters(arr, start, end) {
    return arr.filter(r => {
      if (!isShopifyRow(r) || !r.tanggal) return false
      if (start && end) {
        if (r.tanggal < start || r.tanggal > end) return false
      } else if (!r.tanggal.startsWith(bulanTampil)) {
        return false
      }
      if (filterBrand && r.brand !== filterBrand) return false
      return true
    })
  }

  function applyFiltersPrev(arr) {
    if (!prevRange) return []
    return arr.filter(r => {
      if (!isShopifyRow(r) || !r.tanggal) return false
      if (r.tanggal < prevRange.start || r.tanggal > prevRange.end) return false
      if (filterBrand && r.brand !== filterBrand) return false
      return true
    })
  }

  const filtered     = applyFilters(allData, activeRange.start, activeRange.end)
  const filteredPrev = applyFiltersPrev(allData)

  const totalGmv        = sum(filtered, 'omzet')
  const prevGmv         = sum(filteredPrev, 'omzet')
  const pesananMasuk    = sum(filtered, 'pesanan_masuk')
  const prevPesanan     = sum(filteredPrev, 'pesanan_masuk')
  const produkTerjual   = sum(filtered, 'jumlah_produk_terjual')
  const prevProduk      = sum(filteredPrev, 'jumlah_produk_terjual')
  const pesananBatal    = sum(filtered, 'pesanan_batal')
  const prevBatal       = sum(filteredPrev, 'pesanan_batal')
  const pesananExpired  = filtered.reduce((n, row) => n + pesananExpiredOf(row), 0)
  const prevExpired     = filteredPrev.reduce((n, row) => n + pesananExpiredOf(row), 0)
  const seluruhPesanan  = seluruhPesananOf(filtered)
  const funnel          = shopifySales?.funnel || null
  const prevFunnel      = shopifyPrev?.funnel || null
  const sessions        = funnel?.sessions || 0
  const prevSessions    = prevFunnel?.sessions || 0
  const addToCart       = funnel?.addToCart || 0
  const prevAddToCart   = prevFunnel?.addToCart || 0
  const addToCartRate   = sessions > 0 ? (addToCart / sessions) * 100 : 0
  const prevAddToCartRate = prevSessions > 0 ? (prevAddToCart / prevSessions) * 100 : 0
  const checkout        = funnel?.checkout || 0
  const prevCheckout    = prevFunnel?.checkout || 0
  const checkoutRate    = sessions > 0 ? (checkout / sessions) * 100 : 0
  const prevCheckoutRate = prevSessions > 0 ? (prevCheckout / prevSessions) * 100 : 0
  const konversi        = pesananMasuk
  const prevKonversi    = prevPesanan
  const aovOrder        = konversi > 0 ? totalGmv / konversi : 0
  const prevAov         = prevKonversi > 0 ? prevGmv / prevKonversi : 0
  const cvr             = sessions > 0 ? (konversi / sessions) * 100 : 0
  const prevCvr         = prevSessions > 0 ? (prevKonversi / prevSessions) * 100 : 0
  const sessionGrowth   = (curr, prev) => prevFunnel ? growthPct(curr, prev) : undefined
  const sessionNum      = (n) => funnel ? fmt(n) : '—'
  const sessionPct      = (n) => funnel ? fmtPct(n) : '—'
  const expiredCancel   = pesananExpired + pesananBatal
  const prevExpiredCancel = prevExpired + prevBatal

  const dailyByDate = new Map(
    (shopifySales?.daily || []).filter((row) => row?.tanggal).map((row) => [row.tanggal, row])
  )
  const dailyMetric = (row, key) => {
    const day = dailyByDate.get(row?.tanggal)
    if (!day) return ''
    return Number(day[key]) || 0
  }
  const dailyText = (row, key, format) => {
    if (!dailyByDate.has(row?.tanggal)) return '—'
    return format(dailyMetric(row, key))
  }
  const grafikData = [...filtered]
    .sort((a, b) => String(a.tanggal || '').localeCompare(String(b.tanggal || '')))
    .map(r => ({
      label: String(r.tanggal || '').slice(5),
      omzet: Number(r.omzet) || 0,
    }))

  const visibleRows = rowLimit === 'all'
    ? filtered
    : filtered.slice(0, Number(rowLimit) || 100)

  const hasSalesData = allData.length > 0
  const tglLabel = new Date().toLocaleDateString('id-ID', {
    weekday:'long', year:'numeric', month:'long', day:'numeric'
  })
  const periodeLabel = activeRange.start === activeRange.end
    ? activeRange.start
    : `${activeRange.start} s/d ${activeRange.end}`
  const compareLabel = prevRange
    ? `${prevRange.start} s/d ${prevRange.end}`
    : ''
  const skuPrevLabel = skuPrevRange
    ? `${skuPrevRange.start} s/d ${skuPrevRange.end}`
    : ''
  const productRows = shopifySales?.products || []
  const productNetTotal = productRows.reduce((sumNet, row) => sumNet + (Number(row.net) || 0), 0)
  const prevProductByTitle = new Map(
    (shopifySkuPrev?.products || []).map((row) => [productTitleKey(row.title), row])
  )

  const pctText = (n) => (n === undefined || n === null || Number.isNaN(Number(n)) ? '—' : `${Number(n).toFixed(1)}%`)
  function buildSalesPrompt() {
    const days = [...filtered].sort((a, b) => String(a.tanggal || '').localeCompare(String(b.tanggal || '')))
    const dayLines = days.map((row) => [
      row.tanggal,
      Math.trunc(Number(row.omzet) || 0),
      Number(row.pesanan_masuk) || 0,
      Number(row.jumlah_produk_terjual) || 0,
      pesananExpiredOf(row),
      Number(row.pesanan_batal) || 0,
    ].join('\t')).join('\n')
    const products = (shopifySales?.products || []).slice(0, 8).map((row) => {
      const take = productTakeRate(row.net, productNetTotal)
      const asli = productPriceOriginal(row)
      const diskon = productPriceDiscounted(row)
      const prev = prevProductByTitle.get(productTitleKey(row.title))
      const trend = skuNetTrend(row.net, prev)
      return `${row.title}: net ${fmtRp(row.net)}, harga asli ${asli == null ? '-' : fmtRp(asli)}, harga diskon ${diskon == null ? '-' : fmtRp(diskon)}, take rate ${take == null ? '-' : fmtPct(take)}, pesanan ${fmt(row.orders)}, qty ${fmt(row.items)}, vs bulan lalu ${trend.dir}${trend.pct == null ? '' : ` ${trend.pct.toFixed(1)}%`}`
    }).join('\n')
    const belumFulfilled = Math.max(0, seluruhPesanan - pesananMasuk - pesananExpired - pesananBatal)
    const produkPerPesanan = seluruhPesanan > 0 ? (produkTerjual / seluruhPesanan).toFixed(1) : '0'
    const atcToCheckout = addToCart > 0 ? (checkout / addToCart) * 100 : 0
    const checkoutToConv = checkout > 0 ? (konversi / checkout) * 100 : 0
    const referrerLines = (shopifySales?.referrers || []).slice(0, 8).map((row) => {
      const prev = (shopifyPrev?.referrers || []).find((item) => item.name === row.name && item.source === row.source)
      return `${row.source || '-'}\t${row.name}\t${row.bucket || '-'}\t${Number(row.sessions) || 0}\t${Number(prev?.sessions) || 0}`
    }).join('\n')
    const revenueLines = (shopifySales?.revenueByReferrer || []).slice(0, 8).map((row) => {
      const prev = (shopifyPrev?.revenueByReferrer || []).find((item) => item.name === row.name)
      return `${row.name}\t${Math.round(Number(row.revenue) || 0)}\t${Number(row.orders) || 0}\t${Math.round(Number(prev?.revenue) || 0)}\t${Number(prev?.orders) || 0}`
    }).join('\n')
    const landingLines = (shopifySales?.landingPages || []).slice(0, 8).map((row) => (
      `${row.referrer}\t${row.path}\t${Number(row.sessions) || 0}`
    )).join('\n')
    return `Analisis performa website Shopify berikut dalam Bahasa Indonesia. Satu analisis ini mencakup sales, funnel, dan traffic. Jangan mengarang spend atau ROI.

Periode: ${periodeLabel}
Pembanding jumlah hari yang sama: ${compareLabel || 'tidak ada'}
Brand: ${filterBrand || 'Semua Brand'}
GMV = omzet pesanan Fulfilled, tanggal order WIB. Konversi = jumlah pesanan fulfilled, sama dengan daftar pesanan. CVR = konversi ÷ sesi. AOV = total omzet ÷ konversi. Sesi = total sessions pada Visitors over time Shopify, human dan bot. Add to cart rate = add to cart ÷ sesi. Checkout rate = checkout ÷ sesi. Add to cart dan checkout = sesi human. Sessions by referrer = sesi human dan bot, dikelompokkan referrer_source dan referrer_name. Organic = sesi Google. Ads = sesi Facebook. Social = sesi Instagram.

Funnel dan penjualan
- Sesi: ${sessionNum(sessions)} (sebelumnya ${fmt(prevSessions)}, growth ${pctText(sessionGrowth(sessions, prevSessions))})
- Organic: ${fmt(funnel?.organicSessions)} sesi (sebelumnya ${fmt(prevFunnel?.organicSessions)}, growth ${pctText(sessionGrowth(funnel?.organicSessions, prevFunnel?.organicSessions))})
- Ads: ${fmt(funnel?.adsSessions)} sesi (sebelumnya ${fmt(prevFunnel?.adsSessions)}, growth ${pctText(sessionGrowth(funnel?.adsSessions, prevFunnel?.adsSessions))})
- Social: ${fmt(funnel?.socialSessions)} sesi (sebelumnya ${fmt(prevFunnel?.socialSessions)}, growth ${pctText(sessionGrowth(funnel?.socialSessions, prevFunnel?.socialSessions))})
- Add to Cart: ${sessionNum(addToCart)} (sebelumnya ${fmt(prevAddToCart)}, growth ${pctText(sessionGrowth(addToCart, prevAddToCart))})
- Add to Cart Rate: ${sessionPct(addToCartRate)} (sebelumnya ${fmtPct(prevAddToCartRate)}, growth ${pctText(sessionGrowth(addToCartRate, prevAddToCartRate))})
- Checkout: ${sessionNum(checkout)} (sebelumnya ${fmt(prevCheckout)}, growth ${pctText(sessionGrowth(checkout, prevCheckout))})
- Checkout Rate: ${sessionPct(checkoutRate)} (sebelumnya ${fmtPct(prevCheckoutRate)}, growth ${pctText(sessionGrowth(checkoutRate, prevCheckoutRate))})
- ATC ke Checkout: ${fmtPct(atcToCheckout)}
- Konversi: ${fmt(konversi)} pesanan fulfilled (sebelumnya ${fmt(prevKonversi)}, growth ${pctText(growthPct(konversi, prevKonversi))})
- Checkout ke Konversi: ${fmtPct(checkoutToConv)}
- CVR: ${sessionPct(cvr)} (sebelumnya ${fmtPct(prevCvr)}, growth ${pctText(sessions > 0 && prevSessions > 0 ? growthPct(cvr, prevCvr) : undefined)})
- GMV: ${fmtRp(totalGmv)} (sebelumnya ${fmtRp(prevGmv)}, growth ${pctText(growthPct(totalGmv, prevGmv))})
- AOV: ${fmtRp(Math.round(aovOrder))} (total omzet ÷ ${fmt(konversi)} pesanan fulfilled; sebelumnya ${fmtRp(Math.round(prevAov))} ÷ ${fmt(prevKonversi)}, growth ${pctText(growthPct(aovOrder, prevAov))})
- Produk Terjual: ${fmt(produkTerjual)} (sebelumnya ${fmt(prevProduk)}, growth ${pctText(growthPct(produkTerjual, prevProduk))})
- Produk per seluruh pesanan: ${produkPerPesanan}
- Pesanan fulfilled: ${fmt(pesananMasuk)} (sebelumnya ${fmt(prevPesanan)})
- Seluruh pesanan: ${fmt(seluruhPesanan)} (fulfilled ${fmt(pesananMasuk)}, expired ${fmt(pesananExpired)}, batal ${fmt(pesananBatal)}, belum fulfilled ${fmt(belumFulfilled)})
- Expired/Cancel: ${fmt(expiredCancel)} (${fmt(pesananExpired)} expired, ${fmt(pesananBatal)} batal; sebelumnya ${fmt(prevExpiredCancel)})

Produk teratas:
${products || '-'}

Harian: tanggal, omzet, pesanan fulfilled, produk, expired, batal
${dayLines || '-'}

Referrer sesi: sumber, nama, kelompok, sessions, sessions sebelumnya
${referrerLines || '-'}

Revenue source by referrer, net sales fulfilled: nama, omzet, pesanan, omzet sebelumnya, pesanan sebelumnya
${revenueLines || '-'}

Landing page: referrer, halaman masuk, sessions
${landingLines || '-'}
Total sessions: ${fmt(funnel?.sessions)}

${WEBSITE_ANALYSIS_FORMAT}`
  }

  const exportSheets = [
    {
      name: 'Ringkasan',
      columns: SUMMARY_COLUMNS,
      rows: [
        summaryRow('GMV', totalGmv, prevGmv, growthPct(totalGmv, prevGmv)),
        summaryRow('Sesi', sessions, prevSessions, sessionGrowth(sessions, prevSessions)),
        summaryRow('Sesi organic', funnel?.organicSessions || 0, prevFunnel?.organicSessions || 0, sessionGrowth(funnel?.organicSessions, prevFunnel?.organicSessions)),
        summaryRow('Sesi ads', funnel?.adsSessions || 0, prevFunnel?.adsSessions || 0, sessionGrowth(funnel?.adsSessions, prevFunnel?.adsSessions)),
        summaryRow('Sesi social', funnel?.socialSessions || 0, prevFunnel?.socialSessions || 0, sessionGrowth(funnel?.socialSessions, prevFunnel?.socialSessions)),
        summaryRow('Add to cart', addToCart, prevAddToCart, sessionGrowth(addToCart, prevAddToCart)),
        summaryRow('Add to cart rate %', addToCartRate, prevAddToCartRate, sessionGrowth(addToCartRate, prevAddToCartRate)),
        summaryRow('Checkout', checkout, prevCheckout, sessionGrowth(checkout, prevCheckout)),
        summaryRow('Checkout rate %', checkoutRate, prevCheckoutRate, sessionGrowth(checkoutRate, prevCheckoutRate)),
        summaryRow('Konversi', konversi, prevKonversi, growthPct(konversi, prevKonversi)),
        summaryRow('CVR %', cvr, prevCvr, sessions > 0 && prevSessions > 0 ? growthPct(cvr, prevCvr) : ''),
        summaryRow('AOV', Math.round(aovOrder), Math.round(prevAov), growthPct(aovOrder, prevAov)),
        summaryRow('Produk terjual', produkTerjual, prevProduk, growthPct(produkTerjual, prevProduk)),
        summaryRow('Pesanan expired', pesananExpired, prevExpired, growthPct(pesananExpired, prevExpired)),
        summaryRow('Pesanan batal', pesananBatal, prevBatal, growthPct(pesananBatal, prevBatal)),
        summaryRow('Expired/Cancel', expiredCancel, prevExpiredCancel, growthPct(expiredCancel, prevExpiredCancel)),
        summaryRow('Seluruh pesanan', seluruhPesanan, seluruhPesananOf(filteredPrev), growthPct(seluruhPesanan, seluruhPesananOf(filteredPrev))),
        summaryRow(
          'Belum fulfilled',
          Math.max(0, seluruhPesanan - pesananMasuk - pesananExpired - pesananBatal),
          Math.max(0, seluruhPesananOf(filteredPrev) - prevPesanan - prevExpired - prevBatal),
          growthPct(
            Math.max(0, seluruhPesanan - pesananMasuk - pesananExpired - pesananBatal),
            Math.max(0, seluruhPesananOf(filteredPrev) - prevPesanan - prevExpired - prevBatal),
          ),
        ),
      ],
    },
    {
      name: 'Harian',
      columns: [
        { label: 'Tanggal', key: 'tanggal' },
        { label: 'Brand', key: 'brand' },
        { label: 'Channel', value: (row) => row.channel || CHANNEL },
        { label: 'GMV', value: (row) => Number(row.omzet) || 0 },
        { label: 'Pesanan', key: 'pesanan_masuk' },
        { label: 'Pesanan batal', key: 'pesanan_batal' },
        { label: 'Produk', key: 'jumlah_produk_terjual' },
        { label: 'Cancel Rate', value: (row) => Number(row.cancel_rate || 0) },
        { label: 'Penjualan Dibatalkan', value: (row) => omzetBatalOf(row) },
        { label: 'Expired', value: (row) => pesananExpiredOf(row) },
        { label: 'Omzet Expired', value: (row) => omzetExpiredOf(row) },
        { label: 'Visitors', value: (row) => dailyMetric(row, 'visitors') },
        { label: 'Add to Cart', value: (row) => dailyMetric(row, 'addToCart') },
        { label: 'Checkout', value: (row) => dailyMetric(row, 'checkout') },
        { label: 'CO Rate', value: (row) => dailyMetric(row, 'checkoutRate') },
        { label: 'Purchases', value: (row) => dailyMetric(row, 'purchases') },
        { label: 'Conv Rate', value: (row) => dailyMetric(row, 'conversionRate') },
        { label: 'Revenue', value: (row) => dailyMetric(row, 'revenue') },
        { label: 'AOV', value: (row) => Math.round(aovOf(row)) },
        { label: 'Traffic Source (Organic)', value: (row) => dailyMetric(row, 'organicSessions') },
        { label: 'Traffic Source (Ads)', value: (row) => dailyMetric(row, 'adsSessions') },
        { label: 'Traffic Source (Social)', value: (row) => dailyMetric(row, 'socialSessions') },
      ],
      rows: filtered,
    },
    {
      name: 'Harian sesi',
      columns: [
        { label: 'Tanggal', key: 'tanggal' },
        { label: 'GMV', value: (row) => Number(row.omzet) || 0 },
        { label: 'Pesanan', value: (row) => Number(row.pesanan) || 0 },
        { label: 'Produk', value: (row) => Number(row.produk) || 0 },
        { label: 'Pesanan batal', value: (row) => Number(row.batal) || 0 },
        { label: 'Sesi', value: (row) => Number(row.sessions) || 0 },
        { label: 'Visitor', value: (row) => Number(row.visitors) || 0 },
        { label: 'Sesi organic', value: (row) => Number(row.organicSessions) || 0 },
        { label: 'Sesi ads', value: (row) => Number(row.adsSessions) || 0 },
        { label: 'Sesi social', value: (row) => Number(row.socialSessions) || 0 },
        { label: 'Add to cart', value: (row) => Number(row.addToCart) || 0 },
        { label: 'Add to cart rate %', value: (row) => Number(row.addToCartRate) || 0 },
        { label: 'Checkout', value: (row) => Number(row.checkout) || 0 },
        { label: 'Checkout rate %', value: (row) => Number(row.checkoutRate) || 0 },
      ],
      rows: websiteStoreDaily(filtered, shopifySales?.daily),
    },
    {
      name: 'Produk',
      columns: [
        { label: 'Produk', key: 'title' },
        { label: 'Vs bulan lalu', value: (row) => {
          const trend = skuNetTrend(row.net, prevProductByTitle.get(productTitleKey(row.title)))
          if (trend.dir === 'new') return 'baru'
          if (trend.pct == null) return trend.dir
          return Number(trend.pct.toFixed(2))
        } },
        { label: 'Harga asli', value: (row) => productPriceOriginal(row) || '' },
        { label: 'Harga diskon', value: (row) => productPriceDiscounted(row) || '' },
        { label: 'Pesanan', value: (row) => Number(row.orders) || 0 },
        { label: 'Qty', value: (row) => Number(row.items) || 0 },
        { label: 'Gross', value: (row) => Number(row.gross) || 0 },
        { label: 'Diskon', value: (row) => Number(row.discounts) || 0 },
        { label: 'Retur', value: (row) => Number(row.returns) || 0 },
        { label: 'Net sales', value: (row) => Number(row.net) || 0 },
        { label: 'Take rate %', value: (row) => {
          const take = productTakeRate(row.net, productNetTotal)
          return take == null ? '' : Number(take.toFixed(2))
        } },
        { label: 'AOV', value: (row) => Number(row.aov) || 0 },
      ],
      rows: productRows,
    },
    {
      name: 'Referrer',
      columns: [
        { label: 'Sumber', key: 'source' },
        { label: 'Referrer', key: 'name' },
        { label: 'Kelompok', key: 'bucket' },
        { label: 'Sessions', value: (row) => Number(row.sessions) || 0 },
        { label: 'Sessions lalu', value: (row) => Number(row.prevSessions) || 0 },
      ],
      rows: (shopifySales?.referrers || []).map((row) => {
        const prev = (shopifyPrev?.referrers || []).find((item) => item.name === row.name && item.source === row.source)
        return { ...row, prevSessions: Number(prev?.sessions) || 0 }
      }),
    },
    {
      name: 'Omzet referrer',
      columns: [
        { label: 'Referrer', key: 'name' },
        { label: 'Omzet', value: (row) => Math.round(Number(row.revenue) || 0) },
        { label: 'Omzet lalu', value: (row) => Math.round(Number(row.prevRevenue) || 0) },
        { label: 'Pesanan', value: (row) => Number(row.orders) || 0 },
        { label: 'Pesanan lalu', value: (row) => Number(row.prevOrders) || 0 },
      ],
      rows: (shopifySales?.revenueByReferrer || []).map((row) => {
        const prev = (shopifyPrev?.revenueByReferrer || []).find((item) => item.name === row.name)
        return {
          ...row,
          prevRevenue: Number(prev?.revenue) || 0,
          prevOrders: Number(prev?.orders) || 0,
        }
      }),
    },
    {
      name: 'Halaman masuk',
      columns: [
        { label: 'Referrer', key: 'referrer' },
        { label: 'Halaman', key: 'path' },
        { label: 'Sessions', value: (row) => Number(row.sessions) || 0 },
      ],
      rows: shopifySales?.landingPages || [],
    },
  ]

  return (
    <div className="ds-page" style={ui.page}>
      <WebsiteReportTabs />
      <PageHeader
        sub={`${tglLabel} · GMV = pesanan Fulfilled saja · tanggal order (WIB)`}
      />

      {syncMsg && (
        <div className={toastClass(syncMsg)} role="status">
          {toastText(syncMsg)}
        </div>
      )}

      <FilterToolbar stacked>
        <FilterToolbarRow>
          <div className="filter-toolbar-zone">
            <FilterInlineField id="web-date-start" label="Dari">
              <input
                id="web-date-start"
                type="date"
                value={activeRange.start}
                min="2026-01-01"
                max={todayStr}
                aria-label="Tanggal mulai"
                onChange={(e) => {
                  const next = e.target.value
                  if (!next) return
                  const range = clampDateRange(next, filterEnd || activeRange.end)
                  if (!range) return
                  setFilterStart(range.start)
                  setFilterEnd(range.end)
                  writeDashboardDates(range.start, range.end)
                }}
              />
            </FilterInlineField>
            <span className="filter-date-dash" aria-hidden="true">—</span>
            <FilterInlineField id="web-date-end" label="Sampai">
              <input
                id="web-date-end"
                type="date"
                value={activeRange.end}
                min="2026-01-01"
                max={todayStr}
                aria-label="Tanggal akhir"
                onChange={(e) => {
                  const next = e.target.value
                  if (!next) return
                  const range = clampDateRange(filterStart || activeRange.start, next)
                  if (!range) return
                  setFilterStart(range.start)
                  setFilterEnd(range.end)
                  writeDashboardDates(range.start, range.end)
                }}
              />
            </FilterInlineField>
            <div className="filter-seg-group" role="group" aria-label="Preset periode">
              {(() => {
                const todayIso = todayWib()
                const bulanIniStart = `${todayIso.slice(0, 7)}-01`
                const bulanLaluStart = previousMonthStartIso(todayIso)
                const bulanLaluEnd = lastDayOfMonth(bulanLaluStart.slice(0, 7))
                const presets = [
                  { id: 'last', label: 'Bulan kemarin', start: bulanLaluStart, end: bulanLaluEnd },
                  { id: 'this', label: 'Bulan ini', start: bulanIniStart, end: todayIso },
                  { id: 'both', label: '2 bulan', start: bulanLaluStart, end: todayIso },
                ]
                return presets.map((preset) => {
                  const active = filterStart === preset.start && filterEnd === preset.end
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      className={`filter-seg${active ? ' is-active' : ''}`}
                      aria-pressed={active}
                      onClick={() => {
                        const range = clampDateRange(preset.start, preset.end)
                        if (!range) return
                        setFilterStart(range.start)
                        setFilterEnd(range.end)
                        writeDashboardDates(range.start, range.end)
                      }}
                    >
                      {preset.label}
                    </button>
                  )
                })
              })()}
            </div>
            <FilterInlineField id="web-filter-brand" label="Brand">
              <select id="web-filter-brand" value={filterBrand} onChange={(e) => setFilterBrand(e.target.value)}>
                <option value="">Semua Brand</option>
                {brandOptions.map((b) => (
                  <option key={b} value={b}>{b}</option>
                ))}
              </select>
            </FilterInlineField>
            {(filterStart !== previousMonthStartIso(todayWib()) || filterEnd !== todayWib() || filterBrand) ? (
              <button
                type="button"
                className="filter-toolbar-ghost"
                onClick={() => {
                  const start = previousMonthStartIso(todayWib())
                  const end = todayWib()
                  setFilterStart(start)
                  setFilterEnd(end)
                  setFilterBrand('')
                  writeDashboardDates(start, end)
                }}
              >
                Reset
              </button>
            ) : null}
            <span className="filter-toolbar-meta">
              {periodeLabel}{compareLabel ? ` · vs ${compareLabel}` : ''}
            </span>
          </div>
          <div className="filter-toolbar-actions">
            <a href="/shopify-connect" className="filter-toolbar-ghost">
              <Link2 size={14} /> Hubungkan Shopify
            </a>
            <ExportButtons
              filename="website-sales"
              sheets={exportSheets}
              disabled={loading}
            />
          </div>
        </FilterToolbarRow>
      </FilterToolbar>

      <WebsiteAnalysisCard
        contextKey={`${activeRange.start}|${activeRange.end}|${filterBrand}`}
        subtitle={`${periodeLabel}${compareLabel ? ` · vs ${compareLabel}` : ''}${filterBrand ? ` · ${filterBrand}` : ''}`}
        disabled={loading}
        buildPrompt={buildSalesPrompt}
      />

      {loading ? (
        <div style={{ textAlign:'center', padding:'60px 0' }}>
          <div style={{
            width:40, height:40, borderRadius:'50%',
            border:'3px solid var(--border-default)', borderTop:'3px solid #96BF48',
            animation:'spin 1s linear infinite', margin:'0 auto 12px',
          }} />
          <p style={{ color:'var(--text-muted)' }}>Memuat data Shopify...</p>
          <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
        </div>
      ) : error ? (
        <div style={{
          textAlign:'center', padding:'48px 20px',
          background:'var(--status-negative-bg)', border:'1px solid var(--status-negative)', borderRadius:16,
        }}>
          <p style={{ margin:'0 0 8px', fontSize:16, fontWeight:600, color:'var(--status-negative)' }}>
            Gagal memuat Website Sales Report
          </p>
          <p style={{ margin:'0 0 16px', fontSize:13, color:'var(--status-negative)' }}>
            {error}
          </p>
          <button onClick={fetchAll}
            style={{
              padding:'10px 20px', borderRadius:8, fontSize:13, fontWeight:600,
              cursor:'pointer', border:'none',
              background:'var(--accent-primary)', color:'var(--primary-foreground)',
            }}>
            Coba lagi
          </button>
        </div>
      ) : !hasSalesData ? (
        <div className="glass-box" style={{
          textAlign:'center', padding:'64px 20px',
        }}>
          <p style={{ margin:'0 0 8px', fontSize:16, fontWeight:600, color:'var(--text-primary)' }}>
            Belum ada penjualan website.
          </p>
          <p style={{ margin:'0 0 16px', fontSize:13, color:'var(--text-muted)' }}>
            Hubungkan toko Shopify. Pesanan fulfilled ditarik otomatis ke halaman ini.
          </p>
          <div style={{ display:'flex', gap:10, justifyContent:'center', flexWrap:'wrap' }}>
            <a href="/shopify-connect"
              style={{
                padding:'10px 20px', borderRadius:8, fontSize:13, fontWeight:600,
                textDecoration:'none', border:'1.5px solid #96BF48',
                background:'var(--bg-surface)', color:'var(--text-secondary)',
              }}>
              Hubungkan Shopify
            </a>
          </div>
        </div>
      ) : (
        <>

          <KpiStage
            days={compareDays}
            hint={`Total periode filter · ${fmt(filtered.length)} hari`}
            lead={{
              label: 'GMV',
              value: fmtRp(totalGmv),
              growth: growthPct(totalGmv, prevGmv),
            }}
            items={[
              { label: 'Sessions', value: sessionNum(sessions), growth: sessionGrowth(sessions, prevSessions), sub: 'Visitors over time · sesi' },
              { label: 'Add to Cart', value: sessionNum(addToCart), growth: sessionGrowth(addToCart, prevAddToCart), sub: 'Sesi human yang menambah keranjang' },
              { label: 'Add to Cart Rate', value: sessionPct(addToCartRate), growth: sessionGrowth(addToCartRate, prevAddToCartRate), sub: 'Add to cart ÷ sesi' },
              { label: 'Checkout', value: sessionNum(checkout), growth: sessionGrowth(checkout, prevCheckout), sub: 'Sesi human yang sampai checkout' },
              { label: 'Checkout Rate', value: sessionPct(checkoutRate), growth: sessionGrowth(checkoutRate, prevCheckoutRate), sub: 'Checkout ÷ sesi' },
              { label: 'Konversi', value: fmt(konversi), growth: growthPct(konversi, prevKonversi), sub: 'Pesanan fulfilled' },
              { label: 'CVR', value: sessions > 0 ? fmtPct(cvr) : '—', growth: sessions > 0 && prevSessions > 0 ? growthPct(cvr, prevCvr) : undefined, sub: 'Konversi ÷ sesi' },
              { label: 'AOV', value: fmtRp(Math.round(aovOrder)), growth: growthPct(aovOrder, prevAov), sub: `Total omzet ÷ ${fmt(konversi)} pesanan fulfilled` },
              { label: 'Produk Terjual', value: fmt(produkTerjual), growth: growthPct(produkTerjual, prevProduk), sub: 'jumlah_produk_terjual dari order Shopify' },
              {
                label: 'Pesanan Expired/Cancel',
                value: fmt(expiredCancel),
                growth: growthPct(expiredCancel, prevExpiredCancel),
                lowerIsBetter: true,
                warning: expiredCancel > 0,
                sub: `${fmt(pesananExpired)} expired · ${fmt(pesananBatal)} batal`,
              },
            ]}
          />

          {grafikData.length > 0 && (
            <GmvTrendChart data={grafikData} />
          )}

          {productRows.length > 0 && (
                <SectionCard style={{ marginBottom: 24 }}>
                  <div className="widget-head" style={{ marginBottom: 4 }}>
                    <h2 className="widget-title">Performa produk</h2>
                  </div>
                  <p style={{ margin: '0 0 16px', fontSize: 12, color: ui.muted }}>
                    Net sales pesanan Fulfilled saja. Harga asli dan harga diskon = harga unit pesanan terbaru, bukan rata-rata periode. Take rate = net sales SKU ÷ total net sales produk. Panah = vs bulan sebelumnya{skuPrevLabel ? ` (${skuPrevLabel})` : ''}. Grafik menampilkan 8 produk teratas.
                  </p>
                  <ProductBarChart
                    formatRp={fmtRp}
                    data={productRows.slice(0, 8).map((row) => ({
                      name: row.title.length > 18 ? `${row.title.slice(0, 18)}…` : row.title,
                      net: Math.trunc(Number(row.net) || 0),
                    }))}
                  />
                  <div className="table-scroll product-perf-wrap">
                    <table className="data-table product-perf-table">
                      <thead>
                        <tr>
                          <th className="is-name">Produk</th>
                          <th className="is-trend">Vs bln lalu</th>
                          <th className="is-num" title="Harga unit pesanan terbaru, sebelum diskon baris">Harga asli</th>
                          <th className="is-num" title="Harga unit pesanan terbaru, setelah diskon baris">Harga diskon</th>
                          <th className="is-num">Pesanan</th>
                          <th className="is-num">Qty</th>
                          <th className="is-num">Gross</th>
                          <th className="is-num">Diskon</th>
                          <th className="is-num">Retur</th>
                          <th className="is-num">Net sales</th>
                          <th className="is-num" title="Net sales SKU ÷ total net sales produk periode ini">Take rate</th>
                          <th className="is-num">AOV</th>
                        </tr>
                      </thead>
                      <tbody>
                        {productRows.slice(0, 20).map((row, index) => {
                          const asli = productPriceOriginal(row)
                          const diskon = productPriceDiscounted(row)
                          const take = productTakeRate(row.net, productNetTotal)
                          const trend = skuNetTrend(row.net, prevProductByTitle.get(productTitleKey(row.title)))
                          const priceHint = row.priceChanged && Array.isArray(row.priceLevels) && row.priceLevels.length
                            ? `Harga unit di periode ini: ${row.priceLevels.map((n) => fmtRp(n)).join(' → ')}. Ditampilkan pesanan terbaru, bukan rata-rata.`
                            : undefined
                          return (
                          <tr key={`${row.title}-${index}`}>
                            <td className="is-name">
                              <span className="product-perf-name">
                                <span className="product-perf-title" title={row.title}>{row.title}</span>
                              </span>
                            </td>
                            <td className="is-trend"><SkuTrendMark dir={trend.dir} pct={trend.pct} /></td>
                            <td className="is-num" title={priceHint}>
                              {asli == null ? '—' : fmtRp(asli)}
                              {row.priceChanged ? (
                                <span style={{ display: 'block', fontSize: 11, fontWeight: 500, color: 'var(--text-muted)' }}>berubah</span>
                              ) : null}
                            </td>
                            <td className="is-num" style={diskon != null && asli != null && diskon < asli - 1 ? { color: 'var(--status-negative)' } : undefined}>
                              {diskon == null ? '—' : fmtRp(diskon)}
                            </td>
                            <td className="is-num">{fmt(row.orders)}</td>
                            <td className="is-num">{fmt(row.items)}</td>
                            <td className="is-num">{fmtRp(row.gross)}</td>
                            <td className="is-num">{fmtRp(row.discounts)}</td>
                            <td className="is-num">{fmtRp(row.returns)}</td>
                            <td className="is-num" style={{ fontWeight: 500 }}>{fmtRp(row.net)}</td>
                            <td className="is-num">{take == null ? '—' : fmtPct(take)}</td>
                            <td className="is-num">{fmtRp(row.aov)}</td>
                          </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                </SectionCard>
          )}

          <div className="glass-box" style={{ padding:22 }}>
            <div className="widget-head" style={{ flexWrap:'wrap' }}>
              <h2 className="widget-title">Detail Penjualan Website ({filtered.length} baris)</h2>
              <label style={{ display:'flex', alignItems:'center', gap:8,
                fontSize:12, color:'var(--text-secondary)' }}>
                Tampilkan
                <select value={rowLimit}
                  onChange={e => setRowLimit(e.target.value)}
                  style={ui.field}>
                  <option value="20">20 baris</option>
                  <option value="50">50 baris</option>
                  <option value="100">100 baris</option>
                  <option value="all">Tampilkan seluruh baris</option>
                </select>
              </label>
            </div>
            {filtered.length === 0 ? (
              <p style={{ color:'var(--text-muted)', fontSize:13 }}>
                Tidak ada penjualan website pada periode ini.
              </p>
            ) : (
              <div className="table-scroll">
                <table style={{ width:'100%', borderCollapse:'collapse',
                  fontSize:12 }}>
                  <thead>
                    <tr>
                      {['Tanggal','Brand','Channel','GMV','Pesanan','Produk',
                        'Cancel Rate','Penjualan Dibatalkan','Expired','Omzet Expired',
                        'Visitors','Add to Cart','Checkout','CO Rate','Purchases','Conv Rate','Revenue','AOV',
                        'Traffic Source (Organic)','Traffic Source (Ads)','Traffic Source (Social)'].map(h => (
                        <th key={h} style={{ padding:'8px 10px',
                          color:'var(--text-muted)', fontWeight:500, fontSize:11,
                          whiteSpace:'nowrap',
                          textAlign: h==='Tanggal'||h==='Brand'||h==='Channel'
                            ? 'left' : 'right',
                          borderBottom:'1px solid var(--border-subtle)' }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {visibleRows.map(row => (
                      <tr key={row.id || `${row.tanggal}-${row.brand || ''}`}>
                        <td style={{ padding:'7px 10px', color:'var(--text-secondary)',
                          whiteSpace:'nowrap' }} className="tabular-nums">{row.tanggal}</td>
                        <td style={{ padding:'7px 10px', color:'var(--text-primary)',
                          fontWeight:500 }}>{row.brand || '-'}</td>
                        <td style={{ padding:'7px 10px' }}>
                          <span style={{ fontSize:11, padding:'2px 8px',
                            borderRadius:8, fontWeight:500,
                            background:'var(--bg-elevated)', color:'var(--text-secondary)' }}>
                            {row.channel || CHANNEL}
                          </span>
                        </td>
                        <td style={{ padding:'7px 10px', textAlign:'right',
                          fontWeight:500, color:'var(--text-primary)', whiteSpace:'nowrap' }}
                          className="tabular-nums">
                          {fmtRp(row.omzet)}</td>
                        <td style={{ padding:'7px 10px', textAlign:'right',
                          color:'var(--text-secondary)' }} className="tabular-nums">{fmt(row.pesanan_masuk)}</td>
                        <td style={{ padding:'7px 10px', textAlign:'right',
                          color:'var(--text-secondary)' }} className="tabular-nums">{fmt(row.jumlah_produk_terjual)}</td>
                        <td style={{ padding:'7px 10px', textAlign:'right',
                          color: Number(row.cancel_rate)>5 ? 'var(--status-negative)':'var(--text-secondary)' }}
                          className="tabular-nums">
                          {fmtPct(Number(row.cancel_rate||0).toFixed(2))}</td>
                        <td style={{ padding:'7px 10px', textAlign:'right',
                          color: Number(row.omzet_batal) > 0 ? 'var(--status-negative)' : 'var(--text-secondary)',
                          whiteSpace:'nowrap' }} className="tabular-nums">
                          {fmtRp(omzetBatalOf(row))}</td>
                        <td style={{ padding:'7px 10px', textAlign:'right',
                          color: pesananExpiredOf(row) > 0 ? 'var(--status-negative)' : 'var(--text-secondary)' }}
                          className="tabular-nums">
                          {fmt(pesananExpiredOf(row))}</td>
                        <td style={{ padding:'7px 10px', textAlign:'right',
                          color: omzetExpiredOf(row) > 0 ? 'var(--status-negative)' : 'var(--text-secondary)',
                          whiteSpace:'nowrap' }} className="tabular-nums">
                          {fmtRp(omzetExpiredOf(row))}</td>
                        <td style={trafficCell}>{dailyText(row, 'visitors', fmt)}</td>
                        <td style={trafficCell}>{dailyText(row, 'addToCart', fmt)}</td>
                        <td style={trafficCell}>{dailyText(row, 'checkout', fmt)}</td>
                        <td style={trafficCell}>{dailyText(row, 'checkoutRate', fmtPct)}</td>
                        <td style={trafficCell}>{dailyText(row, 'purchases', fmt)}</td>
                        <td style={trafficCell}>{dailyText(row, 'conversionRate', fmtPct)}</td>
                        <td style={trafficCell}>{dailyText(row, 'revenue', fmtRp)}</td>
                        <td style={{ padding:'7px 10px', textAlign:'right',
                          color:'var(--text-secondary)', whiteSpace:'nowrap' }} className="tabular-nums">
                          {fmtRp(aovOf(row))}</td>
                        <td style={trafficCell}>{dailyText(row, 'organicSessions', fmt)}</td>
                        <td style={trafficCell}>{dailyText(row, 'adsSessions', fmt)}</td>
                        <td style={trafficCell}>{dailyText(row, 'socialSessions', fmt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {visibleRows.length < filtered.length && (
                  <p style={{ margin:'10px 0 0', fontSize:12,
                    color:'var(--text-muted)', textAlign:'center' }}>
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
