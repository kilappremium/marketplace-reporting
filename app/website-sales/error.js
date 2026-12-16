'use client'

export default function WebsiteSalesError({ error, reset }) {
  return (
    <div className="widget-card" style={{ padding: 32, textAlign: 'center', maxWidth: 520, margin: '24px auto' }}>
      <p className="text-panel-title" style={{ margin: '0 0 8px' }}>Website Report Gagal Dimuat</p>
      <p style={{ margin: '0 0 16px', fontSize: 13, color: 'var(--text-muted)' }}>
        {error?.message || 'Muat ulang halaman ini tanpa meninggalkan dashboard.'}
      </p>
      <button type="button" className="btn-primary" onClick={() => reset()}>
        Coba lagi
      </button>
    </div>
  )
}
