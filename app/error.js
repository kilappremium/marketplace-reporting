'use client'

export default function AppError({ error, reset }) {
  return (
    <div style={{ padding: 48, textAlign: 'center' }}>
      <p style={{ margin: '0 0 8px', fontSize: 16, fontWeight: 600 }}>Halaman gagal dimuat</p>
      <p style={{ margin: '0 0 16px', fontSize: 13, color: 'var(--text-muted)' }}>
        {error?.message || 'Coba lagi tanpa menutup tab.'}
      </p>
      <button type="button" className="btn-primary" onClick={() => reset()}>
        Coba lagi
      </button>
    </div>
  )
}
