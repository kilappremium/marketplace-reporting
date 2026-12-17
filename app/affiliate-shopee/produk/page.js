'use client'
import TrackerForm from '../tracker/TrackerForm'

export default function ProdukTrackerPage() {
  return (
    <TrackerForm
      title="Produk"
      hint="Paste performa per produk. Tanpa gross margin, Net Profit tampil sebagai belum diisi."
      endpoint="/api/affiliate-shopee/products"
      columns={[
        { key: 'tanggal', label: 'Tanggal', format: 'date' },
        { key: 'nama_produk', label: 'Produk', input: true },
        { key: 'gmv', label: 'GMV', format: 'rp', input: true },
        { key: 'terjual', label: 'Terjual', input: true },
        { key: 'pesanan', label: 'Pesanan', input: true },
        { key: 'komisi', label: 'Komisi', format: 'rp', input: true },
        { key: 'klik', label: 'Klik', input: true },
        { key: 'gross_margin_pct', label: 'Margin %' },
      ]}
    />
  )
}
