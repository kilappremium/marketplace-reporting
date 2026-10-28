'use client'
import { useEffect, useState } from 'react'
import scDailyLock from '../../data/sc-daily-lock.json'
import { fetchPenjualanHarian, peekPenjualanHarian } from '../../lib/penjualanHarianQuery'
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

const fmtRp  = n => 'Rp ' + (Number(n)||0).toLocaleString('id-ID')
const fmt    = n => (Number(n)||0).toLocaleString('id-ID')
const fmtPct = n => (Number(n)||0).toFixed(2) + '%'
const sum    = (arr, f) => arr.reduce((a, b) => a + (Number(b[f]) || 0), 0)
const growthPct = (curr, prev) => prev > 0 ? ((curr - prev) / prev * 100) : 0
const scLockDays = scDailyLock?.days || {}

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

function GrowthBadge({ value, light, lowerIsBetter }) {
  const n = Number(value) || 0
  const up = n >= 0
  const good = lowerIsBetter ? n <= 0 : n >= 0
  return (
    <span style={{
      fontSize: 11, fontWeight: 600, padding: '2px 8px',
      borderRadius: 20, display: 'inline-flex',
      alignItems: 'center', gap: 3,
      background: light
        ? (good ? 'rgba(255,255,255,0.25)' : 'rgba(0,0,0,0.15)')
        : (good ? '#DCFCE7' : '#FEE2E2'),
      color: light ? '#fff' : (good ? '#166534' : '#991B1B'),
    }}>
      {up ? '▲' : '▼'} {Math.abs(n).toFixed(1)}%
      <span style={{ fontWeight: 400, opacity: 0.75, fontSize: 10 }}>
        vs periode sblm
      </span>
    </span>
  )
}

function MetricCard({ label, value, growth, sub, highlight, warning, lowerIsBetter }) {
  return (
    <div style={{
      background: highlight
        ? 'linear-gradient(135deg,#FF6B35,#FF8C00)' : '#fff',
      border: warning ? '1px solid #FECACA'
        : highlight ? 'none' : '1px solid #FFE0CC',
      borderRadius: 12, padding: '16px 18px',
      boxShadow: '0 2px 8px rgba(255,100,0,0.08)',
    }}>
      <p style={{
        margin: '0 0 4px', fontSize: 12, fontWeight: 500,
        color: highlight ? 'rgba(255,255,255,0.8)' : '#999',
      }}>
        {label}
      </p>
      <p style={{
        margin: '0 0 8px', fontSize: 22, fontWeight: 700,
        lineHeight: 1.2,
        color: highlight ? '#fff' : warning ? '#DC2626' : '#1A1A1A',
      }}>
        {value}
      </p>
      {growth !== undefined && (
        <GrowthBadge value={growth} light={highlight} lowerIsBetter={lowerIsBetter} />
      )}
      {sub && (
        <p style={{
          margin: '4px 0 0', fontSize: 10,
          color: highlight ? 'rgba(255,255,255,0.6)' : '#bbb',
        }}>
          {sub}
        </p>
      )}
    </div>
  )
}

function applyMarketplaceFilter(rows, lockedChannel) {
  return (rows || []).filter((row) => (
    !isShopifyRow(row)
    && (!lockedChannel || sameMarketplaceChannel(row.channel, lockedChannel))
  ))
}

export default function AnalyticsBoard({ lockedChannel = 'Shopee' }) {
  const [allData, setAllData] = useState(() => applyMarketplaceFilter(peekPenjualanHarian(), lockedChannel))
  const [loading, setLoading] = useState(() => !peekPenjualanHarian())
  const [error, setError] = useState('')
  const [filterStart, setFilterStart] = useState('')
  const [filterEnd, setFilterEnd] = useState('')
  const [filterBrand, setFilterBrand] = useState('')
  const [filterPesanan, setFilterPesanan] = useState(DEFAULT_SELLER_CENTRE_FILTER)
  const [rowLimit, setRowLimit] = useState('100')

  const today = new Date()
  const bulanIni = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`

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
        const data = await fetchPenjualanHarian()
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
  }, [lockedChannel])

  const brandOptions = [...new Set(allData.map((r) => r.brand).filter(Boolean))].sort()

  const bulanTampil = (() => {
    const dates = allData.map((r) => r.tanggal).filter(Boolean).sort()
    if (dates.some((d) => d.startsWith(bulanIni))) return bulanIni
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
  const visitorOrders = visitorPeriod
    ? sum(
        filtered.filter((row) =>
          row.tanggal >= visitorPeriod.dateStart && row.tanggal <= visitorPeriod.dateEnd
        ),
        'pesanan_masuk'
      )
    : pesananMasuk
  const visitorCvr = totalVisitor > 0 ? visitorOrders / totalVisitor * 100 : 0
  const prevCvr = prevVisitor > 0 ? prevPesanan / prevVisitor * 100 : 0
  const aovOrder = pesananMasuk > 0 ? totalGmv / pesananMasuk : 0
  const prevAov = prevPesanan > 0 ? prevGmv / prevPesanan : 0
  const cancelRate = pesananMasuk > 0 ? pesananBatal / pesananMasuk * 100 : 0
  const prevCancelRate = prevPesanan > 0 ? prevPesananBatal / prevPesanan * 100 : 0
  const visitorPeriodFull = Boolean(
    visitorPeriod && isFullCalendarMonth(visitorPeriod.dateStart, visitorPeriod.dateEnd)
  )

  const gGmv = growthPct(totalGmv, prevGmv)
  const gOmzetAds = growthPct(omzetAds, prevOmzetAds)
  const gGmvAff = growthPct(gmvAffiliate, prevGmvAff)
  const gCvr = visitorPeriodFull && prevVisitor > 0
    ? growthPct(visitorCvr, prevCvr)
    : undefined
  const gAov = growthPct(aovOrder, prevAov)
  const gCancelRate = growthPct(cancelRate, prevCancelRate)

  const visibleRows = rowLimit === 'all'
    ? filtered
    : filtered.slice(0, Number(rowLimit) || 100)

  const periodeLabel = filterStart && filterEnd
    ? `${filterStart} s/d ${filterEnd}`
    : bulanTampil === bulanIni
      ? `Bulan ini (${bulanIni})`
      : `Data terakhir (${bulanTampil})`

  return (
    <div style={{ maxWidth: 1200, margin: '0 auto', fontFamily: 'sans-serif' }}>
      <div style={{
        background: '#fff', border: '1px solid #FFE0CC', borderRadius: 12,
        padding: '14px 18px', marginBottom: 20,
        display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap',
        boxShadow: '0 1px 4px rgba(255,100,0,0.06)',
      }}>
        <span style={{ fontSize: 12, color: '#FF8C00', fontWeight: 600, whiteSpace: 'nowrap' }}>
          Periode:
        </span>
        <input type="date" value={filterStart}
          onChange={(e) => setFilterStart(e.target.value)}
          style={{
            padding: '6px 10px', borderRadius: 8, border: '1px solid #FFD4B8',
            fontSize: 12, color: '#1A1A1A', background: '#fff', outline: 'none',
          }} />
        <span style={{ fontSize: 12, color: '#ccc' }}>—</span>
        <input type="date" value={filterEnd}
          onChange={(e) => setFilterEnd(e.target.value)}
          style={{
            padding: '6px 10px', borderRadius: 8, border: '1px solid #FFD4B8',
            fontSize: 12, color: '#1A1A1A', background: '#fff', outline: 'none',
          }} />

        <span style={{ fontSize: 12, color: '#FF8C00', fontWeight: 600, whiteSpace: 'nowrap', marginLeft: 8 }}>
          Brand:
        </span>
        <select value={filterBrand} onChange={(e) => setFilterBrand(e.target.value)}
          style={{
            padding: '6px 10px', borderRadius: 8, border: '1px solid #FFD4B8',
            fontSize: 12, color: '#1A1A1A', background: '#fff', outline: 'none',
          }}>
          <option value="">Semua Brand</option>
          {brandOptions.map((b) => <option key={b} value={b}>{b}</option>)}
        </select>

        <span style={{ fontSize: 12, color: '#FF8C00', fontWeight: 600, whiteSpace: 'nowrap' }}>
          Pesanan:
        </span>
        <select value={filterPesanan} onChange={(e) => setFilterPesanan(e.target.value)}
          style={{
            padding: '6px 10px', borderRadius: 8, border: '1px solid #FFD4B8',
            fontSize: 12, color: '#1A1A1A', background: '#fff', outline: 'none',
          }}>
          {SELLER_CENTRE_ORDER_FILTERS.map((item) => (
            <option key={item.id} value={item.id}>{item.label}</option>
          ))}
        </select>

        {(filterStart || filterEnd || filterBrand || filterPesanan !== DEFAULT_SELLER_CENTRE_FILTER) && (
          <button onClick={() => {
            setFilterStart(''); setFilterEnd('')
            setFilterBrand('')
            setFilterPesanan(DEFAULT_SELLER_CENTRE_FILTER)
          }}
            style={{
              padding: '6px 12px', borderRadius: 8, fontSize: 12,
              border: '1px solid #FFE0CC', background: '#FFF3ED',
              color: '#FF6B35', cursor: 'pointer', whiteSpace: 'nowrap',
            }}>
            ✕ Reset semua
          </button>
        )}

        <span style={{ fontSize: 11, color: '#FFB899', whiteSpace: 'nowrap', marginLeft: 'auto' }}>
          {periodeLabel}
        </span>
      </div>

      {!loading && !error && filtered.length > 0 && (
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
          gap: 14, marginBottom: 24,
        }}>
          <MetricCard
            label="GMV"
            value={fmtRp(totalGmv)}
            growth={gGmv}
            sub={`Total periode filter · ${fmt(filtered.length)} hari`}
            highlight
          />
          <MetricCard
            label="Omzet Ads"
            value={fmtRp(omzetAds)}
            growth={gOmzetAds}
            sub="penjualan_harian · kolom omzet_ads"
          />
          <MetricCard
            label="Penjualan Affiliate"
            value={fmtRp(gmvAffiliate)}
            growth={gGmvAff}
            sub="AMS · sales"
          />
          <MetricCard
            label="Visitor CVR"
            value={totalVisitor > 0 ? fmtPct(visitorCvr.toFixed(2)) : '—'}
            growth={gCvr}
            sub={totalVisitor > 0
              ? `${fmt(visitorOrders)} pesanan ÷ ${fmt(totalVisitor)} pengunjung unik`
              : 'butuh pengunjung unik periode'}
          />
          <MetricCard
            label="AOV Order"
            value={fmtRp(aovOrder.toFixed(0))}
            growth={gAov}
            sub={`Total omzet ÷ ${fmt(pesananMasuk)} pesanan`}
          />
          <MetricCard
            label="Cancel Rate"
            value={fmtPct(cancelRate.toFixed(2))}
            growth={gCancelRate}
            lowerIsBetter
            warning={cancelRate > 5}
            sub={`${fmt(pesananBatal)} batal ÷ ${fmt(pesananMasuk)} pesanan`}
          />
        </div>
      )}

      <div style={{
        background: '#fff', border: '1px solid #FFE0CC', borderRadius: 12,
        padding: 20, boxShadow: '0 1px 4px rgba(255,100,0,0.06)',
      }}>
        <div style={{
          display: 'flex', justifyContent: 'space-between',
          alignItems: 'center', marginBottom: 16, gap: 12, flexWrap: 'wrap',
        }}>
          <p style={{ margin: 0, fontWeight: 700, fontSize: 14, color: '#1A1A1A' }}>
            Detail {lockedChannel} Report ({filtered.length} baris)
          </p>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: '#666' }}>
            Tampilkan
            <select value={rowLimit} onChange={(e) => setRowLimit(e.target.value)}
              style={{
                padding: '6px 10px', borderRadius: 8, border: '1px solid #FFD4B8',
                fontSize: 12, color: '#1A1A1A', background: '#fff', outline: 'none',
              }}>
              <option value="20">20 baris</option>
              <option value="50">50 baris</option>
              <option value="100">100 baris</option>
              <option value="all">Tampilkan seluruh baris</option>
            </select>
          </label>
        </div>

        {loading ? (
          <p style={{ color: '#999', fontSize: 13 }}>Memuat data...</p>
        ) : error ? (
          <p style={{ color: '#991B1B', fontSize: 13 }}>{error}</p>
        ) : filtered.length === 0 ? (
          <p style={{ color: '#999', fontSize: 13 }}>Belum ada data penjualan untuk periode ini.</p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead>
                <tr style={{ background: '#FFF3ED' }}>
                  {['Tanggal', 'Brand', 'GMV', 'Visitor', 'Pesanan', 'Cancel Rate', 'Penjualan Dibatalkan', 'AOV', 'CVR'].map((h) => (
                    <th key={h} style={{
                      padding: '8px 10px', color: '#FF6B35', fontWeight: 500, fontSize: 11,
                      whiteSpace: 'nowrap',
                      textAlign: h === 'Tanggal' || h === 'Brand' ? 'left' : 'right',
                      borderBottom: '1px solid #FFE0CC',
                    }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visibleRows.map((row) => (
                  <tr key={row.id} style={{ borderBottom: '0.5px solid #FFF3ED' }}>
                    <td style={{ padding: '7px 10px', color: '#666', whiteSpace: 'nowrap' }}>{row.tanggal}</td>
                    <td style={{ padding: '7px 10px', color: '#1A1A1A', fontWeight: 500 }}>{row.brand || '-'}</td>
                    <td style={{ padding: '7px 10px', textAlign: 'right', fontWeight: 600, color: '#1A1A1A', whiteSpace: 'nowrap' }}>
                      {fmtRp(row.omzet)}
                    </td>
                    <td style={{ padding: '7px 10px', textAlign: 'right', color: '#666' }}>
                      {fmt(pengunjungTokoOf(row.tanggal, visitorRows, scLockDays))}
                    </td>
                    <td style={{ padding: '7px 10px', textAlign: 'right', color: '#666' }}>
                      {fmt(row.pesanan_masuk)}
                    </td>
                    <td style={{
                      padding: '7px 10px', textAlign: 'right',
                      color: Number(row.cancel_rate) > 5 ? '#DC2626' : '#666',
                    }}>
                      {fmtPct(Number(row.cancel_rate || 0).toFixed(2))}
                    </td>
                    <td style={{
                      padding: '7px 10px', textAlign: 'right', whiteSpace: 'nowrap',
                      color: omzetBatalOf(row, filterPesanan) > 0 ? '#DC2626' : '#666',
                    }}>
                      {fmtRp(omzetBatalOf(row, filterPesanan))}
                    </td>
                    <td style={{ padding: '7px 10px', textAlign: 'right', color: '#666', whiteSpace: 'nowrap' }}>
                      {fmtRp(row.aov_order)}
                    </td>
                    <td style={{ padding: '7px 10px', textAlign: 'right', color: '#666' }}>
                      {fmtPct((() => {
                        const vis = pengunjungTokoOf(row.tanggal, visitorRows, scLockDays)
                        const orders = Number(row.pesanan_masuk) || 0
                        return vis > 0 ? (orders / vis * 100).toFixed(2) : Number(row.visitor_cvr || 0).toFixed(2)
                      })())}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {visibleRows.length < filtered.length && (
              <p style={{ margin: '10px 0 0', fontSize: 12, color: '#999', textAlign: 'center' }}>
                Menampilkan {visibleRows.length} dari {filtered.length} baris
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
