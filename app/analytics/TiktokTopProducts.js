'use client'
import { useEffect, useState } from 'react'
import ExportButtons from '../../components/ExportButtons'
import { ProductPdpCell } from '../../components/product-pdp-cell'
import { SectionCard, tdStyle, thStyle, ui } from '../../components/ui'
import { cachedFetchJson } from '../../lib/clientQueryCache'

const TOP_COUNT = 10
const HEADS = ['#', 'Produk', 'Terjual', 'Pesanan', 'GMV']
const fmt = (n) => (Number(n) || 0).toLocaleString('id-ID')
const fmtRp = (n) => 'Rp ' + Math.round(Number(n) || 0).toLocaleString('id-ID')

function fmtDateId(iso) {
  if (!iso) return ''
  return new Date(`${iso}T12:00:00+07:00`).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  })
}

const EXPORT_COLUMNS = [
  { label: 'Peringkat', value: (row) => row.rank },
  { label: 'Produk', key: 'name' },
  { label: 'SKU', value: (row) => (row.sellerSkus?.length ? row.sellerSkus.join(', ') : row.sku || '') },
  { label: 'ID Produk', key: 'id' },
  { label: 'Terjual', value: (row) => Number(row.qty) || 0 },
  { label: 'Pesanan', value: (row) => Number(row.orders) || 0 },
  { label: 'GMV', value: (row) => Math.round(Number(row.gmv) || 0) },
  { label: 'Link', key: 'pdpUrl' },
]

function SkeletonRows() {
  return Array.from({ length: TOP_COUNT }, (_, index) => (
    <tr key={index} aria-hidden="true">
      <td className="is-rank" />
      <td style={tdStyle('left')}>
        <div className="top-product-skeleton">
          <span className="skeleton top-product-skeleton-thumb" />
          <span className="skeleton skeleton-line top-product-skeleton-line" />
        </div>
      </td>
      <td style={tdStyle('right')} />
      <td style={tdStyle('right')} />
      <td style={tdStyle('right')} />
    </tr>
  ))
}

/**
 * Shop-wide best sellers for the TikTok Shop report, ranked by units sold.
 * Follows the report's date range; TikTok product analytics has no brand split.
 */
export default function TiktokTopProducts({ dateStart, dateEnd, brandFiltered = false }) {
  const [state, setState] = useState({ key: '', products: [], latest: '', error: '' })
  const [retryTick, setRetryTick] = useState(0)
  const key = `${dateStart}|${dateEnd}|${retryTick}`
  const loading = state.key !== key

  useEffect(() => {
    if (!dateStart || !dateEnd) return undefined
    let cancelled = false
    const params = new URLSearchParams({ dateStart, dateEnd })
    // The report restores its saved date range right after mount. Waiting a
    // beat keeps that from costing a second TikTok analytics call.
    const timer = setTimeout(() => {
      cachedFetchJson(`/api/tiktok-shop-top-products?${params}`, { ttl: 60_000 })
        .then((data) => {
          if (cancelled) return
          setState({
            key,
            products: (data.products || []).map((row, index) => ({ ...row, rank: index + 1 })),
            latest: data.latestAvailableDate || '',
            error: '',
          })
        })
        .catch((err) => {
          if (cancelled) return
          setState({ key, products: [], latest: '', error: err.message || 'Gagal memuat produk terlaris.' })
        })
    }, 150)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  const { products, latest, error } = state
  const firstLoad = loading && products.length === 0
  const notes = []
  if (!loading && latest && latest < dateEnd) {
    notes.push(`TikTok melaporkan analitik produk tersedia sampai ${fmtDateId(latest)}`)
  }
  if (brandFiltered) notes.push('Filter brand tidak berlaku di sini, produk dihitung untuk seluruh toko')

  return (
    <SectionCard>
      <div style={{
        display: 'flex', justifyContent: 'space-between',
        alignItems: 'flex-start', marginBottom: 16, gap: 12, flexWrap: 'wrap',
      }}>
        <div>
          <p style={{ margin: 0, fontWeight: 600, fontSize: 14, color: ui.ink }}>Produk terlaris</p>
          <p style={{ margin: '4px 0 0', fontSize: 12, color: ui.muted }}>
            {TOP_COUNT} produk dengan unit terjual terbanyak · analitik produk TikTok Shop, semua channel penjualan
          </p>
        </div>
        <ExportButtons
          filename="tiktok-shop-produk-terlaris"
          columns={EXPORT_COLUMNS}
          rows={products}
          disabled={loading || products.length === 0}
        />
      </div>

      {!loading && error ? (
        <div className="widget-retry-row">
          <p style={{ margin: 0, color: 'var(--status-negative)', fontSize: 13 }}>{error}</p>
          <button type="button" className="widget-retry" onClick={() => setRetryTick((n) => n + 1)}>
            Coba lagi
          </button>
        </div>
      ) : !loading && products.length === 0 ? (
        <div className="empty-state">
          <p className="empty-state-title">Belum ada produk terjual pada periode ini</p>
        </div>
      ) : (
        <div
          className={`table-scroll top-products-table${loading && !firstLoad ? ' is-refreshing' : ''}`}
          aria-busy={loading}
        >
          <table className="data-table">
            <thead>
              <tr>
                {HEADS.map((head) => (
                  <th
                    key={head}
                    className={head === '#' ? 'is-rank' : undefined}
                    style={thStyle(head === 'Produk' ? 'left' : 'right')}
                  >
                    {head}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {firstLoad ? <SkeletonRows /> : products.map((item) => (
                <tr key={item.id}>
                  <td className="is-rank">{item.rank}</td>
                  <td style={tdStyle('left', { nowrap: false })}>
                    <ProductPdpCell item={item} />
                  </td>
                  <td style={tdStyle('right', { strong: true })}>{fmt(item.qty)}</td>
                  <td style={tdStyle('right')}>{fmt(item.orders)}</td>
                  <td style={tdStyle('right', { strong: true })}>{fmtRp(item.gmv)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {notes.length ? (
        <p style={{ margin: '12px 0 0', fontSize: 12, color: ui.muted }}>{notes.join(' · ')}</p>
      ) : null}
    </SectionCard>
  )
}
