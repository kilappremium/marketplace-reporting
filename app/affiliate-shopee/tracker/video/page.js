'use client'
import TrackerForm from '../TrackerForm'

export default function VideoTrackerPage() {
  return (
    <TrackerForm
      title="Video making sales"
      hint="Tab Baru / Lama / Belum diklasifikasi. Status lama-baru hanya admin."
      endpoint="/api/affiliate-shopee/videos"
      statusTabs={[
        { id: 'baru', label: 'Baru' },
        { id: 'lama', label: 'Lama' },
        { id: 'none', label: 'Belum diklasifikasi' },
      ]}
      columns={[
        { key: 'periode_start', label: 'Tanggal', format: 'date' },
        { key: 'username', label: 'Username', input: true },
        { key: 'link_video', label: 'Link', input: true },
        { key: 'platform', label: 'Platform', input: true },
        { key: 'nama_produk', label: 'Produk', input: true },
        { key: 'view', label: 'View', input: true },
        { key: 'gmv', label: 'GMV', format: 'rp', input: true },
        { key: 'status_snapshot', label: 'Status' },
      ]}
    />
  )
}
