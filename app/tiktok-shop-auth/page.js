'use client'
import { useEffect, useRef, useState } from 'react'

export default function TiktokShopAuthPage() {
  const [status, setStatus] = useState(null)
  const [authUrl, setAuthUrl] = useState('')
  const [pasted, setPasted] = useState('')
  const [result, setResult] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const exchanging = useRef(false)

  function applySuccess(json) {
    setResult(json)
    setStatus((prev) => ({
      ...prev,
      connected: true,
      shop_id: json.shop_id,
      shop_name: json.shop_name,
    }))
  }

  async function exchangeCode(code) {
    const res = await fetch('/api/tiktok-shop-auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code }),
    })
    const json = await res.json()
    if (json.error) throw new Error(json.error)
    applySuccess(json)
  }

  useEffect(() => {
    fetch('/api/tiktok-shop-auth?action=status')
      .then((res) => res.json())
      .then(setStatus)
      .catch(() => {})
  }, [])

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const err = params.get('error')
    if (err) setError(err)
    if (params.get('connected') === '1') {
      fetch('/api/tiktok-shop-auth?action=status')
        .then((res) => res.json())
        .then((json) => {
          setStatus(json)
          setResult({ success: true, shop_id: json.shop_id, shop_name: json.shop_name })
        })
        .catch(() => {})
    }
    const code = params.get('code') || params.get('auth_code')
    if (!code || exchanging.current) return
    exchanging.current = true
    setLoading(true)
    exchangeCode(code)
      .catch((err2) => {
        exchanging.current = false
        setError(err2.message)
      })
      .finally(() => setLoading(false))
  }, [])

  async function startAuthorize() {
    setLoading(true)
    setError('')
    try {
      const res = await fetch('/api/tiktok-shop-auth?action=get_url')
      const json = await res.json()
      if (json.error) throw new Error(json.error)
      setAuthUrl(json.auth_url)
      window.location.href = json.auth_url
    } catch (err) {
      setError(err.message)
      setLoading(false)
    }
  }

  async function submitPasted(event) {
    event.preventDefault()
    if (!pasted.trim()) {
      setError('Tempel URL callback atau authorization code dulu.')
      return
    }
    setLoading(true)
    setError('')
    try {
      await exchangeCode(pasted)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  const redirectUri = status?.redirect_uri || 'https://reporting.kilappremium.com/tiktok-shop-auth'

  return (
    <div style={{ maxWidth: 640, margin: '40px auto', fontFamily: 'sans-serif', padding: '0 16px' }}>
      <div style={{ background: 'linear-gradient(135deg,#111827,#FE2C55)', borderRadius: 12, padding: '20px 24px', marginBottom: 24, color: '#fff' }}>
        <p style={{ margin: 0, fontSize: 20, fontWeight: 700 }}>TikTok Shop</p>
        <p style={{ margin: '6px 0 0', fontSize: 13, opacity: 0.85 }}>
          Authorize app marketplace ke Seller Center. Iklan dan live belum ikut.
        </p>
      </div>

      <div style={{ background: '#FEF3C7', border: '1px solid #FCD34D', borderRadius: 12, padding: '12px 16px', marginBottom: 16, fontSize: 13, color: '#92400E' }}>
        <p style={{ margin: '0 0 8px', fontWeight: 700 }}>Login saja belum cukup</p>
        <p style={{ margin: '0 0 8px' }}>
          Setelah login akun <b>seller</b> (bukan Partner Center), klik <b>Confirm to install</b> lalu <b>Authorize</b>.
          Browser harus kembali sendiri ke reporting dengan <span style={{ fontFamily: 'monospace' }}>?code=</span> di alamat.
        </p>
        <p style={{ margin: 0 }}>
          Jangan tekan Back dan jangan tutup tab TikTok sebelum halaman reporting terbuka lagi.
        </p>
      </div>

      <div style={{ background: '#FFF1F2', border: '1px solid #FECDD3', borderRadius: 12, padding: '12px 16px', marginBottom: 16, fontSize: 13, color: '#9F1239' }}>
        Di Partner Center → app → Enable API, Redirect URL harus persis:
        <div style={{ marginTop: 8, fontFamily: 'monospace', fontSize: 12, wordBreak: 'break-all' }}>
          {redirectUri}
        </div>
      </div>

      {status?.connected ? (
        <div style={{ background: '#DCFCE7', border: '1px solid #BBF7D0', borderRadius: 12, padding: '12px 16px', marginBottom: 16, fontSize: 13, color: '#166534' }}>
          Terhubung{status.shop_name ? ` · ${status.shop_name}` : ''}{status.shop_id ? ` · shop ${status.shop_id}` : ''}
        </div>
      ) : null}

      {error ? (
        <div style={{ background: '#FEE2E2', border: '1px solid #FECACA', borderRadius: 8, padding: '12px 16px', marginBottom: 16, color: '#991B1B', fontSize: 13 }}>
          {error}
        </div>
      ) : null}

      {result?.success ? (
        <div style={{ background: '#fff', border: '1px solid #E5E7EB', borderRadius: 12, padding: 20 }}>
          <p style={{ margin: '0 0 8px', fontWeight: 700 }}>Authorize berhasil</p>
          <p style={{ margin: '0 0 16px', fontSize: 13, color: '#6B7280' }}>
            Lanjut sync pesanan di laporan TikTok Shop.
          </p>
          <a href="/analytics/tiktok" style={{
            display: 'inline-block', padding: '10px 16px', borderRadius: 8,
            background: '#FE2C55', color: '#fff', fontWeight: 700, fontSize: 13, textDecoration: 'none',
          }}>
            Buka TikTok Shop Report
          </a>
        </div>
      ) : (
        <>
          <div style={{ background: '#fff', border: '1px solid #E5E7EB', borderRadius: 12, padding: 20, marginBottom: 16 }}>
            <p style={{ margin: '0 0 4px', fontWeight: 700, fontSize: 14 }}>Step 1 — Authorize di TikTok</p>
            <p style={{ margin: '0 0 16px', fontSize: 13, color: '#6B7280' }}>
              Pakai akun seller toko Kilap. Setelah Authorize, TikTok mengembalikan kamu ke halaman ini.
            </p>
            <button
              type="button"
              onClick={startAuthorize}
              disabled={loading || !status?.has_app_key}
              style={{
                padding: '10px 18px', borderRadius: 8, border: 'none',
                background: loading ? '#F9A8D4' : '#FE2C55',
                color: '#fff', fontWeight: 700, fontSize: 13,
                cursor: loading ? 'default' : 'pointer',
              }}
            >
              {loading ? 'Membuka TikTok...' : 'Authorize TikTok Shop'}
            </button>
            {authUrl ? (
              <p style={{ margin: '12px 0 0', fontSize: 12, wordBreak: 'break-all' }}>
                <a href={authUrl}>{authUrl}</a>
              </p>
            ) : null}
          </div>

          <div style={{ background: '#fff', border: '1px solid #E5E7EB', borderRadius: 12, padding: 20 }}>
            <p style={{ margin: '0 0 4px', fontWeight: 700, fontSize: 14 }}>Step 2 — Kalau tidak kembali otomatis</p>
            <p style={{ margin: '0 0 12px', fontSize: 13, color: '#6B7280' }}>
              Setelah Authorize, salin alamat di browser (yang ada <span style={{ fontFamily: 'monospace' }}>code=</span>) lalu tempel di sini.
            </p>
            <form onSubmit={submitPasted}>
              <textarea
                value={pasted}
                onChange={(event) => setPasted(event.target.value)}
                placeholder="https://reporting.kilappremium.com/tiktok-shop-auth?code=... atau code saja"
                rows={3}
                style={{
                  width: '100%', boxSizing: 'border-box', border: '1px solid #E5E7EB',
                  borderRadius: 8, padding: 10, fontSize: 13, fontFamily: 'monospace',
                }}
              />
              <button
                type="submit"
                disabled={loading}
                style={{
                  marginTop: 12, padding: '10px 18px', borderRadius: 8, border: 'none',
                  background: '#111827', color: '#fff', fontWeight: 700, fontSize: 13,
                  cursor: loading ? 'default' : 'pointer',
                }}
              >
                {loading ? 'Menyimpan...' : 'Simpan authorization code'}
              </button>
            </form>
          </div>
        </>
      )}
    </div>
  )
}
