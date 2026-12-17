'use client'
import { useEffect, useMemo, useState } from 'react'
import { yesterdayWib } from '../../../lib/affiliate-shopee/parse'
import { formatDateId, formatRp } from '../../../lib/affiliate-shopee/format'
import { FilterPill, FilterSegGroup, FilterToolbar, FilterToolbarRow } from '../../../components/dashboard/filter-toolbar'

const inputStyle = {
  width: '100%',
  padding: '9px 12px',
  borderRadius: 8,
  border: '1px solid var(--border-default)',
  fontSize: 13,
  color: 'var(--text-primary)',
  background: 'var(--bg-surface)',
  boxSizing: 'border-box',
  outline: 'none',
}

const ghostBtn = {
  padding: '8px 12px',
  borderRadius: 8,
  border: '1px solid var(--border-default)',
  background: 'var(--bg-surface)',
  color: 'var(--text-secondary)',
  textDecoration: 'none',
  fontSize: 13,
  cursor: 'pointer',
  fontFamily: 'inherit',
}

const primaryBtn = {
  ...ghostBtn,
  border: 'none',
  background: 'var(--brand)',
  color: 'var(--brand-foreground)',
  fontWeight: 600,
}

function Chip({ children }) {
  return <span className="aff-chip">{children}</span>
}

function Field({ label, children }) {
  return (
    <div>
      <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', display: 'block', marginBottom: 5 }}>
        {label}
      </label>
      {children}
    </div>
  )
}

function cellValue(col, row) {
  const value = row[col.key]
  if (col.format === 'rp') return formatRp(value)
  if (col.format === 'date') return formatDateId(value || row.periode_start || row.tanggal)
  if (value == null || value === '') return '—'
  return String(value)
}

export default function TrackerForm({
  title,
  hint,
  endpoint,
  columns,
  extra = null,
  listKey = 'rows',
  statusTabs = null,
  defaultStatus = '',
  classifyOnSave = '',
}) {
  const [tanggal, setTanggal] = useState(yesterdayWib())
  const [paste, setPaste] = useState('')
  const [preview, setPreview] = useState([])
  const [rows, setRows] = useState([])
  const [missing, setMissing] = useState([])
  const [counts, setCounts] = useState({})
  const [canClassify, setCanClassify] = useState(false)
  const [error, setError] = useState('')
  const [notif, setNotif] = useState('')
  const [saving, setSaving] = useState(false)
  const [openForm, setOpenForm] = useState(false)
  const [q, setQ] = useState('')
  const [status, setStatus] = useState(defaultStatus || (statusTabs ? statusTabs[0].id : ''))
  const [form, setForm] = useState({})

  function load() {
    const qs = new URLSearchParams()
    if (status) qs.set('status', status)
    fetch(`${endpoint}?${qs}`, { cache: 'no-store' })
      .then((res) => res.json())
      .then((json) => {
        if (json.error) throw new Error(json.error)
        setRows(json[listKey] || json.rows || [])
        setMissing(json.missing || [])
        setCounts(json.counts || {})
        setCanClassify(Boolean(json.canClassify))
        setError('')
      })
      .catch((err) => setError(err.message))
  }

  useEffect(() => { load() }, [endpoint, status])

  const visible = useMemo(() => {
    const needle = q.trim().toLowerCase()
    if (!needle) return rows
    return rows.filter((row) => columns.some((col) => String(row[col.key] ?? '').toLowerCase().includes(needle)))
  }, [rows, q, columns])

  async function runPreview() {
    setError('')
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ preview: true, text: paste, tanggal }),
    })
    const json = await res.json()
    if (!res.ok) throw new Error(json.error || 'Gagal parse.')
    setPreview(json.rows || [])
  }

  async function savePreview() {
    const valid = preview.filter((row) => !row.error)
    if (!valid.length) return
    setSaving(true)
    setError('')
    setNotif('')
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rows: valid,
          source: 'paste',
          classify: classifyOnSave || undefined,
        }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Gagal simpan.')
      setPreview([])
      setPaste('')
      setNotif(`${valid.length} baris disimpan.`)
      load()
    } catch (err) {
      setError(err.message)
    }
    setSaving(false)
  }

  async function saveForm(event) {
    event.preventDefault()
    setSaving(true)
    setError('')
    setNotif('')
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tanggal,
          ...form,
          source: 'form',
          classify: classifyOnSave || undefined,
        }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Gagal simpan.')
      setForm({})
      setOpenForm(false)
      setNotif('Data baru ditambahkan.')
      load()
    } catch (err) {
      setError(err.message)
    }
    setSaving(false)
  }

  async function setVideoStatus(row, nextStatus) {
    if (!row.video_id) return
    setError('')
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'status', video_id: row.video_id, status: nextStatus }),
    })
    const json = await res.json()
    if (!res.ok) {
      setError(json.error || 'Gagal set status.')
      return
    }
    load()
  }

  const previewKeys = preview[0] ? Object.keys(preview[0]).filter((key) => key !== 'index') : []
  const showClassify = canClassify && Boolean(classifyOnSave)

  return (
    <div className="aff-tracker">
      <FilterToolbar stacked>
        <FilterToolbarRow>
          <div style={{ flex: 1, minWidth: 220 }}>
            <h1 className="text-page-title" style={{ margin: 0 }}>{title}</h1>
            <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--accent-primary)' }}>{hint}</p>
          </div>
          {Object.keys(counts).length ? (
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {Object.entries(counts).map(([key, value]) => (
                <Chip key={key}>{key}: {value}</Chip>
              ))}
            </div>
          ) : (
            <Chip>{rows.length} baris</Chip>
          )}
        </FilterToolbarRow>
      </FilterToolbar>

      {error ? <p style={{ color: 'var(--status-negative)', fontSize: 13 }}>{error}</p> : null}
      {notif ? <p style={{ color: 'var(--status-positive)', fontSize: 13 }}>{notif}</p> : null}
      {missing.length ? (
        <p className="aff-missing">Tanggal belum diisi bulan ini: {missing.join(', ')}</p>
      ) : null}

      {statusTabs ? (
        <div style={{ marginTop: 4 }}>
          <FilterSegGroup id="aff-tracker-status" label="Status video">
            {statusTabs.map((tab) => (
              <FilterPill key={tab.id} active={status === tab.id} onClick={() => setStatus(tab.id)}>
                {tab.label}
                {counts[tab.id] != null ? ` · ${counts[tab.id]}` : ''}
              </FilterPill>
            ))}
          </FilterSegGroup>
        </div>
      ) : null}

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', margin: '16px 0' }}>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Cari di tabel"
          style={{ ...inputStyle, maxWidth: 240, padding: '8px 12px' }}
        />
        <span style={{ flex: 1 }} />
        <button
          type="button"
          onClick={() => { setOpenForm(true); setForm({}) }}
          style={primaryBtn}
        >
          + Input
        </button>
      </div>

      {openForm ? (
        <form onSubmit={saveForm} className="glass-box aff-tracker-form">
          <p style={{ margin: '0 0 12px', fontWeight: 600, fontSize: 14 }}>Input data</p>
          <div className="aff-tracker-grid">
            <Field label="Tanggal">
              <input type="date" value={tanggal} onChange={(e) => setTanggal(e.target.value)} style={inputStyle} />
            </Field>
            {extra}
            {columns.filter((col) => col.input).map((col) => (
              <Field key={col.key} label={col.label}>
                {col.options ? (
                  <select
                    value={form[col.key] || ''}
                    onChange={(e) => setForm((prev) => ({ ...prev, [col.key]: e.target.value }))}
                    style={{ ...inputStyle, cursor: 'pointer' }}
                  >
                    <option value="">Pilih</option>
                    {col.options.map((opt) => (
                      <option key={opt.id || opt} value={opt.id || opt}>{opt.label || opt}</option>
                    ))}
                  </select>
                ) : (
                  <input
                    value={form[col.key] || ''}
                    onChange={(e) => setForm((prev) => ({ ...prev, [col.key]: e.target.value }))}
                    style={inputStyle}
                  />
                )}
              </Field>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
            <button type="submit" disabled={saving} style={{ ...primaryBtn, opacity: saving ? 0.6 : 1 }}>
              {saving ? 'Menyimpan...' : 'Simpan'}
            </button>
            <button
              type="button"
              onClick={() => { setOpenForm(false); setForm({}) }}
              style={ghostBtn}
            >
              Batal
            </button>
          </div>
        </form>
      ) : null}

      <div className="glass-box aff-tracker-form">
        <p style={{ margin: '0 0 8px', fontWeight: 600, fontSize: 14 }}>Paste dari clipboard</p>
        <p style={{ margin: '0 0 10px', fontSize: 12, color: 'var(--text-secondary)' }}>
          Copy tabel, tempel di sini, lalu preview sebelum simpan. Merah = error, simpan menimpa baris yang sama.
        </p>
        <textarea
          value={paste}
          onChange={(e) => setPaste(e.target.value)}
          placeholder="Paste TSV dari AMS / sheet di sini"
          rows={6}
          style={{ ...inputStyle, resize: 'vertical', minHeight: 96, fontFamily: 'inherit' }}
        />
        <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
          <button type="button" style={ghostBtn} onClick={() => runPreview().catch((err) => setError(err.message))}>
            Preview paste
          </button>
          {preview.length ? (
            <button type="button" style={primaryBtn} disabled={saving} onClick={savePreview}>
              Simpan paste
            </button>
          ) : null}
        </div>
      </div>

      {preview.length ? (
        <div className="aff-sheet-scroller" style={{ marginBottom: 16 }}>
          <table className="aff-sheet-table">
            <thead>
              <tr>
                {previewKeys.map((key) => (
                  <th key={key}>{key}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {preview.map((row) => (
                <tr key={row.index} className={row.error ? 'is-error' : undefined}>
                  {previewKeys.map((key) => (
                    <td key={key}>{String(row[key] ?? '')}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      <div className="aff-sheet-scroller">
        <table className="aff-sheet-table">
          <thead>
            <tr>
              {columns.map((col) => (
                <th key={col.key}>{col.label}</th>
              ))}
              {showClassify ? <th /> : null}
            </tr>
          </thead>
          <tbody>
            {visible.length ? visible.map((row) => (
              <tr key={row.id}>
                {columns.map((col) => (
                  <td key={col.key}>{cellValue(col, row)}</td>
                ))}
                {showClassify ? (
                  <td>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button type="button" style={ghostBtn} onClick={() => setVideoStatus(row, 'baru')}>Baru</button>
                      <button type="button" style={ghostBtn} onClick={() => setVideoStatus(row, 'lama')}>Lama</button>
                    </div>
                  </td>
                ) : null}
              </tr>
            )) : (
              <tr>
                <td colSpan={columns.length + (showClassify ? 1 : 0)} style={{ padding: 16, color: 'var(--text-muted)' }}>
                  Belum ada data.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
