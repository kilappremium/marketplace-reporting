'use client'

export default function TiktokAffiliatePage() {
  return (
    <div style={{
      maxWidth: 1280,
      margin: '0 auto',
      padding: '4px 4px 40px',
      fontFamily: 'sans-serif',
    }}>
      <div style={{
        background: '#fff',
        border: '1px solid #F0E4DC',
        borderRadius: 12,
        padding: 20,
        marginBottom: 16,
      }}>
        <p style={{ margin: 0, fontSize: 20, fontWeight: 700, color: '#1A1A1A' }}>
          TikTok Affiliate
        </p>
        <p style={{ margin: '6px 0 0', fontSize: 13, color: '#6B7280' }}>
          Laporan affiliate TikTok terpisah dari Shopee AMS.
        </p>
      </div>
      <div style={{
        background: '#fff',
        border: '1px solid #F0E4DC',
        borderRadius: 12,
        padding: '48px 24px',
        textAlign: 'center',
      }}>
        <p style={{ margin: 0, fontSize: 15, fontWeight: 600, color: '#1A1A1A' }}>
          Belum ada data TikTok Affiliate
        </p>
        <p style={{ margin: '8px 0 0', fontSize: 13, color: '#6B7280', maxWidth: 420, marginLeft: 'auto', marginRight: 'auto' }}>
          Halaman ini siap dipakai khusus TikTok. Data Shopee Affiliate tetap di menu Shopee.
        </p>
      </div>
    </div>
  )
}
