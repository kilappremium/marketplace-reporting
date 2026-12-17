'use client'
import TrackerForm from '../tracker/TrackerForm'

export default function VideoBaruPage() {
  return (
    <TrackerForm
      title="Video making sales baru"
      hint="Report video berstatus baru. Spreadsheet migrasi 1.029 video masuk tab Video lama."
      endpoint="/api/affiliate-shopee/videos"
      listQuery={{ master: '1' }}
      defaultStatus="baru"
      classifyOnSave="baru"
      statusTabs={[
        { id: 'baru', label: 'Baru' },
        { id: 'none', label: 'Belum diklasifikasi' },
      ]}
      reportColumns={[
        { key: 'tanggal_upload', label: 'Tanggal', format: 'date' },
        { key: 'username', label: 'Username' },
        { key: 'link_video', label: 'Link' },
        { key: 'platform', label: 'Platform' },
        { key: 'status_video', label: 'Status' },
      ]}
      columns={[
        { key: 'username', label: 'Username', input: true },
        { key: 'link_video', label: 'Link', input: true },
        { key: 'platform', label: 'Platform', input: true },
        { key: 'nama_produk', label: 'Produk', input: true },
        { key: 'view', label: 'View', input: true },
        { key: 'gmv', label: 'GMV', format: 'rp', input: true },
        { key: 'terjual', label: 'Terjual', input: true },
        { key: 'pesanan', label: 'Pesanan', input: true },
        { key: 'komisi', label: 'Komisi', format: 'rp', input: true },
      ]}
    />
  )
}
