'use client'
import TrackerForm from '../TrackerForm'

export default function ProdukTrackerPage() {
  return (
    <TrackerForm
      title="Performa produk harian"
      hint="Paste tabel produk AMS. Produk baru otomatis masuk master. Net profit butuh gross margin di Settings."
      endpoint="/api/affiliate-shopee/products"
      columns={[
        { key: 'tanggal', label: 'Tanggal', format: 'date' },
        { key: 'nama_produk', label: 'Produk', input: true },
        { key: 'sku', label: 'SKU', input: true },
        { key: 'gmv', label: 'GMV', format: 'rp', input: true },
        { key: 'pesanan', label: 'Pesanan', input: true },
        { key: 'komisi', label: 'Komisi', format: 'rp', input: true },
        { key: 'gross_margin_pct', label: 'Margin %' },
      ]}
    />
  )
}
