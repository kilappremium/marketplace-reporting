'use client'
import { useEffect, useRef, useState } from 'react'

export default function ShopeeAuthPage() {
  const [step, setStep] = useState(1)
  const [authUrl, setAuthUrl] = useState('')
  const [code, setCode] = useState('')
  const [shopId, setShopId] = useState('')
  const [result, setResult] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState(null)
  const exchanging = useRef(false)

  useEffect(() => {
    fetch('/api/shopee-auth?action=status')
      .then((res) => res.json())
      .then(setStatus)
      .catch(() => {})
  }, [])

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const codeParam = params.get('code')
    const shopIdParam = params.get('shop_id')
    if (codeParam && shopIdParam && !code) {
      setCode(codeParam)
      setShopId(shopIdParam)
      setStep(3)
    }
  }, [code])

  useEffect(() => {
    if (!code || !shopId || result || exchanging.current) return
    exchanging.current = true
    setLoading(true)
    setError('')
    fetch(
      '/api/shopee-auth?action=exchange_token' +
        `&code=${encodeURIComponent(code)}&shop_id=${encodeURIComponent(shopId)}`
    )
      .then((res) => res.json())
      .then((json) => {
        if (json.error) throw new Error(json.error)
        setResult(json)
        setStep(4)
      })
      .catch((err) => {
        exchanging.current = false
        setError(err.message)
      })
      .finally(() => setLoading(false))
  }, [code, shopId, result])

  async function generateAuthUrl() {
    setLoading(true)
    setError('')
    try {
      const res = await fetch('/api/shopee-auth?action=get_url')
      const json = await res.json()
      if (json.error) throw new Error(json.error)
      setAuthUrl(json.auth_url)
      setStep(2)
    } catch (err) {
      setError(err.message)
    }
    setLoading(false)
  }

  return (
    <div style={{ maxWidth: 600, margin: '40px auto', fontFamily: 'sans-serif', padding: '0 16px' }}>
      <div style={{ background: 'var(--accent-primary)', borderRadius: 12, padding: '20px 24px', marginBottom: 24, color: 'var(--primary-foreground)' }}>
        <p style={{ margin: 0, fontSize: 20, fontWeight: 600 }}>Shopee Ads API</p>
        <p style={{ margin: 0, fontSize: 13, opacity: 0.8 }}>
          Authorize app Ads khusus ke toko. Koneksi penjualan tidak diganti.
        </p>
      </div>

      <div style={{ background: '#FEF3C7', border: '1px solid #FCD34D', borderRadius: 12, padding: '12px 16px', marginBottom: 16, fontSize: 13, color: '#92400E' }}>
        <p style={{ margin: '0 0 8px', fontWeight: 600 }}>Jangan login pakai akun Partner Console</p>
        <p style={{ margin: '0 0 8px' }}>
          Halaman Shopee yang muncul adalah login <strong>Seller / akun toko</strong>
          {' '}(<span style={{ fontFamily: 'monospace' }}>account.seller.shopee.com</span>),
          bukan Open Platform.
        </p>
        <p style={{ margin: 0 }}>
          Pakai email/HP + password yang dipakai masuk <strong>Seller Centre toko Kilap</strong>
          {' '}(seller.shopee.co.id), sama seperti toko yang sudah terhubung ke dashboard penjualan.
        </p>
      </div>

      {status && (
        <div style={{ background: 'var(--accent-soft)', border: '1px solid var(--border-default)', borderRadius: 12, padding: '12px 16px', marginBottom: 16, fontSize: 13, color: '#993C1D' }}>
          <p style={{ margin: '0 0 4px' }}>
            Partner ID Ads: <strong>{status.ads_partner_id || '-'}</strong>
          </p>
          <p style={{ margin: '0 0 4px' }}>
            Partner Key: {status.has_partner_key ? 'sudah diisi di server' : 'belum diisi di server'}
          </p>
          <p style={{ margin: 0 }}>
            Status toko:{' '}
            {status.connected
              ? `terhubung · shop ${status.shop_id}`
              : 'belum authorize app Ads'}
          </p>
        </div>
      )}

      {error && (
        <div style={{ background: '#FEE2E2', border: '1px solid #FECACA', borderRadius: 8, padding: '12px 16px', marginBottom: 16, color: '#991B1B', fontSize: 13 }}>
          {error}
        </div>
      )}

      {step >= 1 && (
        <div style={{ background: '#fff', border: '1px solid var(--border-default)', borderRadius: 12, padding: 20, marginBottom: 16 }}>
          <p style={{ margin: '0 0 4px', fontWeight: 600, fontSize: 14, color: '#1A1A1A' }}>
            Langkah 1 — Buat URL otorisasi
          </p>
          <p style={{ margin: '0 0 16px', fontSize: 13, color: '#999' }}>
            Pakai Partner ID app Ads, bukan app penjualan.
          </p>
          <button onClick={generateAuthUrl} disabled={loading || step > 1}
            style={{ padding: '10px 24px', borderRadius: 8, border: 'none', background: step > 1 ? '#E5E7EB' : 'var(--accent-primary)', color: step > 1 ? '#999' : 'var(--primary-foreground)', cursor: step > 1 ? 'default' : 'pointer', fontSize: 13, fontWeight: 600 }}>
            {loading && step === 1 ? 'Membuat URL' : step > 1 ? 'URL otorisasi dibuat' : 'Buat URL otorisasi'}
          </button>
        </div>
      )}

      {step >= 2 && (
        <div style={{ background: '#fff', border: '1px solid var(--border-default)', borderRadius: 12, padding: 20, marginBottom: 16 }}>
          <p style={{ margin: '0 0 4px', fontWeight: 600, fontSize: 14, color: '#1A1A1A' }}>
            Langkah 2 — Login akun seller, lalu Authorize
          </p>
          <p style={{ margin: '0 0 16px', fontSize: 13, color: '#999' }}>
            Login dengan akun Seller Centre Kilap, bukan akun yang dipakai buka open.shopee.com.
          </p>
          <a href={authUrl} rel="noreferrer"
            style={{ display: 'inline-block', padding: '10px 24px', borderRadius: 8, background: '#EE4D2D', color: '#fff', textDecoration: 'none', fontSize: 13, fontWeight: 600, marginBottom: 12 }}>
            Login Seller & Authorize App Ads
          </a>
        </div>
      )}

      {step >= 3 && !result && (
        <div style={{ background: '#fff', border: '1px solid var(--border-default)', borderRadius: 12, padding: 20, marginBottom: 16 }}>
          <p style={{ margin: '0 0 4px', fontWeight: 600, fontSize: 14, color: '#1A1A1A' }}>
            Langkah 3 — Menyimpan koneksi Ads
          </p>
          <p style={{ margin: 0, fontSize: 13, color: '#666' }}>
            {loading ? 'Menyimpan token app Ads ke dashboard' : 'Kode authorize sudah diterima'}
          </p>
        </div>
      )}

      {step >= 4 && result && (
        <div style={{ background: 'var(--status-positive-bg)', border: '2px solid var(--status-positive)', borderRadius: 12, padding: 20 }}>
          <p style={{ margin: '0 0 8px', fontWeight: 600, fontSize: 14, color: '#166534' }}>
            App Ads terhubung
          </p>
          <p style={{ margin: '0 0 16px', fontSize: 13, color: '#166534' }}>
            Shop {result.shop_id} sudah tersimpan. Data iklan bisa di-sync dari halaman Ads.
          </p>
          <a href="/ads"
            style={{ display: 'inline-block', padding: '10px 24px', borderRadius: 8, background: '#166534', color: '#fff', textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>
            Buka Ads Reporting
          </a>
        </div>
      )}
    </div>
  )
}
