'use client'
import TrackerForm from '../tracker/TrackerForm'

export default function VideoLamaPage() {
  return (
    <TrackerForm
      title="Video making sales lama"
      hint="Paste performa video making sales lama. Admin bisa pindahkan ke Baru jika salah klasifikasi."
      endpoint="/api/affiliate-shopee/videos"
      defaultStatus="lama"
      classifyOnSave="lama"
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
