'use client'

import { useEffect, useRef, useState } from 'react'
import { Camera, ImageMinus, Palette, UserRound } from 'lucide-react'
import { useTheme } from 'next-themes'
import { supabase } from '../../../lib/supabase'
import {
  DEFAULT_THEME,
  PROFILE_THEMES,
  applyProfileAccent,
  displayHandle,
  normalizeTheme,
} from '../../../lib/access/profile'
import { SectionCard } from '../../../components/ui'
import { FilterPill, FilterSegGroup } from '../../../components/dashboard/filter-toolbar'
import { applyThemeWithTransition } from '../../../lib/theme-transition'
import { useParticleBurst } from '../../../components/particle-burst'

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

function compressAvatar(file) {
  return new Promise((resolve, reject) => {
    if (!file || !String(file.type || '').startsWith('image/')) {
      reject(new Error('Pilih file gambar JPG atau PNG.'))
      return
    }
    if (file.size > 4 * 1024 * 1024) {
      reject(new Error('Ukuran gambar maksimal 4 MB.'))
      return
    }
    const img = new Image()
    const href = URL.createObjectURL(file)
    img.onload = () => {
      const size = 96
      const canvas = document.createElement('canvas')
      canvas.width = size
      canvas.height = size
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        URL.revokeObjectURL(href)
        reject(new Error('Browser tidak bisa memproses gambar.'))
        return
      }
      const min = Math.min(img.width, img.height) || 1
      const sx = (img.width - min) / 2
      const sy = (img.height - min) / 2
      ctx.drawImage(img, sx, sy, min, min, 0, 0, size, size)
      URL.revokeObjectURL(href)
      let quality = 0.62
      let data = canvas.toDataURL('image/jpeg', quality)
      while (data.length > 3600 && quality > 0.34) {
        quality -= 0.08
        data = canvas.toDataURL('image/jpeg', quality)
      }
      if (data.length > 4000) {
        reject(new Error('Foto masih terlalu besar. Coba foto yang lebih sederhana.'))
        return
      }
      resolve(data)
    }
    img.onerror = () => {
      URL.revokeObjectURL(href)
      reject(new Error('Gambar tidak bisa dibaca.'))
    }
    img.src = href
  })
}

function snapshot(name, avatar, theme) {
  return JSON.stringify({
    name: String(name || '').trim(),
    avatar: String(avatar || ''),
    theme: normalizeTheme(theme),
  })
}

export default function ProfilePage() {
  const fileRef = useRef(null)
  const saveRef = useRef(null)
  const { setTheme } = useTheme()
  const [name, setName] = useState('')
  const [avatar, setAvatar] = useState('')
  const [theme, setThemePref] = useState(DEFAULT_THEME)
  const [handle, setHandle] = useState('Akun')
  const [savedKey, setSavedKey] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notif, setNotif] = useState('')
  const { burst } = useParticleBurst()

  const dirty = !loading && snapshot(name, avatar, theme) !== savedKey
  const initial = (name.trim() || handle || 'A').charAt(0).toUpperCase()

  function flash(message, type = 'ok') {
    setNotif(`${type}:${message}`)
    window.setTimeout(() => setNotif(''), 3200)
  }

  function applySaved(json) {
    const nextName = json.name || ''
    const nextAvatar = json.avatar || ''
    const nextTheme = normalizeTheme(json.theme)
    setName(nextName)
    setAvatar(nextAvatar)
    setThemePref(nextTheme)
    if (json.handle) setHandle(json.handle)
    setSavedKey(snapshot(nextName, nextAvatar, nextTheme))
    setTheme(nextTheme)
    applyProfileAccent('default')
    window.dispatchEvent(new CustomEvent('kilap-profile-updated', {
      detail: {
        name: nextName,
        avatar: nextAvatar,
        theme: nextTheme,
        accent: 'default',
        handle: json.handle || handle,
      },
    }))
  }

  async function loadProfile() {
    const res = await fetch('/api/me', { cache: 'no-store' })
    const json = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(json.error || 'Gagal memuat profil.')
    applySaved(json)
  }

  useEffect(() => {
    let ignore = false
    setLoading(true)
    Promise.all([
      loadProfile(),
      supabase.auth.getUser().then(({ data }) => {
        const nextHandle = displayHandle(data?.user?.email)
        if (!ignore) setHandle(nextHandle)
      }),
    ])
      .catch((err) => {
        if (!ignore) setError(err.message || 'Gagal memuat profil.')
      })
      .finally(() => {
        if (!ignore) setLoading(false)
      })
    return () => { ignore = true }
  }, [])

  async function saveChanges() {
    setSaving(true)
    setError('')
    try {
      const res = await fetch('/api/me', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          avatar,
          theme,
          accent: 'default',
        }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json.error || 'Gagal menyimpan profil.')
      applySaved(json)
      flash('Perubahan profil disimpan.')
      burst(saveRef.current)
    } catch (err) {
      setError(err.message)
    }
    setSaving(false)
  }

  async function onPickPhoto(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setError('')
    try {
      const dataUrl = await compressAvatar(file)
      setAvatar(dataUrl)
    } catch (err) {
      setError(err.message)
    }
  }

  function onTheme(next, event) {
    const value = normalizeTheme(next)
    if (value === theme) return
    setThemePref(value)
    applyThemeWithTransition(setTheme, value, event)
  }

  return (
    <div className="ds-page">
      {notif ? (
        <div className={`app-toast ${notif.startsWith('ok:') ? 'is-ok' : 'is-error'}`} role="status">
          {notif.replace(/^(ok|error):/, '')}
        </div>
      ) : null}

      <SectionCard>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, marginBottom: 18 }}>
          <div style={{
            width: 40, height: 40, borderRadius: 12, flexShrink: 0,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            background: 'var(--accent-soft)', color: 'var(--accent-primary)',
          }}>
            <UserRound size={18} />
          </div>
          <div>
            <h2 className="widget-title" style={{ margin: 0 }}>Profil akun</h2>
            <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text-secondary)' }}>
              Foto dan nama ini muncul di bar atas dashboard, supaya tim tahu siapa yang sedang masuk.
            </p>
          </div>
        </div>

        {error ? (
          <p style={{ margin: '0 0 12px', fontSize: 13, color: 'var(--status-negative)' }}>{error}</p>
        ) : null}

        {loading ? (
          <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>Memuat profil…</p>
        ) : (
          <>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 18, alignItems: 'center', marginBottom: 20 }}>
              <div className="sidebar-user-avatar profile-avatar-preview" aria-hidden="true">
                {avatar ? (
                  <img src={avatar} alt="" className="sidebar-user-photo" />
                ) : initial}
              </div>
              <div>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={onPickPhoto}
                  style={{ display: 'none' }}
                />
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  <button
                    type="button"
                    className="filter-toolbar-ghost"
                    disabled={saving}
                    onClick={() => fileRef.current?.click()}
                  >
                    <Camera size={14} /> Ganti foto
                  </button>
                  {avatar ? (
                    <button
                      type="button"
                      className="filter-toolbar-ghost"
                      disabled={saving}
                      onClick={() => setAvatar('')}
                    >
                      <ImageMinus size={14} /> Hapus foto
                    </button>
                  ) : null}
                </div>
                <p style={{ margin: '8px 0 0', fontSize: 12, color: 'var(--text-muted)' }}>
                  JPG atau PNG, dipotong persegi. Klik Simpan perubahan agar tersimpan.
                </p>
              </div>
            </div>

            <label htmlFor="profile-username" style={labelStyle}>Nama tampilan</label>
            <input
              id="profile-username"
              value={name}
              onChange={(e) => setName(e.target.value)}
              style={{ ...fieldStyle, maxWidth: 420 }}
              placeholder={handle}
              maxLength={80}
              autoComplete="nickname"
            />
          </>
        )}
      </SectionCard>

      <SectionCard>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
          <Palette size={18} color="var(--accent-primary)" />
          <h2 className="widget-title" style={{ margin: 0 }}>Tema tampilan</h2>
        </div>
        <p style={labelStyle}>Mode</p>
        <FilterSegGroup id="profile-theme" label="Mode tema">
          {PROFILE_THEMES.map((item) => (
            <FilterPill
              key={item.id}
              active={theme === item.id}
              disabled={saving || loading}
              onClick={(event) => onTheme(item.id, event)}
            >
              {item.label}
            </FilterPill>
          ))}
        </FilterSegGroup>
      </SectionCard>

      <div className="profile-save-bar">
        <button
          ref={saveRef}
          type="button"
          className="filter-toolbar-cta"
          disabled={saving || loading || !dirty}
          onClick={saveChanges}
        >
          {saving ? 'Menyimpan…' : 'Simpan perubahan'}
        </button>
        {dirty ? (
          <span className="profile-save-hint">Ada perubahan yang belum disimpan.</span>
        ) : (
          <span className="profile-save-hint">Semua perubahan sudah tersimpan.</span>
        )}
      </div>
    </div>
  )
}
