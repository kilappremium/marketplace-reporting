'use client'
import { useEffect, useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { supabase } from '../../lib/supabase'

const fieldStyle = {
  width: '100%',
  padding: '12px 16px',
  borderRadius: 10,
  fontSize: 14,
  color: 'var(--text-primary)',
  border: '1px solid var(--widget-border)',
  background: 'var(--bg-widget)',
  boxSizing: 'border-box',
}

export default function LoginPage() {
  const [email, setEmail]       = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading]   = useState(false)
  const [error, setError]       = useState('')
  const [showPass, setShowPass] = useState(false)
  const [brand, setBrand] = useState({ name: 'KILAP', tagline: 'Marketplace Reporting', logoUrl: '' })

  useEffect(() => {
    fetch('/api/branding', { cache: 'no-store' })
      .then((res) => res.json())
      .then((json) => {
        if (!json?.name) return
        setBrand({
          name: json.name,
          tagline: json.tagline || 'Marketplace Reporting',
          logoUrl: json.logoUrl || '',
        })
      })
      .catch(() => {})
  }, [])

  async function handleLogin(e) {
    e.preventDefault()
    if (!email || !password) {
      setError('Email dan password wajib diisi')
      return
    }
    setLoading(true)
    setError('')
    const { error: err } = await supabase.auth.signInWithPassword({
      email, password
    })
    if (err) {
      setError('Email atau password salah. Coba lagi')
      setLoading(false)
      return
    }
    window.location.href = '/penjualan'
  }

  return (
    <div style={{
      minHeight: '100vh',
      background: 'var(--kilap-purple-background)',
      display: 'flex', alignItems: 'center',
      justifyContent: 'center', padding: 24,
    }}>
      <main style={{
        width: '100%', maxWidth: 420,
      }}>
        <div style={{ textAlign: 'center', marginBottom: 32 }}>
          <div aria-hidden="true" style={{
            width: 60, height: 60, borderRadius: 16,
            background: brand.logoUrl ? 'var(--bg-widget)' : 'var(--kilap-purple-primary)',
            display: 'flex', alignItems: 'center',
            justifyContent: 'center', fontSize: 28,
            color: brand.logoUrl ? 'var(--accent-primary)' : 'var(--text-inverse)', fontWeight: 600,
            margin: '0 auto 12px',
            overflow: 'hidden',
            boxShadow: 'none',
          }}>
            {brand.logoUrl ? (
              <img src={brand.logoUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            ) : brand.name.charAt(0)}
          </div>
          <p style={{ margin: 0, fontSize: 22, fontWeight: 600,
            color: 'var(--text-primary)' }}>{brand.name}</p>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
            {brand.tagline}
          </p>
        </div>

        <form
          onSubmit={handleLogin}
          style={{
            background: 'var(--bg-widget)', borderRadius: 16, padding: 32,
            boxShadow: 'var(--shadow-modal)',
            border: '1px solid var(--widget-border)',
          }}
        >
          <h1 style={{ margin: '0 0 6px', fontSize: 22,
            fontWeight: 600, color: 'var(--text-primary)', letterSpacing: '-0.02em' }}>
            Masuk ke laporan penjualan
          </h1>
          <p style={{ margin: '0 0 24px', fontSize: 13, color: 'var(--text-muted)' }}>
            Email dan password yang sudah didaftarkan
          </p>

          {error && (
            <div role="alert" style={{
              background: 'var(--status-danger-bg)', border: '1px solid var(--status-danger)',
              borderRadius: 8, padding: '12px 16px',
              marginBottom: 16, fontSize: 13, color: 'var(--status-danger)',
            }}>
              {error}
            </div>
          )}

          <div style={{ marginBottom: 16 }}>
            <label htmlFor="login-email" style={{ fontSize: 12, fontWeight: 600,
              color: 'var(--text-primary)', display: 'block', marginBottom: 8 }}>
              Email
            </label>
            <input
              id="login-email"
              type="email"
              name="email"
              autoComplete="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="contoh@email.com"
              style={fieldStyle}
            />
          </div>

          <div style={{ marginBottom: 24 }}>
            <label htmlFor="login-password" style={{ fontSize: 12, fontWeight: 600,
              color: 'var(--text-primary)', display: 'block', marginBottom: 8 }}>
              Password
            </label>
            <div style={{ position: 'relative' }}>
              <input
                id="login-password"
                type={showPass ? 'text' : 'password'}
                name="password"
                autoComplete="current-password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="Password"
                style={{ ...fieldStyle, padding: '12px 44px 12px 16px' }}
              />
              <button
                type="button"
                onClick={() => setShowPass(!showPass)}
                aria-label={showPass ? 'Sembunyikan password' : 'Tampilkan password'}
                aria-pressed={showPass}
                style={{
                  position: 'absolute', right: 8,
                  top: '50%', transform: 'translateY(-50%)',
                  background: 'none', border: 'none',
                  cursor: 'pointer', color: 'var(--text-muted)',
                  padding: 10, display: 'flex',
                  minWidth: 40, minHeight: 40,
                  alignItems: 'center', justifyContent: 'center',
                }}
              >
                {showPass ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            style={{
              width: '100%', padding: '12px 0',
              borderRadius: 10, border: 'none',
              background: loading
                ? 'var(--brand-soft)'
                : 'var(--kilap-purple-primary)',
              color: 'var(--text-inverse)', fontSize: 15, fontWeight: 600,
              cursor: loading ? 'default' : 'pointer',
              boxShadow: 'none',
              transition: 'background-color 150ms var(--motion-ease-out), opacity 150ms var(--motion-ease-out)',
              display: 'flex', alignItems: 'center',
              justifyContent: 'center', gap: 8,
            }}
          >
            {loading ? (
              <>
                <span aria-hidden="true" style={{
                  width: 16, height: 16, borderRadius: '50%',
                  border: '2px solid rgba(255,255,255,0.4)',
                  borderTop: '2px solid #fff',
                  animation: 'spin 1s linear infinite',
                  display: 'inline-block',
                }} />
                Masuk
              </>
            ) : 'Masuk'}
          </button>

          <p style={{
            margin: '20px 0 0', textAlign: 'center',
            fontSize: 12, color: 'var(--text-muted)',
          }}>
            Belum punya akun? Hubungi admin untuk didaftarkan.
          </p>
        </form>

        <p style={{
          textAlign: 'center', marginTop: 20,
          fontSize: 11, color: 'var(--text-muted)',
        }}>
          © 2026 Kilap Marketplace Reporting
        </p>
      </main>

      <style>{`
        @keyframes spin { to { transform: rotate(360deg) } }
        input::placeholder { color: var(--text-muted); opacity: 0.72; }
      `}</style>
    </div>
  )
}
