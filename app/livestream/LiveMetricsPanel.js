'use client'
import { useEffect, useMemo, useState } from 'react'
import {
  Clock3,
  Eye,
  Gauge,
  HeartPulse,
  MousePointerClick,
  Percent,
  Receipt,
  ShoppingBag,
  Video,
  Wallet,
} from 'lucide-react'
import ExportButtons, { SUMMARY_COLUMNS, summaryRow } from '../../components/ExportButtons'
import { KpiStage, ui } from '../../components/ui'
import { ProductPdpCell } from '../../components/product-pdp-cell'
import { computeLiveMetrics, growthPct, LIVE_DAILY_COLUMNS, liveDailyRows, liveWindowsFromSessions } from '../../lib/liveMetrics'
import { rangeDayCount } from '../../lib/marketplace/pengunjungPeriode'

const fmt = (n) => (!n && n !== 0) ? '-' : Number(n).toLocaleString('id-ID')
const fmtRp = (n) => (!n && n !== 0) ? '-' : 'Rp ' + Number(n).toLocaleString('id-ID')
const fmtPct = (n) => (!n && n !== 0) ? '-' : Number(n).toFixed(2) + '%'

export function applyOfficialLive(base, official) {
  if (!(Number(official?.gmv) > 0)) return base
  const gmv = Number(official.gmv) || 0
  const pesanan = Number(official.skuOrders) || 0
  return {
    ...base,
    gmv,
    pesanan,
    ctr: Number(official.ctr) || 0,
    ctor: Number(official.ctor) || 0,
    unitsSold: Number(official.unitsSold) || 0,
    aov: pesanan > 0 ? gmv / pesanan : 0,
    cvr: base.views > 0 ? (pesanan / base.views) * 100 : 0,
    gpm: base.views > 0 ? (gmv / base.views) * 1000 : 0,
    official: true,
  }
}

export default function LiveMetricsPanel({
  rows = [],
  prevRows = [],
  platform = '',
  official = null,
  officialPrev = null,
  days = 0,
  windows = null,
}) {
  const metrics = useMemo(() => applyOfficialLive(computeLiveMetrics(rows), official), [rows, official])
  const prev = useMemo(() => applyOfficialLive(computeLiveMetrics(prevRows), officialPrev), [prevRows, officialPrev])
  const dateStart = useMemo(() => (
    rows.reduce((min, row) => (!min || row.tanggal < min ? row.tanggal : min), '')
  ), [rows])
  const dateEnd = useMemo(() => (
    rows.reduce((max, row) => (!max || row.tanggal > max ? row.tanggal : max), '')
  ), [rows])
  const shownStart = official?.dateStart || dateStart
  const shownEnd = official?.dateEnd || dateEnd
  const compareDays = Number(days) > 0 ? Number(days) : rangeDayCount(shownStart, shownEnd)
  const derivedWindows = useMemo(() => liveWindowsFromSessions(rows), [rows])
  const liveWindows = windows || derivedWindows
  const scopedWindows = platform === 'Shopee' || !official
  const windowsToSend = scopedWindows ? liveWindows : []
  const windowsKey = windowsToSend.map((item) => `${item.start}-${item.end}`).join(',')

  const [products, setProducts] = useState([])
  const [skus, setSkus] = useState([])
  const [productMsg, setProductMsg] = useState('')
  const [productLoading, setProductLoading] = useState(false)

  useEffect(() => {
    if (!shownStart || !shownEnd || ((platform === 'Shopee' || !official) && !rows.length)) {
      setProducts([])
      setSkus([])
      setProductMsg('')
      return undefined
    }
    const ac = new AbortController()
    let ignore = false
    setProductLoading(true)
    setProductMsg('')
    const load = async (attempt) => {
      try {
        const res = await fetch('/api/live-top-products', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            platform,
            dateStart: shownStart,
            dateEnd: shownEnd,
            windows: windowsToSend,
          }),
          signal: ac.signal,
        })
        const data = await res.json().catch(() => ({}))
        if (ignore || ac.signal.aborted) return
        if (!res.ok || data.error) throw new Error(data.error || 'Gagal memuat produk terlaris')
        setProducts(data.products || [])
        setSkus(data.skus || [])
        setProductMsg(data.message || '')
      } catch (error) {
        if (ignore || ac.signal.aborted || error.name === 'AbortError') return
        if (attempt < 1) {
          await new Promise((resolve) => setTimeout(resolve, 600))
          if (ignore || ac.signal.aborted) return
          return load(attempt + 1)
        }
        setProducts([])
        setSkus([])
        setProductMsg(error.message || 'Gagal memuat produk terlaris')
      }
    }
    load(0).finally(() => {
      if (!ignore) setProductLoading(false)
    })
    return () => {
      ignore = true
      ac.abort()
    }
  }, [platform, shownStart, shownEnd, windowsKey, official])

  const cards = [
    {
      label: 'GMV',
      value: fmtRp(Math.round(metrics.gmv)),
      growth: growthPct(metrics.gmv, prev.gmv),
      icon: Wallet,
      color: 'var(--accent-hover)',
    },
    {
      label: 'CTR',
      value: fmtPct(metrics.ctr),
      growth: growthPct(metrics.ctr, prev.ctr),
      icon: MousePointerClick,
      color: 'var(--accent-primary)',
    },
    {
      label: platform === 'Shopee' ? 'ERR Shopee' : 'ERR TikTok',
      value: fmtPct(metrics.err),
      growth: growthPct(metrics.err, prev.err),
      icon: HeartPulse,
      color: 'var(--text-secondary)',
    },
    {
      label: 'Views',
      value: fmt(Math.round(metrics.views)),
      growth: growthPct(metrics.views, prev.views),
      icon: Eye,
      color: 'var(--status-positive)',
    },
    {
      label: 'GPM',
      value: fmtRp(Math.round(metrics.gpm)),
      growth: growthPct(metrics.gpm, prev.gpm),
      icon: Gauge,
      color: 'var(--accent-hover)',
    },
    {
      label: 'CVR',
      value: fmtPct(metrics.cvr),
      growth: growthPct(metrics.cvr, prev.cvr),
      icon: Percent,
      color: 'var(--accent-primary)',
    },
    {
      label: 'Jumlah Pesanan',
      value: fmt(Math.round(metrics.pesanan)),
      growth: growthPct(metrics.pesanan, prev.pesanan),
      icon: ShoppingBag,
      color: 'var(--accent-primary)',
    },
    {
      label: 'Jumlah Sesi',
      value: fmt(metrics.sesi),
      growth: growthPct(metrics.sesi, prev.sesi),
      icon: Video,
      color: 'var(--accent-primary)',
    },
    {
      label: 'Durasi Live',
      value: `${fmt(Number(metrics.durasi.toFixed(1)))} jam`,
      growth: growthPct(metrics.durasi, prev.durasi),
      icon: Clock3,
      color: 'var(--status-info)',
    },
    {
      label: 'AOV',
      value: fmtRp(Math.round(metrics.aov)),
      growth: growthPct(metrics.aov, prev.aov),
      icon: Receipt,
      color: 'var(--accent-hover)',
    },
  ]

  return (
    <div style={{ marginBottom: 20 }}>
      <KpiStage
        days={compareDays}
        lead={cards[0]}
        items={cards.slice(1)}
      />

      <div className="glass-box" style={{ padding: 22 }}>
        <div className="widget-head">
          <h2 className="widget-title">Produk terlaris</h2>
          <ExportButtons
            filename={platform === 'TikTok Shop' ? 'tiktok-live-produk' : 'shopee-live-produk'}
            sheets={[
              {
                name: 'Ringkasan',
                columns: SUMMARY_COLUMNS,
                rows: [
                  summaryRow('GMV', metrics.gmv, prev.gmv, growthPct(metrics.gmv, prev.gmv)),
                  summaryRow('CTR %', metrics.ctr, prev.ctr, growthPct(metrics.ctr, prev.ctr)),
                  summaryRow(platform === 'Shopee' ? 'ERR Shopee %' : 'ERR TikTok %', metrics.err, prev.err, growthPct(metrics.err, prev.err)),
                  summaryRow('Views', metrics.views, prev.views, growthPct(metrics.views, prev.views)),
                  summaryRow('GPM', metrics.gpm, prev.gpm, growthPct(metrics.gpm, prev.gpm)),
                  summaryRow('CVR %', metrics.cvr, prev.cvr, growthPct(metrics.cvr, prev.cvr)),
                  summaryRow('Jumlah pesanan', metrics.pesanan, prev.pesanan, growthPct(metrics.pesanan, prev.pesanan)),
                  summaryRow('Jumlah sesi', metrics.sesi, prev.sesi, growthPct(metrics.sesi, prev.sesi)),
                  summaryRow('Durasi jam', metrics.durasi, prev.durasi, growthPct(metrics.durasi, prev.durasi)),
                  summaryRow('AOV', metrics.aov, prev.aov, growthPct(metrics.aov, prev.aov)),
                ],
              },
              {
                name: 'Harian',
                columns: LIVE_DAILY_COLUMNS,
                rows: liveDailyRows(rows),
              },
              {
                name: 'Produk',
                columns: [
                  { label: 'Peringkat', value: (_row, index) => index + 1 },
                  { label: 'Produk', value: (row) => row.name || '' },
                  { label: 'Terjual', value: (row) => Number(row.qty) || 0 },
                  ...(platform === 'TikTok Shop' ? [{ label: 'Pesanan SKU', value: (row) => Number(row.skuOrders || row.orders) || 0 }] : []),
                  { label: 'GMV', value: (row) => Math.round(Number(row.gmv) || 0) },
                  ...(platform === 'TikTok Shop' ? [{ label: 'Take Rate %', value: (row) => row.takeRate == null ? '' : Number(row.takeRate) }] : []),
                ],
                rows: products,
              },
              {
                name: 'SKU',
                columns: [
                  { label: 'Peringkat', value: (_row, index) => index + 1 },
                  { label: 'SKU', value: (row) => row.sku || row.name || '' },
                  { label: 'Terjual', value: (row) => Number(row.qty) || 0 },
                  { label: 'GMV', value: (row) => Math.round(Number(row.gmv) || 0) },
                  { label: 'Take Rate %', value: (row) => row.takeRate == null ? '' : Number(row.takeRate) },
                ],
                rows: skus,
              },
            ]}
            disabled={productLoading && !products.length && !skus.length}
          />
        </div>
        {productLoading ? (
          <p style={{ margin: 0, fontSize: 13, color: ui.muted }}>Memuat produk terlaris...</p>
        ) : products.length === 0 ? (
          <p style={{ margin: 0, fontSize: 13, color: ui.muted }}>{productMsg || 'Belum ada data produk terlaris untuk filter ini.'}</p>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  {(platform === 'TikTok Shop'
                    ? ['#', 'Produk', 'Terjual', 'Pesanan SKU', 'GMV', 'Take Rate']
                    : ['#', 'Produk', 'Terjual', 'GMV']
                  ).map((head) => (
                    <th key={head} className={head === '#' ? 'is-rank' : undefined} style={{
                      textAlign: head === 'Produk' ? 'left' : 'right',
                      padding: '10px 12px',
                      color: ui.muted,
                      fontWeight: 600,
                      fontSize: 12,
                      borderBottom: `1px solid ${ui.line}`,
                    }}>{head}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {products.map((item, idx) => (
                  <tr key={item.id || item.name} style={{ borderBottom: `0.5px solid ${ui.line}` }}>
                    <td className="is-rank">{idx + 1}</td>
                    <td style={{ padding: '10px 12px' }}>
                      <ProductPdpCell item={item} />
                    </td>
                    <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 500 }}>{fmt(item.qty)}</td>
                    {platform === 'TikTok Shop' && (
                      <td style={{ padding: '10px 12px', textAlign: 'right' }}>{fmt(item.skuOrders || item.orders)}</td>
                    )}
                    <td style={{ padding: '10px 12px', textAlign: 'right' }}>{fmtRp(Math.round(item.gmv))}</td>
                    {platform === 'TikTok Shop' && (
                      <td style={{ padding: '10px 12px', textAlign: 'right' }}>
                        {item.takeRate == null ? '-' : fmtPct(item.takeRate)}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {platform === 'TikTok Shop' && !productLoading && skus.length > 0 && (
          <div style={{ marginTop: 20 }}>
            <p style={{ margin: '0 0 10px', fontSize: 13, fontWeight: 600, color: ui.ink }}>SKU terlaris di live</p>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    {['#', 'SKU', 'Terjual', 'GMV', 'Take Rate'].map((head) => (
                      <th key={head} className={head === '#' ? 'is-rank' : undefined} style={{
                        textAlign: head === 'SKU' ? 'left' : 'right',
                        padding: '10px 12px',
                        color: ui.muted,
                        fontWeight: 600,
                        fontSize: 12,
                        borderBottom: `1px solid ${ui.line}`,
                      }}>{head}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {skus.map((item, idx) => (
                    <tr key={item.id || item.sku} style={{ borderBottom: `0.5px solid ${ui.line}` }}>
                      <td className="is-rank">{idx + 1}</td>
                      <td style={{ padding: '10px 12px' }}>
                        <ProductPdpCell item={item} />
                      </td>
                      <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 500 }}>{fmt(item.qty)}</td>
                      <td style={{ padding: '10px 12px', textAlign: 'right' }}>{fmtRp(Math.round(item.gmv))}</td>
                      <td style={{ padding: '10px 12px', textAlign: 'right' }}>
                        {item.takeRate == null ? '-' : fmtPct(item.takeRate)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
