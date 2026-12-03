export default function Loading() {
  return (
    <div role="status" aria-live="polite" style={{ padding: '8px 0 24px' }}>
      <p style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>
        Memuat halaman
      </p>
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))',
        gap: 14,
        marginBottom: 18,
      }}>
        <div className="skeleton-block" />
        <div className="skeleton-block" />
        <div className="skeleton-block" />
      </div>
      <div className="skeleton-block" style={{ minHeight: 220 }} />
    </div>
  )
}
