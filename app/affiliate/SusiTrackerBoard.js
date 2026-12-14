'use client'
import { Suspense, useEffect, useMemo, useState } from 'react'
import {
  SUSI_FIELDS,
  SUSI_PAGE_SIZE,
  SUSI_PAID_BARTER,
  SUSI_PERIODS,
  SUSI_PLATFORMS,
  SUSI_STATUSES,
  SUSI_TABLE_COLUMNS,
  statusTone,
  susiSheetById,
} from '../../lib/susi/constants'
import {
  PAID_CON_PASS_KEYS,
  computePaidCon,
  formatPaidConValue,
} from '../../lib/susi/paidCon'
import PaidConBenchmark from './PaidConBenchmark'
import PaidConList from './PaidConList'
import SusiNav from './SusiNav'

const inputStyle = {
  width: '100%', padding: '9px 12px', borderRadius: 8,
  border: '1px solid var(--border-default)', fontSize: 13, color: 'var(--text-primary)',
  background: 'var(--bg-surface)', boxSizing: 'border-box', outline: 'none',
}

function emptyForm(sheet) {
  const form = { sheet }
  for (const field of SUSI_FIELDS[sheet] || []) {
    if (field.type === 'computed') continue
    if (field.type === 'bool') form[field.key] = false
    else if (field.type === 'status' && SUSI_STATUSES[sheet]?.[0]) form[field.key] = SUSI_STATUSES[sheet][0]
    else if (field.type === 'periode') form[field.key] = SUSI_PERIODS[0]?.value || ''
    else form[field.key] = ''
  }
  return form
}

function formatCell(key, value) {
  if (value === true) return 'true'
  if (value === false) return 'false'
  if (value == null || value === '') return '—'
  if (key === 'periode') {
    const found = SUSI_PERIODS.find((row) => row.value === value)
    return found ? found.label : value
  }
  if ([
    'gmv_month_1', 'gmv_month_2', 'total_gmv', 'avg_gmv_content',
    'growth_gmv', 'gmv_stability_score', 'productive_rate',
  ].includes(key)) {
    return formatPaidConValue(key, value)
  }
  if (typeof value === 'number') return new Intl.NumberFormat('id-ID').format(value)
  return String(value)
}

const COL_LAYOUT = {
  mcn: { minWidth: 160 },
  agensi: { minWidth: 180 },
  username: { minWidth: 150 },
  periode: { minWidth: 110, nowrap: true },
  status: { minWidth: 92, nowrap: true },
  platform: { minWidth: 92, nowrap: true },
  paid_barter: { minWidth: 110, nowrap: true },
  date_deal: { minWidth: 112, nowrap: true },
  tanggal: { minWidth: 112, nowrap: true },
  sku: { minWidth: 220 },
  link: { minWidth: 240 },
  pic: { minWidth: 150 },
  notes: { minWidth: 240 },
  kontak: { minWidth: 160 },
  kontak_official: { minWidth: 180 },
  room_campaign: { minWidth: 180 },
  pricelist: { minWidth: 160 },
}

function colLayout(key) {
  return COL_LAYOUT[key] || { minWidth: 140 }
}

function cellTextStyle(key) {
  if (colLayout(key).nowrap) {
    return { display: 'block', whiteSpace: 'nowrap', color: 'var(--text-primary)' }
  }
  if (key === 'link') {
    return {
      display: 'block',
      whiteSpace: 'pre-wrap',
      overflowWrap: 'anywhere',
      wordBreak: 'break-word',
      color: 'var(--text-primary)',
    }
  }
  return {
    display: 'block',
    whiteSpace: 'pre-wrap',
    overflowWrap: 'break-word',
    wordBreak: 'normal',
    color: 'var(--text-primary)',
  }
}

function LinkText({ value }) {
  const text = String(value || '')
  if (!text.trim()) return '—'
  const nodes = []
  const re = /(https?:\/\/[^\s]+)/g
  let last = 0
  let match
  let i = 0
  while ((match = re.exec(text))) {
    if (match.index > last) {
      nodes.push(<span key={`t${i}`}>{text.slice(last, match.index)}</span>)
      i += 1
    }
    nodes.push(
      <a
        key={`a${i}`}
        href={match[1]}
        target="_blank"
        rel="noreferrer"
        style={{ color: 'var(--text-secondary)', overflowWrap: 'anywhere', wordBreak: 'break-word' }}
      >
        {match[1]}
      </a>,
    )
    i += 1
    last = match.index + match[0].length
  }
  if (last < text.length) nodes.push(<span key={`t${i}`}>{text.slice(last)}</span>)
  return <span style={cellTextStyle('link')}>{nodes}</span>
}

function Chip({ children, tone }) {
  return (
    <span style={{
      display: 'inline-block',
      fontSize: 11,
      padding: '3px 8px',
      borderRadius: 8,
      background: tone?.background || 'var(--bg-elevated)',
      color: tone?.color || 'var(--text-secondary)',
      fontWeight: 600,
    }}>
      {children}
    </span>
  )
}

function Field({ label, required, children }) {
  return (
    <div>
      <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', display: 'block', marginBottom: 5 }}>
        {label} {required ? <span style={{ color: 'var(--accent-primary)' }}>*</span> : null}
      </label>
      {children}
    </div>
  )
}

function Control({ field, value, onChange }) {
  if (field.type === 'textarea') {
    return (
      <textarea
        rows={3}
        value={value || ''}
        onChange={(e) => onChange(e.target.value)}
        style={{ ...inputStyle, resize: 'vertical', minHeight: 72 }}
      />
    )
  }
  if (field.type === 'periode') {
    return (
      <select value={value || ''} onChange={(e) => onChange(e.target.value)} style={{ ...inputStyle, cursor: 'pointer' }}>
        {SUSI_PERIODS.map((row) => (
          <option key={row.value} value={row.value}>{row.label}</option>
        ))}
      </select>
    )
  }
  if (field.type === 'status') {
    return (
      <select value={value || ''} onChange={(e) => onChange(e.target.value)} style={{ ...inputStyle, cursor: 'pointer' }}>
        <option value="">Pilih status</option>
        {(SUSI_STATUSES[field.sheet] || []).map((row) => (
          <option key={row} value={row}>{row}</option>
        ))}
      </select>
    )
  }
  if (field.type === 'platform') {
    return (
      <select value={value || ''} onChange={(e) => onChange(e.target.value)} style={{ ...inputStyle, cursor: 'pointer' }}>
        <option value="">Pilih platform</option>
        {SUSI_PLATFORMS.map((row) => <option key={row} value={row}>{row}</option>)}
      </select>
    )
  }
  if (field.type === 'paid_barter') {
    return (
      <select value={value || ''} onChange={(e) => onChange(e.target.value)} style={{ ...inputStyle, cursor: 'pointer' }}>
        <option value="">Pilih</option>
        {SUSI_PAID_BARTER.map((row) => <option key={row} value={row}>{row}</option>)}
      </select>
    )
  }
  if (field.type === 'bool') {
    return (
      <select
        value={value === true ? 'true' : value === false ? 'false' : ''}
        onChange={(e) => onChange(e.target.value === 'true')}
        style={{ ...inputStyle, cursor: 'pointer' }}
      >
        <option value="false">false</option>
        <option value="true">true</option>
      </select>
    )
  }
  return (
    <input
      type={field.type === 'date' ? 'date' : field.type === 'number' ? 'number' : 'text'}
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value)}
      style={inputStyle}
    />
  )
}

function Board({ sheet }) {
  const meta = susiSheetById(sheet)
  const schema = (SUSI_FIELDS[sheet] || []).map((field) => ({ ...field, sheet }))
  const formSchema = schema.filter((field) => field.type !== 'computed')
  const columns = SUSI_TABLE_COLUMNS[sheet] || formSchema.map((field) => field.key)
  const [form, setForm] = useState(() => emptyForm(sheet))
  const [editId, setEditId] = useState('')
  const [rows, setRows] = useState([])
  const [total, setTotal] = useState(0)
  const [counts, setCounts] = useState({})
  const [page, setPage] = useState(1)
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('')
  const [periode, setPeriode] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notif, setNotif] = useState('')
  const [openForm, setOpenForm] = useState(false)
  const [periodes, setPeriodes] = useState([])
  const [paidView, setPaidView] = useState('tracker')

  const hasPeriode = schema.some((field) => field.key === 'periode' || field.key === 'month')
  const paidPreview = sheet === 'paid_con' ? computePaidCon(form) : null

  async function load(nextPage = page) {
    setLoading(true)
    setError('')
    try {
      const qs = new URLSearchParams({
        sheet,
        page: String(nextPage),
        q,
        status,
        periode,
      })
      const res = await fetch(`/api/susi-tracker?${qs}`, { cache: 'no-store' })
      const json = await res.json()
      if (json.error) throw new Error(json.error)
      setRows(json.rows || [])
      setTotal(json.total || 0)
      setCounts(json.counts || {})
      setPeriodes(json.periodes || [])
      setPage(json.page || nextPage)
    } catch (err) {
      setError(err.message)
    }
    setLoading(false)
  }

  useEffect(() => {
    setForm(emptyForm(sheet))
    setEditId('')
    setPage(1)
    setStatus('')
    setPeriode('')
    setQ('')
    setOpenForm(false)
    setPaidView('tracker')
  }, [sheet])

  useEffect(() => {
    load(1)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheet, status, periode])

  const pages = Math.max(1, Math.ceil(total / SUSI_PAGE_SIZE))
  const statusOptions = useMemo(() => {
    const fromSheet = SUSI_STATUSES[sheet] || []
    const extra = Object.keys(counts).filter((key) => key && key !== '(kosong)' && !fromSheet.includes(key))
    return [...fromSheet, ...extra]
  }, [sheet, counts])

  function startEdit(row) {
    const next = emptyForm(sheet)
    for (const field of formSchema) next[field.key] = row[field.key] ?? next[field.key]
    setForm(next)
    setEditId(row.id)
    setOpenForm(true)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function save(event) {
    event.preventDefault()
    setSaving(true)
    setNotif('')
    try {
      const res = await fetch(editId ? `/api/susi-tracker/${editId}` : '/api/susi-tracker', {
        method: editId ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, sheet }),
      })
      const json = await res.json()
      if (json.error) throw new Error(json.error)
      setNotif(editId ? 'Perubahan disimpan.' : 'Data baru ditambahkan.')
      setForm(emptyForm(sheet))
      setEditId('')
      setOpenForm(false)
      await load(editId ? page : 1)
    } catch (err) {
      setNotif(err.message)
    }
    setSaving(false)
  }

  async function remove(row) {
    if (!window.confirm(`Hapus ${row.username || 'baris ini'}?`)) return
    const res = await fetch(`/api/susi-tracker/${row.id}`, { method: 'DELETE' })
    const json = await res.json()
    if (json.error) {
      setError(json.error)
      return
    }
    await load(page)
  }

  const exportQs = new URLSearchParams({ sheet, q, status, periode })
  const ghostBtn = {
    padding: '8px 12px', borderRadius: 8, border: '1px solid var(--border-default)',
    background: 'var(--bg-surface)', color: 'var(--text-secondary)', textDecoration: 'none',
    fontSize: 13, cursor: 'pointer', fontFamily: 'inherit',
  }
  const primaryBtn = {
    ...ghostBtn, border: 'none', background: 'var(--accent-primary)', color: 'var(--primary-foreground)', fontWeight: 600,
  }

  return (
    <div className="ds-page" style={{ maxWidth: sheet === 'paid_con' ? 1100 : '100%', margin: '0 auto', padding: '4px 4px 48px', fontFamily: 'sans-serif', color: 'var(--text-primary)' }}>
      <SusiNav activeSheet={sheet} />
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, alignItems: 'flex-end', marginBottom: 18, flexWrap: 'wrap' }}>
        <div>
          <p style={{ margin: 0, fontSize: 'clamp(22px, 2vw, 28px)', fontWeight: 600, letterSpacing: '-0.02em', lineHeight: 1.2 }}>{meta.label}</p>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--accent-primary)' }}>
            {sheet === 'paid_con'
              ? `${total} kreator`
              : (meta.sub || 'Status mengikuti Excel Susi.')}
          </p>
        </div>
        {sheet === 'paid_con' ? (
          <div style={{ display: 'flex', gap: 8, background: 'transparent', padding: 0 }}>
            {[
              { id: 'tracker', label: 'Tracker' },
              { id: 'benchmark', label: 'Benchmark' },
            ].map((tab) => {
              const active = paidView === tab.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  className={`filter-seg${active ? ' is-active' : ''}`}
                  onClick={() => setPaidView(tab.id)}
                >
                  {tab.label}
                </button>
              )
            })}
          </div>
        ) : (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {Object.entries(counts).map(([key, value]) => (
              <Chip key={key} tone={statusTone(key === '(kosong)' ? '' : key)}>
                {key}: {value}
              </Chip>
            ))}
          </div>
        )}
      </div>

      {sheet === 'paid_con' && paidView === 'tracker' && Object.keys(counts).length ? (
        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginBottom: 16, fontSize: 13, color: 'var(--accent-primary)' }}>
          {Object.entries(counts).map(([key, value]) => (
            <span key={key}>
              <strong style={{ color: statusTone(key).color }}>{value}</strong>
              {' '}{key === 'STRONG PAID CANDIDATE' ? 'Strong' : key === 'PAID CANDIDATE' ? 'Candidate' : key}
            </span>
          ))}
        </div>
      ) : null}

      {sheet === 'paid_con' && paidView === 'benchmark' ? <PaidConBenchmark /> : null}
      {sheet === 'paid_con' && paidView === 'benchmark' ? null : (<>

      <div style={{
        display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 16,
      }}>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') load(1) }}
          placeholder={sheet === 'paid_con' ? 'Cari username' : 'Cari username, MCN, agensi'}
          style={{ ...inputStyle, maxWidth: 240, padding: '8px 12px' }}
        />
        {statusOptions.length ? (
          <select value={status} onChange={(e) => setStatus(e.target.value)} style={{ ...inputStyle, width: 160, cursor: 'pointer', padding: '8px 12px' }}>
            <option value="">Semua status</option>
            {statusOptions.map((row) => <option key={row} value={row}>{row}</option>)}
          </select>
        ) : null}
        {hasPeriode && periodes.length ? (
          <select value={periode} onChange={(e) => setPeriode(e.target.value)} style={{ ...inputStyle, width: 180, cursor: 'pointer', padding: '8px 12px' }}>
            <option value="">Semua bulan</option>
            {periodes.map((value) => {
              const found = SUSI_PERIODS.find((row) => row.value === value)
              return <option key={value} value={value}>{found?.label || value}</option>
            })}
          </select>
        ) : null}
        <button type="button" onClick={() => load(1)} style={ghostBtn}>Cari</button>
        <span style={{ flex: 1 }} />
        <a href={`/api/susi-tracker?${exportQs}&export=xlsx`} style={ghostBtn}>Excel</a>
        <a href={`/api/susi-tracker?${exportQs}&export=csv`} style={ghostBtn}>CSV</a>
        <a href={`/api/susi-tracker?${exportQs}&export=md`} style={ghostBtn}>Markdown</a>
        <button type="button" onClick={() => { setOpenForm(true); setEditId(''); setForm(emptyForm(sheet)) }} style={primaryBtn}>
          + Input
        </button>
      </div>

      {openForm ? (
        <form onSubmit={save} className="glass-box" style={{
          padding: 18, marginBottom: 16,
        }}>
          <p style={{ margin: '0 0 12px', fontWeight: 600, fontSize: 14 }}>
            {editId ? 'Ubah data' : 'Input data'}
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: 12 }}>
            {formSchema.map((field) => (
              <div key={field.key} style={field.type === 'textarea' ? { gridColumn: '1 / -1' } : undefined}>
                <Field label={field.label} required={field.required}>
                  <Control
                    field={field}
                    value={form[field.key]}
                    onChange={(value) => setForm((prev) => ({ ...prev, [field.key]: value }))}
                  />
                </Field>
              </div>
            ))}
          </div>
          {paidPreview ? (
            <div style={{
              marginTop: 14, padding: 12, borderRadius: 10, background: 'var(--bg-elevated)',
              display: 'grid', gap: 8, fontSize: 12, color: 'var(--accent-primary)',
            }}>
              <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center' }}>
                <Chip tone={statusTone(paidPreview.status)}>{paidPreview.status}</Chip>
                <span>{formatPaidConValue('total_gmv', paidPreview.total_gmv)}</span>
                <span>{paidPreview.total_pass} PASS</span>
                <span>{paidPreview.benchmark_level}</span>
                <span>{paidPreview.offer_video}</span>
              </div>
              {paidPreview.notes ? <p style={{ margin: 0, lineHeight: 1.5 }}>{paidPreview.notes}</p> : null}
            </div>
          ) : null}
          {notif ? (
            <p style={{ margin: '12px 0 0', fontSize: 13, color: notif.includes('simpan') || notif.includes('tambah') ? 'var(--status-positive)' : 'var(--status-negative)' }}>
              {notif}
            </p>
          ) : null}
          <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
            <button type="submit" disabled={saving} style={{ ...primaryBtn, opacity: saving ? 0.6 : 1 }}>
              {saving ? 'Menyimpan...' : 'Simpan'}
            </button>
            <button type="button" onClick={() => { setOpenForm(false); setEditId(''); setForm(emptyForm(sheet)) }} style={ghostBtn}>
              Batal
            </button>
          </div>
        </form>
      ) : null}

      {sheet === 'paid_con' ? (
        <>
          <PaidConList rows={rows} loading={loading} error={error} onEdit={startEdit} onRemove={remove} />
          {pages > 1 ? (
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 4px', color: 'var(--accent-primary)', fontSize: 12 }}>
              <span>{page} / {pages}</span>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" disabled={page <= 1} onClick={() => load(page - 1)} style={ghostBtn}>Sebelumnya</button>
                <button type="button" disabled={page >= pages} onClick={() => load(page + 1)} style={ghostBtn}>Berikutnya</button>
              </div>
            </div>
          ) : null}
        </>
      ) : (
      <>
      <style>{`
        .susi-sheet-scroller {
          background: var(--glass-fill);
          border: var(--glass-border);
          box-shadow: var(--glass-shadow);
          border-radius: var(--radius-card);
          overflow: auto;
          max-height: calc(100vh - 280px);
          scrollbar-color: var(--kilap-purple-soft) var(--kilap-purple-background);
        }
        .susi-sheet-scroller::-webkit-scrollbar { width: 10px; height: 10px; }
        .susi-sheet-scroller::-webkit-scrollbar-track { background: var(--kilap-purple-background); border-radius: 10px; }
        .susi-sheet-scroller::-webkit-scrollbar-thumb { background: var(--kilap-purple-soft); border-radius: 10px; }
        .susi-sheet-scroller::-webkit-scrollbar-thumb:hover { background: var(--kilap-purple-accent); }
        .susi-sheet-table {
          width: max-content;
          min-width: 100%;
          border-collapse: separate;
          border-spacing: 0;
        }
        .susi-sheet-table th {
          position: sticky;
          top: 0;
          z-index: 3;
          background: var(--bg-elevated);
          box-shadow: inset 0 -1px 0 var(--border-default);
        }
        .susi-sheet-table th:first-child,
        .susi-sheet-table td:first-child {
          position: sticky;
          left: 0;
          z-index: 2;
          background: var(--bg-surface);
          box-shadow: 4px 0 8px rgba(17, 24, 39, 0.04);
        }
        .susi-sheet-table th:first-child {
          z-index: 5;
          background: var(--bg-elevated);
        }
        .susi-sheet-table th:last-child,
        .susi-sheet-table td:last-child {
          position: sticky;
          right: 0;
          z-index: 2;
          background: var(--bg-surface);
          box-shadow: -4px 0 8px rgba(17, 24, 39, 0.04);
        }
        .susi-sheet-table th:last-child {
          z-index: 5;
          background: var(--bg-elevated);
        }
      `}</style>
      <div className="susi-sheet-scroller">
        {error ? <p style={{ padding: 16, color: 'var(--status-negative)' }}>{error}</p> : null}
        <table className="susi-sheet-table">
          <thead>
            <tr>
              {columns.map((key) => (
                <th key={key} style={{
                  textAlign: 'left', fontSize: 12, color: 'var(--accent-primary)', padding: '12px 14px',
                  whiteSpace: 'nowrap', minWidth: colLayout(key).minWidth, fontWeight: 600,
                }}>
                  {(schema.find((field) => field.key === key)?.label) || key}
                </th>
              ))}
              <th style={{ minWidth: 120, width: 120, padding: '12px 14px' }} />
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={columns.length + 1} style={{ padding: 24, color: 'var(--accent-primary)' }}>Memuat data...</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={columns.length + 1} style={{ padding: 24, color: 'var(--accent-primary)' }}>Belum ada data di sheet ini.</td></tr>
            ) : rows.map((row) => (
              <tr key={row.id}>
                {columns.map((key) => (
                  <td key={key} style={{
                    padding: '12px 14px',
                    borderBottom: '1px solid var(--border-subtle)',
                    fontSize: 13,
                    verticalAlign: 'top',
                    minWidth: colLayout(key).minWidth,
                    color: 'var(--text-primary)',
                  }}>
                    {key === 'status' || key === 'benchmark_level' || PAID_CON_PASS_KEYS.includes(key) ? (
                      <Chip tone={statusTone(row[key])}>{row[key] || '—'}</Chip>
                    ) : key === 'link' ? (
                      <LinkText value={row[key]} />
                    ) : (
                      <span style={cellTextStyle(key)}>
                        {formatCell(key, row[key])}
                      </span>
                    )}
                  </td>
                ))}
                <td style={{
                  padding: '12px 14px',
                  borderBottom: '1px solid var(--border-subtle)',
                  whiteSpace: 'nowrap',
                  minWidth: 120,
                }}>
                  <button type="button" onClick={() => startEdit(row)} style={{
                    marginRight: 8, border: 'none', background: 'transparent', color: 'var(--text-secondary)',
                    cursor: 'pointer', fontSize: 12, fontWeight: 600,
                  }}>Ubah</button>
                  <button type="button" onClick={() => remove(row)} style={{
                    border: 'none', background: 'transparent', color: 'var(--status-negative)',
                    cursor: 'pointer', fontSize: 12, fontWeight: 600,
                  }}>Hapus</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 4px 0', color: 'var(--accent-primary)', fontSize: 12 }}>
        <span>Halaman {page} dari {pages}</span>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" disabled={page <= 1} onClick={() => load(page - 1)} style={{
            padding: '6px 10px', borderRadius: 8, border: '1px solid var(--border-default)', background: 'var(--bg-surface)',
            cursor: page <= 1 ? 'default' : 'pointer',
          }}>Sebelumnya</button>
          <button type="button" disabled={page >= pages} onClick={() => load(page + 1)} style={{
            padding: '6px 10px', borderRadius: 8, border: '1px solid var(--border-default)', background: 'var(--bg-surface)',
            cursor: page >= pages ? 'default' : 'pointer',
          }}>Berikutnya</button>
        </div>
      </div>
      </>
      )}
      </>)}
    </div>
  )
}

export default function SusiTrackerBoard({ sheet = 'mcn' }) {
  return (
    <Suspense fallback={<div style={{ padding: 24 }}>Memuat tracker...</div>}>
      <Board sheet={sheet} />
    </Suspense>
  )
}
