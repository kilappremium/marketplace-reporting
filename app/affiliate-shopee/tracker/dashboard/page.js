'use client'
import TrackerForm from '../TrackerForm'

export default function DashboardTrackerPage() {
  return (
    <TrackerForm
      title="Dashboard AMS harian"
      hint="Copy angka dari dashboard Shopee AMS. Default tanggal kemarin. Paste TSV banyak hari sekaligus."
      endpoint="/api/affiliate-shopee/dashboard"
      columns={[
        { key: 'tanggal', label: 'Tanggal', format: 'date' },
        { key: 'gmv', label: 'GMV', format: 'rp', input: true },
        { key: 'pesanan', label: 'Pesanan', input: true },
        { key: 'produk_terjual', label: 'Produk terjual', input: true },
        { key: 'klik', label: 'Klik', input: true },
        { key: 'komisi', label: 'Komisi', format: 'rp', input: true },
        { key: 'affiliate_aktif', label: 'Affiliate aktif', input: true },
      ]}
    />
  )
}
