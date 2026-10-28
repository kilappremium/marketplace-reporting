'use client'
import { useEffect, useState } from 'react'
import AnalyticsBoard from '../AnalyticsBoard'

export default function TiktokShopMarketplacePage() {
  const [status, setStatus] = useState(null)
  const [syncing, setSyncing] = useState(false)
  const [syncMsg, setSyncMsg] = useState('')

  useEffect(() => {
    fetch('/api/tiktok-shop-auth?action=status')
      .then((res) => res.json())
      .then(setStatus)
      .catch(() => setStatus({ connected: false }))
  }, [])

  async function syncOrders() {
    setSyncing(true)
    setSyncMsg('')
    try {
      const res = await fetch('/api/tiktok-shop-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      })
      const json = await res.json()
      if (json.error) throw new Error(json.error)
      setSyncMsg(json.message || 'Sync selesai')
      window.location.reload()
    } catch (err) {
      setSyncMsg(err.message)
    }
    setSyncing(false)
  }

  if (!status) {
    return <p style={{ padding: 24, color: '#6B7280' }}>Memuat koneksi TikTok Shop...</p>
  }

  if (!status.connected) {
    return (
      <div style={{ maxWidth: 1200, margin: '0 auto', fontFamily: 'sans-serif' }}>
        <div style={{
          background: '#fff', border: '1px solid #FFE0CC', borderRadius: 12,
          padding: 20, marginBottom: 16,
        }}>
          <p style={{ margin: 0, fontSize: 20, fontWeight: 700, color: '#1A1A1A' }}>TikTok Shop</p>
          <p style={{ margin: '6px 0 0', fontSize: 13, color: '#6B7280' }}>
            Laporan penjualan TikTok Shop terpisah dari Shopee dan website Shopify.
          </p>
        </div>
        <div style={{
          background: '#fff', border: '1px solid #FFE0CC', borderRadius: 12,
          padding: '48px 24px', textAlign: 'center',
        }}>
          <p style={{ margin: 0, fontSize: 15, fontWeight: 600, color: '#1A1A1A' }}>
            Belum terhubung
          </p>
          <p style={{
            margin: '8px auto 16px', fontSize: 13, color: '#6B7280', maxWidth: 420,
          }}>
            App Key sudah ada di server. Authorize akun seller TikTok Shop, lalu sync pesanan.
          </p>
          <a
            href="/tiktok-shop-auth"
            style={{
              display: 'inline-block', padding: '10px 18px', borderRadius: 8,
              background: '#FE2C55', color: '#fff', fontWeight: 700, fontSize: 13,
              textDecoration: 'none',
            }}
          >
            Hubungkan TikTok Shop
          </a>
        </div>
      </div>
    )
  }

  return (
    <div>
      <div style={{
        maxWidth: 1200, margin: '0 auto 12px', fontFamily: 'sans-serif',
        display: 'flex', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap',
      }}>
        <button
          type="button"
          onClick={syncOrders}
          disabled={syncing}
          style={{
            padding: '8px 14px', borderRadius: 8, fontSize: 13, fontWeight: 600,
            border: '1.5px solid #FE2C55', background: '#fff', color: '#FE2C55',
            cursor: syncing ? 'default' : 'pointer',
          }}
        >
          {syncing ? 'Sync pesanan...' : 'Sync pesanan TikTok Shop'}
        </button>
      </div>
      {syncMsg ? (
        <p style={{ maxWidth: 1200, margin: '0 auto 12px', fontSize: 12, color: '#6B7280' }}>
          {syncMsg}
        </p>
      ) : null}
      <AnalyticsBoard lockedChannel="TikTok" />
    </div>
  )
}
