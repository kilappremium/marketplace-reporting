'use client'
import TrackerForm from '../tracker/TrackerForm'

export default function ProdukTrackerPage() {
  return (
    <TrackerForm
      title="Produk"
      hint="50 produk master dari spreadsheet. Form di bawah untuk input performa harian."
      endpoint="/api/affiliate-shopee/products"
      listQuery={{ master: '1' }}
      reportColumns={[
        { key: 'nama_produk', label: 'Produk' },
        { key: 'sku', label: 'SKU' },
        { key: 'item_id', label: 'Item ID' },
        { key: 'gross_margin_pct', label: 'Margin %' },
      ]}
      columns={[
        { key: 'nama_produk', label: 'Produk', input: true },
        { key: 'gmv', label: 'GMV', format: 'rp', input: true },
        { key: 'terjual', label: 'Terjual', input: true },
        { key: 'pesanan', label: 'Pesanan', input: true },
        { key: 'komisi', label: 'Komisi', format: 'rp', input: true },
        { key: 'klik', label: 'Klik', input: true },
      ]}
    />
  )
}
