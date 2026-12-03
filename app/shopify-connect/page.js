'use client'
import { useEffect, useState } from 'react'

export default function ShopifyConnectPage() {
  const [shop, setShop] = useState('j99gnr-52.myshopify.com')
  const [error, setError] = useState('')

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const fromQuery = params.get('error')
    if (fromQuery) setError(fromQuery)
  }, [])

  function handleConnect(event) {
    event.preventDefault()
    setError('')
    const value = String(shop || '').trim()
    if (!value) {
      setError('Isi domain toko Shopify. Contoh: namatoko.myshopify.com')
      return
    }
    window.location.href = `/api/marketplace/connect?provider=shopify&shop=${encodeURIComponent(value)}`
  }

  return (
    <div style={{ maxWidth: 560, margin: '40px auto', fontFamily: 'sans-serif', padding: '0 16px' }}>
      <div style={{ background: '#3D5A1F', borderRadius: 12, padding: '20px 24px', marginBottom: 20, color: '#fff' }}>
        <p style={{ margin: 0, fontSize: 20, fontWeight: 600 }}>Hubungkan Shopify</p>
        <p style={{ margin: '6px 0 0', fontSize: 13, opacity: 0.85 }}>
          Authorize app Kilap Premium Reporting ke toko. Pesanan masuk Website Sales, dan laporan sesi butuh izin read_reports.
        </p>
      </div>

      <div style={{ background: '#F7FEE7', border: '1px solid #D9F99D', borderRadius: 12, padding: '12px 16px', marginBottom: 16, fontSize: 13, color: '#3F6212' }}>
        Di Partner Dashboard app itu, daftarkan Redirect URL persis:
        <div style={{ marginTop: 8, fontFamily: 'monospace', fontSize: 12, wordBreak: 'break-all' }}>
          https://reporting.kilappremium.com/api/shopify/callback
        </div>
      </div>

      {error ? (
        <div style={{ background: '#FEE2E2', border: '1px solid #FECACA', borderRadius: 8, padding: '12px 16px', marginBottom: 16, color: '#991B1B', fontSize: 13 }}>
          {error}
        </div>
      ) : null}

      <form onSubmit={handleConnect} style={{ background: '#fff', border: '1px solid #E5E7EB', borderRadius: 12, padding: 20 }}>
        <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#374151', marginBottom: 6 }}>
          Domain toko
        </label>
        <input
          value={shop}
          onChange={(e) => setShop(e.target.value)}
          placeholder="namatoko.myshopify.com"
          style={{
            width: '100%', boxSizing: 'border-box', padding: '10px 12px', borderRadius: 8,
            border: '1px solid #D1D5DB', fontSize: 14, marginBottom: 14,
          }}
        />
        <button
          type="submit"
          style={{
            padding: '10px 18px', borderRadius: 8, border: 'none',
            background: '#96BF48', color: '#1A1A1A', fontWeight: 600, fontSize: 13, cursor: 'pointer',
          }}
        >
          Authorize di Shopify
        </button>
        <a href="/website-sales" style={{
          display: 'inline-block', marginLeft: 12, fontSize: 13, color: '#3D5A1F', fontWeight: 600,
        }}>
          Kembali ke Website Sales Report
        </a>
      </form>
    </div>
  )
}
