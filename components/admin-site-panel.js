'use client'

import { useEffect, useRef, useState } from 'react'
import { Camera, ImageMinus, Shield, Wrench } from 'lucide-react'
import { useParticleBurst } from './particle-burst'

const fieldStyle = {
  width: '100%',
  padding: '8px 12px',
  borderRadius: 10,
  border: '1px solid var(--border-default)',
  fontSize: 14,
  color: 'var(--text-primary)',
  background: 'var(--bg-surface)',
  boxSizing: 'border-box',
}

const labelStyle = {
  fontSize: 12,
  fontWeight: 600,
  color: 'var(--text-secondary)',
  display: 'block',
  marginBottom: 6,
}

const SQUARE = 256

function compressSquareImage(file, label) {
  return new Promise((resolve, reject) => {
    if (!file || !String(file.type || '').startsWith('image/')) {
      reject(new Error(`${label} harus JPG atau PNG.`))
      return
    }
    if (file.size > 4 * 1024 * 1024) {
      reject(new Error(`Ukuran ${label.toLowerCase()} maksimal 4 MB.`))
      return
    }
    const img = new Image()
    const href = URL.createObjectURL(file)
    img.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = SQUARE
      canvas.height = SQUARE
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        URL.revokeObjectURL(href)
        reject(new Error('Browser tidak bisa memproses gambar.'))
        return
      }
      const min = Math.min(img.width, img.height) || 1
      const sx = (img.width - min) / 2
      const sy = (img.height - min) / 2
      ctx.drawImage(img, sx, sy, min, min, 0, 0, SQUARE, SQUARE)
      URL.revokeObjectURL(href)
      const asPng = file.type === 'image/png'
      if (asPng) {
        let size = SQUARE
        let data = canvas.toDataURL('image/png')
        while (data.length > 180000 && size > 96) {
          size = Math.round(size * 0.75)
          const smaller = document.createElement('canvas')
          smaller.width = size
          smaller.height = size
          const sctx = smaller.getContext('2d')
          if (!sctx) break
          sctx.drawImage(canvas, 0, 0, size, size)
          data = smaller.toDataURL('image/png')
        }
        resolve(data)
        return
      }
      let quality = 0.82
      let data = canvas.toDataURL('image/jpeg', quality)
      while (data.length > 180000 && quality > 0.45) {
        quality -= 0.08
        data = canvas.toDataURL('image/jpeg', quality)
      }
      resolve(data)
    }
    img.onerror = () => {
      URL.revokeObjectURL(href)
      reject(new Error(`${label} tidak bisa dibaca.`))
    }
    img.src = href
  })
}

function AssetSlot({
  title,
  hint,
  preview,
  fallback,
  disabled,
  fileRef,
  onPick,
  onClear,
  canClear,
  pickLabel,
  clearLabel,
}) {
  return (
    <div className="site-asset-slot">
      <p className="site-asset-slot-title">{title}</p>
      <p className="site-asset-slot-hint">{hint}</p>
      <div className="site-asset-slot-row">
        <div className="site-asset-preview" aria-hidden="true">
          {preview ? (
            <img src={preview} alt="" />
          ) : fallback}
        </div>
        <div>
          <input ref={fileRef} type="file" accept="image/jpeg,image/png" onChange={onPick} style={{ display: 'none' }} />
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <button type="button" className="filter-toolbar-ghost" disabled={disabled} onClick={() => fileRef.current?.click()}>
              <Camera size={14} /> {pickLabel}
            </button>
            {canClear ? (
              <button type="button" className="filter-toolbar-ghost" disabled={disabled} onClick={onClear}>
                <ImageMinus size={14} /> {clearLabel}
              </button>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  )
}

export default function AdminSitePanel() {
  const logoRef = useRef(null)
  const iconRef = useRef(null)
  const [allowed, setAllowed] = useState(false)
  const [name, setName] = useState('KILAP')
  const [tagline, setTagline] = useState('Marketplace Reporting')
  const [logoUrl, setLogoUrl] = useState('')
  const [iconUrl, setIconUrl] = useState('')
  const [hasCustomIcon, setHasCustomIcon] = useState(false)
  const [logoData, setLogoData] = useState(null)
  const [iconData, setIconData] = useState(null)
  const [version, setVersion] = useState('1.0.0')
  const [maintenance, setMaintenance] = useState(false)
  const [savingBrand, setSavingBrand] = useState(false)
  const [savingRelease, setSavingRelease] = useState(false)
  const [error, setError] = useState('')
  const [notif, setNotif] = useState('')
  const { burst } = useParticleBurst()

  function flash(message) {
    setNotif(message)
    window.setTimeout(() => setNotif(''), 3200)
  }

  function applyBrand(json) {
    setName(json.name || 'KILAP')
    setTagline(json.tagline || 'Marketplace Reporting')
    setLogoUrl(json.logoUrl || '')
    setIconUrl(json.iconUrl || '')
    setHasCustomIcon(Boolean(json.hasCustomIcon))
    setLogoData(null)
    setIconData(null)
  }

  async function loadAll() {
    const [meRes, brandRes, relRes] = await Promise.all([
      fetch('/api/me', { cache: 'no-store' }),
      fetch('/api/branding', { cache: 'no-store' }),
      fetch('/api/release', { cache: 'no-store' }),
    ])
    const me = await meRes.json().catch(() => ({}))
    if (!me.isAdmin) {
      setAllowed(false)
      return
    }
    setAllowed(true)
    const brand = await brandRes.json().catch(() => ({}))
    const rel = await relRes.json().catch(() => ({}))
    applyBrand(brand)
    setVersion(rel.version || '1.0.0')
    setMaintenance(Boolean(rel.maintenance))
  }

  useEffect(() => {
    loadAll().catch(() => setAllowed(false))
  }, [])

  async function saveBrand(payload, okMessage, origin) {
    setSavingBrand(true)
    setError('')
    try {
      const res = await fetch('/api/admin/branding', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json.error || 'Gagal menyimpan tampilan website.')
      applyBrand(json)
      window.dispatchEvent(new CustomEvent('kilap-branding-updated'))
      flash(okMessage)
      burst(origin)
    } catch (err) {
      setError(err.message)
    }
    setSavingBrand(false)
  }

  async function saveRelease(payload, okMessage) {
    setSavingRelease(true)
    setError('')
    try {
      const res = await fetch('/api/admin/release', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json.error || 'Gagal memperbarui versi.')
      setVersion(json.version || '1.0.0')
      setMaintenance(Boolean(json.maintenance))
      window.dispatchEvent(new CustomEvent('kilap-release-updated'))
      flash(okMessage)
    } catch (err) {
      setError(err.message)
    }
    setSavingRelease(false)
  }

  async function onPickAsset(event, kind) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setError('')
    try {
      const data = await compressSquareImage(file, kind === 'logo' ? 'Logo' : 'Icon')
      if (kind === 'logo') setLogoData(data)
      else setIconData(data)
    } catch (err) {
      setError(err.message)
    }
  }

  if (!allowed) return null

  const logoPreview = logoData || logoUrl
  const iconPreview = iconData || (hasCustomIcon ? iconUrl : '')

  return (
    <>
      {notif ? (
        <div className={`app-toast is-ok`} role="status">{notif}</div>
      ) : null}

      <div className="widget-card" style={{ padding: 24, marginBottom: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
          <Shield size={18} color="var(--accent-primary)" />
          <h2 className="widget-title" style={{ margin: 0 }}>Tampilan website</h2>
        </div>
        <p style={{ margin: '0 0 16px', fontSize: 13, color: 'var(--text-secondary)' }}>
          Logo sidebar dan icon tab browser bisa diganti di sini. Unggah gambar kotak (rasio 1:1). Gambar yang tidak kotak dipotong di tengah.
        </p>
        {error ? (
          <p style={{ margin: '0 0 12px', fontSize: 13, color: 'var(--status-negative)' }}>{error}</p>
        ) : null}

        <div className="site-asset-grid">
          <AssetSlot
            title="Logo sidebar"
            hint="Kotak 1:1, muncul di sidebar dan login."
            preview={logoPreview}
            fallback={(
              <>
                <img src="/brand/kilap-shield-dark.png" alt="" className="brand-variant-light" />
                <img src="/brand/kilap-shield-cream.png" alt="" className="brand-variant-dark" />
              </>
            )}
            disabled={savingBrand}
            fileRef={logoRef}
            onPick={(event) => onPickAsset(event, 'logo')}
            onClear={() => {
              if (logoData) {
                setLogoData(null)
                return
              }
              saveBrand({ logo: '' }, 'Logo dikembalikan ke Kilap Premium.')
            }}
            canClear={Boolean(logoPreview)}
            pickLabel="Ganti logo"
            clearLabel="Hapus logo"
          />
          <AssetSlot
            title="Icon tab"
            hint="Kotak 1:1, muncul di tab browser."
            preview={iconPreview}
            fallback={(
              <>
                <img src="/brand/kilap-shield-dark.png" alt="" className="brand-variant-light" />
                <img src="/brand/kilap-shield-cream.png" alt="" className="brand-variant-dark" />
              </>
            )}
            disabled={savingBrand}
            fileRef={iconRef}
            onPick={(event) => onPickAsset(event, 'icon')}
            onClear={() => {
              if (iconData) {
                setIconData(null)
                return
              }
              saveBrand({ icon: '' }, 'Icon dikembalikan ke Kilap Premium.')
            }}
            canClear={Boolean(iconPreview)}
            pickLabel="Ganti icon"
            clearLabel="Hapus icon"
          />
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: 14 }}>
          <div>
            <label htmlFor="site-brand-name" style={labelStyle}>Nama tampilan</label>
            <input id="site-brand-name" value={name} onChange={(e) => setName(e.target.value)} style={fieldStyle} maxLength={40} />
          </div>
          <div>
            <label htmlFor="site-brand-tagline" style={labelStyle}>Tagline</label>
            <input id="site-brand-tagline" value={tagline} onChange={(e) => setTagline(e.target.value)} style={fieldStyle} maxLength={60} />
          </div>
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>
          <button
            type="button"
            className="filter-toolbar-cta"
            disabled={savingBrand}
            onClick={(event) => saveBrand({
              name,
              tagline,
              ...(logoData ? { logo: logoData } : {}),
              ...(iconData ? { icon: iconData } : {}),
            }, 'Tampilan website disimpan.', event.currentTarget)}
          >
            {savingBrand ? 'Menyimpan…' : 'Simpan tampilan'}
          </button>
        </div>
      </div>

      <div className="widget-card" style={{ padding: 24, marginBottom: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
          <Wrench size={18} color="var(--accent-primary)" />
          <h2 className="widget-title" style={{ margin: 0 }}>Versi &amp; patch</h2>
        </div>
        <p style={{ margin: '0 0 14px', fontSize: 13, color: 'var(--text-secondary)' }}>
          Versi sekarang <strong className="tabular-nums">{version}</strong>.
          Patch bulanan menaikkan angka ketiga (1.0.1–1.0.9). Perubahan tema atau fitur besar menaikkan angka pertama (2.0.0).
        </p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <button
            type="button"
            className="filter-toolbar-cta"
            disabled={savingRelease}
            onClick={() => {
              if (!window.confirm('Situs akan masuk Maintenance untuk user biasa, dan versi naik satu patch (angka ketiga). Lanjutkan?')) return
              saveRelease({ bump: 'patch' }, 'Patch bulanan dimulai. Versi naik, situs masuk maintenance.')
            }}
          >
            Mulai patch bulanan
          </button>
          <button
            type="button"
            className="filter-toolbar-ghost"
            disabled={savingRelease || !maintenance}
            onClick={() => saveRelease({ maintenance: false, note: '' }, 'Maintenance dimatikan. Situs bisa diakses lagi.')}
          >
            Selesai patch
          </button>
          <button
            type="button"
            className="filter-toolbar-ghost"
            disabled={savingRelease}
            onClick={() => {
              if (!window.confirm('Rilis besar menaikkan angka pertama versi, misalnya 1.0.8 menjadi 2.0.0. Lanjutkan?')) return
              saveRelease({ bump: 'major' }, 'Rilis besar dimulai. Situs masuk maintenance.')
            }}
          >
            Rilis besar
          </button>
        </div>
        <p style={{ margin: '12px 0 0', fontSize: 12, color: maintenance ? 'var(--status-negative)' : 'var(--text-muted)' }}>
          {maintenance
            ? 'Mode maintenance aktif. User biasa melihat halaman Maintenance. Admin tetap bisa masuk.'
            : 'Situs sedang buka seperti biasa.'}
        </p>
      </div>
    </>
  )
}
