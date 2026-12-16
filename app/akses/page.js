'use client'

import { useEffect, useMemo, useState } from 'react'
import { UserCog, UserPlus } from 'lucide-react'
import { DASHBOARD_ROLES } from '../../lib/access/roles'
import { SectionCard, rowAction } from '../../components/ui'
import { ExportMenu } from '../../components/ExportButtons'
import { useParticleBurst } from '../../components/particle-burst'

const EMPTY_FORM = {
  name: '',
  email: '',
  password: '',
  role: 'marketplace',
}

function fmtWhen(value) {
  if (!value) return 'Belum masuk'
  try {
    return new Date(value).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })
  } catch {
    return '—'
  }
}

function randomPassword() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'
  const bytes = new Uint8Array(10)
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes)
  } else {
    bytes.forEach((_, i) => { bytes[i] = Math.floor(Math.random() * 256) })
  }
  return Array.from(bytes, (n) => alphabet[n % alphabet.length]).join('')
}

const ISSUED_PASSWORDS_KEY = 'akses-issued-passwords'

function readIssuedPasswords() {
  if (typeof window === 'undefined') return {}
  try {
    const parsed = JSON.parse(window.sessionStorage.getItem(ISSUED_PASSWORDS_KEY) || '{}')
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function rememberIssuedPassword(email, password) {
  const key = String(email || '').trim().toLowerCase()
  const value = String(password || '')
  if (!key || !value) return
  try {
    window.sessionStorage.setItem(ISSUED_PASSWORDS_KEY, JSON.stringify({
      ...readIssuedPasswords(),
      [key]: value,
    }))
  } catch {
    /* ignore quota */
  }
}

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

export default function AksesPage() {
  const [roles, setRoles] = useState(DASHBOARD_ROLES)
  const [users, setUsers] = useState([])
  const [form, setForm] = useState(EMPTY_FORM)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notif, setNotif] = useState('')
  const [busyId, setBusyId] = useState('')
  const { burst } = useParticleBurst()

  const roleHelp = useMemo(
    () => roles.find((role) => role.id === form.role)?.jobdesk || '',
    [roles, form.role],
  )

  function flash(message, type = 'ok') {
    setNotif(`${type}:${message}`)
    window.setTimeout(() => setNotif(''), 3200)
  }

  async function loadUsers() {
    setError('')
    const res = await fetch('/api/admin/users', { cache: 'no-store' })
    const json = await res.json().catch(() => ({}))
    if (!res.ok) {
      setError(json.error || 'Gagal memuat daftar user.')
      setUsers([])
      return
    }
    setUsers(json.users || [])
    setRoles(json.roles || [])
  }

  useEffect(() => {
    let ignore = false
    setLoading(true)
    loadUsers()
      .catch(() => {
        if (!ignore) setError('Gagal memuat daftar user.')
      })
      .finally(() => {
        if (!ignore) setLoading(false)
      })
    return () => { ignore = true }
  }, [])

  async function handleCreate(event) {
    event.preventDefault()
    setSaving(true)
    setError('')
    try {
      const res = await fetch('/api/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json.error || 'Gagal menambahkan user.')
      rememberIssuedPassword(form.email, form.password)
      setForm(EMPTY_FORM)
      flash('Akses user ditambahkan.')
      burst(event.nativeEvent.submitter || event.currentTarget)
      await loadUsers()
    } catch (err) {
      setError(err.message)
    }
    setSaving(false)
  }

  async function patchUser(id, payload, okMessage) {
    setBusyId(id)
    setError('')
    try {
      const res = await fetch(`/api/admin/users/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json.error || 'Gagal memperbarui user.')
      if (payload.password) {
        const email = users.find((row) => row.id === id)?.email || ''
        rememberIssuedPassword(email, payload.password)
      }
      flash(okMessage)
      await loadUsers()
    } catch (err) {
      setError(err.message)
    }
    setBusyId('')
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
            <UserPlus size={18} />
          </div>
          <div>
            <h2 className="widget-title" style={{ margin: 0 }}>Tambah akses</h2>
            <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text-secondary)' }}>
              Buat akun baru dan pilih role sesuai jobdesk. User langsung bisa masuk dengan password awal ini.
            </p>
          </div>
        </div>

        <form onSubmit={handleCreate}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: 14 }}>
            <div>
              <label htmlFor="akses-name" style={labelStyle}>Nama</label>
              <input
                id="akses-name"
                value={form.name}
                onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                style={fieldStyle}
                placeholder="Nama panggilan"
                autoComplete="off"
              />
            </div>
            <div>
              <label htmlFor="akses-email" style={labelStyle}>Email</label>
              <input
                id="akses-email"
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm((prev) => ({ ...prev, email: e.target.value }))}
                style={fieldStyle}
                placeholder="nama@perusahaan.com"
                autoComplete="off"
              />
            </div>
            <div>
              <label htmlFor="akses-password" style={labelStyle}>Password awal</label>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  id="akses-password"
                  type="text"
                  required
                  minLength={8}
                  value={form.password}
                  onChange={(e) => setForm((prev) => ({ ...prev, password: e.target.value }))}
                  style={fieldStyle}
                  placeholder="Minimal 8 karakter"
                  autoComplete="new-password"
                />
                <button
                  type="button"
                  onClick={() => setForm((prev) => ({ ...prev, password: randomPassword() }))}
                  style={{
                    flexShrink: 0, padding: '8px 12px', borderRadius: 12, fontSize: 12, fontWeight: 600,
                    border: '1px solid var(--border-default)', background: 'var(--bg-elevated)',
                    color: 'var(--accent-primary)', cursor: 'pointer',
                  }}
                >
                  Buat
                </button>
              </div>
            </div>
            <div>
              <label htmlFor="akses-role" style={labelStyle}>Role / jobdesk</label>
              <select
                id="akses-role"
                value={form.role}
                onChange={(e) => setForm((prev) => ({ ...prev, role: e.target.value }))}
                style={fieldStyle}
              >
                {roles.map((role) => (
                  <option key={role.id} value={role.id}>{role.label}</option>
                ))}
              </select>
            </div>
          </div>
          {roleHelp ? (
            <p style={{ margin: '10px 0 0', fontSize: 12, color: 'var(--text-muted)' }}>{roleHelp}</p>
          ) : null}
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>
            <button
              type="submit"
              disabled={saving}
              style={{
                padding: '9px 18px', borderRadius: 10, border: 'none', fontSize: 13, fontWeight: 600,
                background: 'var(--accent-primary)', color: 'var(--primary-foreground)',
                cursor: saving ? 'default' : 'pointer', opacity: saving ? 0.7 : 1,
              }}
            >
              {saving ? 'Menyimpan…' : 'Tambah user'}
            </button>
          </div>
        </form>
      </SectionCard>

      <SectionCard>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 16, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <UserCog size={18} color="var(--accent-primary)" />
            <h2 className="widget-title" style={{ margin: 0 }}>User terdaftar</h2>
          </div>
          <ExportMenu
            filename="akses-user"
            disabled={loading || !users.length}
            rows={users}
            columns={[
              { label: 'Nama', value: (row) => row.name || '' },
              { label: 'Email', key: 'email' },
              { label: 'Role', value: (row) => roles.find((role) => role.id === row.role)?.label || row.role || '' },
              { label: 'Jobdesk', value: (row) => row.jobdesk || '' },
              { label: 'Masuk terakhir', value: (row) => fmtWhen(row.last_sign_in_at) },
              { label: 'Status', value: (row) => (row.disabled ? 'Nonaktif' : 'Aktif') },
              {
                label: 'Password',
                value: (row) => row.access_password
                  || readIssuedPasswords()[String(row.email || '').toLowerCase()]
                  || '',
              },
            ]}
          />
        </div>

        {error ? (
          <p style={{ margin: '0 0 12px', fontSize: 13, color: 'var(--status-negative)' }}>{error}</p>
        ) : null}

        {loading ? (
          <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>Memuat daftar user…</p>
        ) : (
          <div className="table-scroll">
            <table className="data-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <th style={{ textAlign: 'left' }}>User</th>
                  <th style={{ textAlign: 'left' }}>Role</th>
                  <th style={{ textAlign: 'left' }}>Masuk terakhir</th>
                  <th style={{ textAlign: 'left' }}>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {users.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <p style={{ margin: 0, fontWeight: 500, color: 'var(--text-primary)' }}>{row.name || '—'}</p>
                      <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--text-muted)' }}>{row.email}</p>
                    </td>
                    <td>
                      <select
                        value={row.role}
                        disabled={busyId === row.id || row.role_locked}
                        aria-label={`Role ${row.email}`}
                        onChange={(e) => patchUser(row.id, { role: e.target.value }, 'Role diperbarui.')}
                        style={{ ...fieldStyle, width: 'auto', minWidth: 180, opacity: row.role_locked ? 0.7 : 1 }}
                      >
                        {roles.map((role) => (
                          <option key={role.id} value={role.id}>{role.label}</option>
                        ))}
                      </select>
                      <p style={{ margin: '4px 0 0', fontSize: 11, color: 'var(--text-muted)', maxWidth: 260 }}>
                        {row.jobdesk}{row.role_locked ? ' Role dikunci.' : ''}
                      </p>
                    </td>
                    <td className="tabular-nums" style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                      {fmtWhen(row.last_sign_in_at)}
                    </td>
                    <td style={{ fontSize: 12, fontWeight: 500, color: row.disabled ? 'var(--status-negative)' : 'var(--status-positive)' }}>
                      {row.disabled ? 'Nonaktif' : 'Aktif'}
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                        <button
                          type="button"
                          disabled={busyId === row.id}
                          onClick={() => {
                            const password = randomPassword()
                            const next = window.prompt('Password baru (minimal 8 karakter)', password)
                            if (!next) return
                            patchUser(row.id, { password: next }, 'Password diperbarui.')
                          }}
                          style={{
                            ...rowAction, cursor: 'pointer',
                            border: '1px solid var(--border-default)', background: 'var(--bg-elevated)',
                            color: 'var(--accent-primary)',
                          }}
                        >
                          Password
                        </button>
                        <button
                          type="button"
                          disabled={busyId === row.id}
                          onClick={() => patchUser(
                            row.id,
                            { disabled: !row.disabled },
                            row.disabled ? 'User diaktifkan kembali.' : 'User dinonaktifkan.',
                          )}
                          style={{
                            ...rowAction, cursor: 'pointer',
                            border: '1px solid var(--border-default)',
                            background: row.disabled ? 'var(--accent-soft)' : 'var(--status-negative-bg)',
                            color: row.disabled ? 'var(--accent-primary)' : 'var(--status-negative)',
                          }}
                        >
                          {row.disabled ? 'Aktifkan' : 'Nonaktifkan'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>
    </div>
  )
}
