'use client'

export default function MarketplaceEmpty({ title, subtitle }) {
  return (
    <div style={{ maxWidth: 1200, margin: '0 auto', fontFamily: 'sans-serif' }}>
      <div style={{
        background: '#fff',
        border: '1px solid #FFE0CC',
        borderRadius: 12,
        padding: 20,
        marginBottom: 16,
      }}>
        <p style={{ margin: 0, fontSize: 20, fontWeight: 700, color: '#1A1A1A' }}>{title}</p>
        <p style={{ margin: '6px 0 0', fontSize: 13, color: '#6B7280' }}>{subtitle}</p>
      </div>
      <div style={{
        background: '#fff',
        border: '1px solid #FFE0CC',
        borderRadius: 12,
        padding: '48px 24px',
        textAlign: 'center',
      }}>
        <p style={{ margin: 0, fontSize: 15, fontWeight: 600, color: '#1A1A1A' }}>
          Belum terhubung
        </p>
        <p style={{
          margin: '8px 0 0',
          fontSize: 13,
          color: '#6B7280',
          maxWidth: 420,
          marginLeft: 'auto',
          marginRight: 'auto',
        }}>
          Channel ini belum dikoneksikan. Data marketplace yang sudah aktif ada di menu Shopee.
        </p>
      </div>
    </div>
  )
}
