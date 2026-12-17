'use client'
import TrackerForm from '../tracker/TrackerForm'
import { SOCIAL_PLATFORMS } from '../../../lib/affiliate-shopee/parse'

export default function DashboardTrackerPage() {
  return (
    <TrackerForm
      title="Dashboard"
      hint="302 baris Dashboard spreadsheet (Agu–Sep). Form di bawah untuk input harian berikutnya."
      endpoint="/api/affiliate-shopee/dashboard"
      columns={[
        { key: 'tanggal', label: 'Tanggal', format: 'date' },
        { key: 'platform', label: 'Platform', input: true, options: SOCIAL_PLATFORMS },
        { key: 'username', label: 'Username', input: true },
        { key: 'link_video', label: 'Link', input: true },
        { key: 'nama_produk', label: 'Produk', input: true },
        { key: 'view', label: 'View', input: true },
        { key: 'gmv', label: 'GMV', format: 'rp', input: true },
        { key: 'terjual', label: 'Terjual', input: true },
      ]}
    />
  )
}
