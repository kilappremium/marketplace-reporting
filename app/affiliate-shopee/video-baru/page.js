'use client'
import TrackerForm from '../tracker/TrackerForm'

export default function VideoBaruPage() {
  return (
    <TrackerForm
      title="Video making sales baru"
      hint="Paste performa video making sales baru. Baris tanpa status masuk tab Belum diklasifikasi. Status video hanya admin."
      endpoint="/api/affiliate-shopee/videos"
      defaultStatus="baru"
      classifyOnSave="baru"
      statusTabs={[
        { id: 'baru', label: 'Baru' },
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
        { key: 'terjual', label: 'Terjual', input: true },
        { key: 'pesanan', label: 'Pesanan', input: true },
        { key: 'komisi', label: 'Komisi', format: 'rp', input: true },
        { key: 'status_snapshot', label: 'Status' },
      ]}
    />
  )
}
