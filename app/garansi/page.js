'use client'
import { useEffect, useRef, useState } from 'react'
import MarketplaceNav from '../analytics/MarketplaceNav'
import {
  garansiAdminFilterOptions,
  garansiAdminSelectOptions,
  GARANSI_HISTORY_PAGE_SIZE,
  GARANSI_KATEGORI,
  GARANSI_MAX_BYTES,
  GARANSI_MIME,
  GARANSI_NOTES_MAX,
  GARANSI_PAGE_SIZE,
  GARANSI_PLATFORMS,
} from '../../lib/garansi/constants'
import { daysBetweenJakarta, resiStatusLabel } from '../../lib/garansi/status'
import { downloadRows } from '../../components/ExportButtons'
import { DataReveal, LoadingState, rowAction } from '../../components/ui'
import KategoriDonut from './KategoriDonut'

function todayJakarta() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' })
}

const CONTOH_BUKTI = '/garansi/contoh-bukti-telegram.jpg'

const EMPTY_FORM = {
  tanggal_proses: '',
  admin_proses: '',
  platform: '',
  kategori_garansi: '',
  username: '',
  nama_penerima: '',
  resi_garansi: '',
  catatan: '',
}

async function readApiJson(res) {
  const text = await res.text()
  try {
    return JSON.parse(text)
  } catch {
    if (res.status === 413) {
      throw new Error('Ukuran bukti terlalu besar. Maksimal 10MB.')
    }
    throw new Error('Gagal menyimpan. Coba unggah ulang bukti atau muat ulang halaman.')
  }
}

function Field({ label, required, hint, children }) {
  return (
    <label style={{ display: 'block' }}>
      <span style={{
        fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)',
        display: 'block', marginBottom: 5,
      }}>
        {label} {required ? <span style={{ color: 'var(--text-primary)' }}>*</span> : (
          <span style={{ color: 'var(--text-muted)', fontWeight: 500 }}> (opsional)</span>
        )}
      </span>
      {children}
      {hint ? (
        <span style={{ display: 'block', margin: '5px 0 0', fontSize: 11, color: 'var(--text-muted)' }}>{hint}</span>
      ) : null}
    </label>
  )
}

const inputStyle = {
  width: '100%', padding: '9px 12px', borderRadius: 8,
  border: '1px solid var(--border-default)', fontSize: 13, color: 'var(--text-primary)',
  background: 'var(--bg-surface)', boxSizing: 'border-box', outline: 'none',
}

const selectStyle = { ...inputStyle, cursor: 'pointer' }

/** `2026-11-29` shown the same way as the input time column: `29 Nov 2026`. */
function formatTanggal(iso) {
  const date = new Date(`${String(iso || '').slice(0, 10)}T00:00:00Z`)
  if (Number.isNaN(date.getTime())) return iso || '-'
  return date.toLocaleDateString('id-ID', {
    timeZone: 'UTC',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

function formatWaktu(iso) {
  if (!iso) return '-'
  return new Date(iso).toLocaleString('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function formatWaktuLengkap(iso) {
  if (!iso) return '-'
  return new Date(iso).toLocaleString('id-ID', {
    timeZone: 'Asia/Jakarta',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function actionTone(action) {
  if (action === 'created') return { background: 'var(--status-success-bg)', color: 'var(--status-positive)' }
  if (action === 'resi_added' || action === 'resi_changed') {
    return { background: 'var(--status-warning-bg)', color: 'var(--text-primary)' }
  }
  if (action === 'deleted') return { background: 'var(--status-negative-bg)', color: 'var(--status-negative)' }
  if (action === 'bukti_replaced') return { background: 'var(--status-info-bg)', color: 'var(--status-info)' }
  return { background: 'var(--bg-elevated)', color: 'var(--text-secondary)' }
}

function HistoryTimeline({ events, emptyText }) {
  if (!events?.length) {
    return (
      <p style={{ color: 'var(--text-muted)', fontSize: 14, textAlign: 'center', padding: '40px 0' }}>
        {emptyText || 'Belum ada history.'}
      </p>
    )
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
      {events.map((event, index) => (
        <div key={event.id} style={{ display: 'flex', gap: 12 }}>
          <div style={{
            width: 16, flexShrink: 0, display: 'flex', flexDirection: 'column', alignItems: 'center',
          }}>
            <span style={{
              width: 10, height: 10, borderRadius: 999, marginTop: 6, flexShrink: 0,
              background: actionTone(event.action).color,
            }} />
            {index < events.length - 1 ? (
              <span style={{ width: 2, flex: 1, background: 'var(--bg-elevated)', minHeight: 18 }} />
            ) : null}
          </div>
          <div style={{
            flex: 1, padding: '0 0 16px', minWidth: 0,
          }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <Chip tone={actionTone(event.action)}>{event.action_label || event.action}</Chip>
              <Chip>{event.actor_label || event.admin_proses || 'Admin'}</Chip>
            </div>
            <p style={{ margin: '6px 0 2px', fontSize: 14, fontWeight: 600, color: 'var(--text-primary)' }}>
              {event.summary}
            </p>
            <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)' }}>
              {formatWaktuLengkap(event.at)} · oleh {event.actor_label || event.admin_proses || 'Admin'}
            </p>
            {event.changes?.length ? (
              <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 4 }}>
                {event.changes.map((change) => (
                  <p key={`${event.id}-${change.field}`} style={{
                    margin: 0, fontSize: 12, color: 'var(--text-secondary)',
                    background: 'var(--bg-elevated)', border: '1px solid var(--border-default)',
                    borderRadius: 8, padding: '6px 8px',
                  }}>
                    <strong>{change.label}:</strong> {change.from} → {change.to}
                  </p>
                ))}
              </div>
            ) : null}
            {event.bukti_changed && event.action !== 'created' ? (
              <p style={{ margin: '6px 0 0', fontSize: 12, color: 'var(--text-muted)' }}>
                Bukti screenshot juga diganti.
              </p>
            ) : null}
          </div>
        </div>
      ))}
    </div>
  )
}

function hasResi(value) {
  const v = String(value || '').trim()
  return Boolean(v) && v !== '-'
}

function isTypingTarget(target) {
  if (!target) return false
  const tag = String(target.tagName || '').toUpperCase()
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true
  return Boolean(target.isContentEditable)
}

function fileFromClipboard(event) {
  const items = event.clipboardData?.items
  if (!items) return null
  for (const item of items) {
    if (item.kind === 'file' && GARANSI_MIME[item.type]) {
      return item.getAsFile()
    }
  }
  return null
}

function validateImageFile(file) {
  if (!file) return 'Bukti proses garansi wajib diisi.'
  if (file.type && !GARANSI_MIME[file.type] && file.type !== 'image/jpg') {
    return 'Format gambar harus PNG, JPG, atau JPEG.'
  }
  if (file.size > GARANSI_MAX_BYTES) {
    return 'Ukuran gambar maksimal 10MB.'
  }
  return ''
}

function platformTone(platform) {
  if (platform === 'Shopee') return { background: '#FFF0E6', color: '#993C1D' }
  if (platform === 'TikTok') return { background: 'var(--bg-elevated)', color: 'var(--text-primary)' }
  if (platform === 'Whatsapp') return { background: '#ECFDF5', color: '#065F46' }
  return { background: '#EEF2FF', color: '#3730A3' }
}

function statusTone(waiting, hPlus) {
  if (waiting) return { background: 'var(--status-warning-bg)', color: 'var(--status-warning)' }
  if (hPlus >= 4) return { background: 'var(--status-negative-bg)', color: 'var(--status-negative)' }
  if (hPlus === 3) return { background: 'var(--status-warning-bg)', color: 'var(--text-primary)' }
  return { background: 'var(--status-success-bg)', color: 'var(--status-positive)' }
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
      maxWidth: 220,
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap',
    }}>
      {children}
    </span>
  )
}

function btnPrimary(disabled) {
  return {
    padding: '9px 20px',
    borderRadius: 8,
    border: 'none',
    background: disabled ? 'var(--border-default)' : 'var(--accent-primary)',
    color: disabled ? 'var(--accent-primary)' : 'var(--primary-foreground)',
    cursor: disabled ? 'default' : 'pointer',
    fontSize: 13,
    fontWeight: 600,
  }
}

function btnGhost() {
  return {
    padding: '9px 16px',
    borderRadius: 8,
    border: '1px solid var(--border-default)',
    background: 'var(--bg-surface)',
    cursor: 'pointer',
    fontSize: 13,
    color: 'var(--text-secondary)',
  }
}

export default function GaransiPage() {
  const [form, setForm] = useState({ ...EMPTY_FORM, tanggal_proses: todayJakarta() })
  const [imageFile, setImageFile] = useState(null)
  const [imagePreview, setImagePreview] = useState('')
  const [existingImage, setExistingImage] = useState(false)
  const [saving, setSaving] = useState(false)
  const [notif, setNotif] = useState('')
  const [editId, setEditId] = useState(null)

  const [rows, setRows] = useState([])
  const [total, setTotal] = useState(0)
  const [kategoriCounts, setKategoriCounts] = useState([])
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [canManage, setCanManage] = useState(false)

  const [q, setQ] = useState('')
  const [filterAdmin, setFilterAdmin] = useState('')
  const [filterPlatform, setFilterPlatform] = useState('')
  const [filterKategori, setFilterKategori] = useState('')
  const [filterResi, setFilterResi] = useState('')
  const [filterStart, setFilterStart] = useState('')
  const [filterEnd, setFilterEnd] = useState('')

  const [previewRow, setPreviewRow] = useState(null)
  const [contohOpen, setContohOpen] = useState(false)
  const [resiRow, setResiRow] = useState(null)
  const [resiDraft, setResiDraft] = useState('')
  const [resiSaving, setResiSaving] = useState(false)
  const [deletingId, setDeletingId] = useState('')
  const [view, setView] = useState('catatan')
  const [historyRows, setHistoryRows] = useState([])
  const [historyTotal, setHistoryTotal] = useState(0)
  const [historyPage, setHistoryPage] = useState(1)
  const [historyLoading, setHistoryLoading] = useState(false)
  const [historyError, setHistoryError] = useState('')
  const [historyQ, setHistoryQ] = useState('')
  const [historyAdmin, setHistoryAdmin] = useState('')
  const [historyAction, setHistoryAction] = useState('')
  const [exporting, setExporting] = useState(false)
  const [historyRow, setHistoryRow] = useState(null)
  const [historyDetail, setHistoryDetail] = useState([])
  const [historyDetailLoading, setHistoryDetailLoading] = useState(false)
  const fileRef = useRef(null)
  const pasteRef = useRef(null)
  const formRef = useRef(null)

  const previewSrc = imagePreview || (editId && existingImage ? `/api/garansi/${editId}/bukti` : '')

  useEffect(() => {
    fetchRows()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, filterAdmin, filterPlatform, filterKategori, filterResi, filterStart, filterEnd])

  useEffect(() => {
    if (view !== 'history') return
    fetchHistory()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, historyPage, historyAdmin, historyAction])

  useEffect(() => {
    function onPaste(event) {
      if (isTypingTarget(event.target)) return
      const file = fileFromClipboard(event)
      if (!file) {
        if (pasteRef.current && pasteRef.current.contains(event.target)) {
          setNotif('error:Clipboard tidak berisi gambar PNG/JPG yang didukung.')
        }
        return
      }
      event.preventDefault()
      const invalid = validateImageFile(file)
      if (invalid) {
        setNotif(`error:${invalid}`)
        setTimeout(() => setNotif(''), 4000)
        return
      }
      setImageFile(file)
      setExistingImage(false)
      setImagePreview((prev) => {
        if (prev && prev.startsWith('blob:')) URL.revokeObjectURL(prev)
        return URL.createObjectURL(file)
      })
      setNotif('ok:Screenshot siap diunggah saat disimpan.')
      setTimeout(() => setNotif(''), 4000)
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [])

  function showNotif(type, message) {
    setNotif(`${type}:${message}`)
    setTimeout(() => setNotif(''), 4000)
  }

  function applyImageFile(file) {
    const invalid = validateImageFile(file)
    if (invalid) {
      showNotif('error', invalid)
      return
    }
    setImageFile(file)
    setExistingImage(false)
    setImagePreview((prev) => {
      if (prev && prev.startsWith('blob:')) URL.revokeObjectURL(prev)
      return URL.createObjectURL(file)
    })
    showNotif('ok', 'Screenshot siap diunggah saat disimpan.')
  }

  function resetForm() {
    setForm({ ...EMPTY_FORM, tanggal_proses: todayJakarta() })
    setImageFile(null)
    setImagePreview((prev) => {
      if (prev && prev.startsWith('blob:')) URL.revokeObjectURL(prev)
      return ''
    })
    setExistingImage(false)
    setEditId(null)
    if (fileRef.current) fileRef.current.value = ''
  }

  function applySavedRow(row) {
    if (!row?.id) return
    setRows((prev) => {
      const idx = prev.findIndex((item) => item.id === row.id)
      if (idx === -1) return [row, ...prev]
      const next = [...prev]
      next[idx] = { ...next[idx], ...row }
      return next
    })
    setHistoryRow((prev) => (prev?.id === row.id ? { ...prev, ...row } : prev))
    if (editId === row.id) {
      setForm((prev) => ({ ...prev, resi_garansi: row.resi_garansi || prev.resi_garansi }))
    }
  }

  async function fetchRows(options = {}) {
    const silent = Boolean(options.silent)
    if (!silent) {
      setLoading(true)
      setError('')
    }
    const params = new URLSearchParams()
    if (q.trim()) params.set('q', q.trim())
    if (filterAdmin) params.set('admin', filterAdmin)
    if (filterPlatform) params.set('platform', filterPlatform)
    if (filterKategori) params.set('kategori', filterKategori)
    if (filterResi) params.set('resi', filterResi)
    if (filterStart) params.set('start', filterStart)
    if (filterEnd) params.set('end', filterEnd)
    params.set('page', String(page))
    try {
      const res = await fetch(`/api/garansi?${params.toString()}`, { cache: 'no-store' })
      const json = await readApiJson(res)
      if (!res.ok) throw new Error(json.error || 'Gagal memuat data.')
      setRows(json.rows || [])
      setTotal(json.total || 0)
      setKategoriCounts(Array.isArray(json.kategoriCounts) ? json.kategoriCounts : [])
      setCanManage(Boolean(json.canManage))
      setError('')
    } catch (err) {
      if (!silent) {
        setError(err.message)
        setRows([])
        setTotal(0)
        setKategoriCounts([])
      }
    }
    if (!silent) setLoading(false)
  }

  async function exportGaransi(format) {
    if (exporting) return
    setExporting(true)
    try {
      const all = []
      let pageNo = 1
      let totalCount = 0
      do {
        const params = new URLSearchParams()
        if (q.trim()) params.set('q', q.trim())
        if (filterAdmin) params.set('admin', filterAdmin)
        if (filterPlatform) params.set('platform', filterPlatform)
        if (filterKategori) params.set('kategori', filterKategori)
        if (filterResi) params.set('resi', filterResi)
        if (filterStart) params.set('start', filterStart)
        if (filterEnd) params.set('end', filterEnd)
        params.set('page', String(pageNo))
        const res = await fetch(`/api/garansi?${params.toString()}`, { cache: 'no-store' })
        const json = await readApiJson(res)
        if (!res.ok) throw new Error(json.error || 'Gagal mengekspor data.')
        all.push(...(json.rows || []))
        totalCount = Number(json.total) || all.length
        pageNo += 1
      } while (all.length < totalCount && pageNo <= 500)
      downloadRows({
        filename: 'tracker-garansi',
        columns: [
          { label: 'Tanggal', key: 'tanggal_proses' },
          { label: 'Admin', key: 'admin_proses' },
          { label: 'Platform', key: 'platform' },
          { label: 'Kategori', key: 'kategori_garansi' },
          { label: 'Nama penerima', key: 'nama_penerima' },
          { label: 'Username', key: 'username' },
          { label: 'Resi Garansi', key: 'resi_garansi' },
          { label: 'Status', value: (row) => row.resi_status || (hasResi(row.resi_garansi) ? resiStatusLabel(row.resi_h_plus || 0) : 'Menunggu resi') },
          { label: 'Bukti', value: (row) => row.has_bukti ? 'Ada' : 'Tidak' },
          { label: 'Notes', key: 'catatan' },
          { label: 'Waktu input', value: (row) => formatWaktu(row.created_at) },
        ],
        rows: all,
        format,
      })
    } catch (err) {
      setError(err.message)
    }
    setExporting(false)
  }

  async function fetchHistory() {
    setHistoryLoading(true)
    setHistoryError('')
    const params = new URLSearchParams()
    if (historyQ.trim()) params.set('q', historyQ.trim())
    if (historyAdmin) params.set('admin', historyAdmin)
    if (historyAction) params.set('action', historyAction)
    params.set('page', String(historyPage))
    try {
      const res = await fetch(`/api/garansi/history?${params.toString()}`, { cache: 'no-store' })
      const json = await readApiJson(res)
      if (!res.ok) throw new Error(json.error || 'Gagal memuat history.')
      setHistoryRows(json.rows || [])
      setHistoryTotal(json.total || 0)
    } catch (err) {
      setHistoryError(err.message)
      setHistoryRows([])
      setHistoryTotal(0)
    }
    setHistoryLoading(false)
  }

  async function openHistory(row) {
    setHistoryRow(row)
    setHistoryDetail([])
    setHistoryDetailLoading(true)
    try {
      const res = await fetch(`/api/garansi/${row.id}/history`, { cache: 'no-store' })
      const json = await readApiJson(res)
      if (!res.ok) throw new Error(json.error || 'Gagal memuat history.')
      setHistoryDetail(json.events || [])
    } catch (err) {
      showNotif('error', err.message)
      setHistoryRow(null)
    }
    setHistoryDetailLoading(false)
  }

  function handleChange(event) {
    const { name, value } = event.target
    setForm((prev) => ({ ...prev, [name]: value }))
  }

  function handleFilePick(event) {
    const file = event.target.files?.[0]
    if (file) applyImageFile(file)
  }

  function handlePasteZone(event) {
    const file = fileFromClipboard(event)
    if (!file) {
      showNotif('error', 'Clipboard tidak berisi gambar PNG/JPG yang didukung.')
      return
    }
    event.preventDefault()
    applyImageFile(file)
  }

  function appendRowFields(body, fields) {
    Object.entries(fields).forEach(([key, value]) => {
      body.append(key, String(value || '').trim())
    })
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (saving) return
    for (const [key, label] of [
      ['tanggal_proses', 'Tanggal Proses'],
      ['admin_proses', 'Admin Proses'],
      ['platform', 'Platform'],
      ['kategori_garansi', 'Kategori Garansi'],
      ['username', 'Username'],
      ['nama_penerima', 'Nama Penerima'],
    ]) {
      if (!String(form[key] || '').trim()) {
        showNotif('error', `${label} wajib diisi.`)
        return
      }
    }
    if (String(form.catatan || '').length > GARANSI_NOTES_MAX) {
      showNotif('error', `Catatan maksimal ${GARANSI_NOTES_MAX} karakter.`)
      return
    }
    if (!imageFile && !(editId && existingImage)) {
      showNotif('error', 'Bukti proses garansi wajib diisi.')
      return
    }
    if (imageFile) {
      const invalid = validateImageFile(imageFile)
      if (invalid) {
        showNotif('error', invalid)
        return
      }
    }

    setSaving(true)
    const body = new FormData()
    appendRowFields(body, form)
    if (imageFile) body.append('bukti', imageFile, imageFile.name || `bukti.${GARANSI_MIME[imageFile.type] || 'jpg'}`)

    try {
      const url = editId ? `/api/garansi/${editId}` : '/api/garansi'
      const res = await fetch(url, {
        method: editId ? 'PATCH' : 'POST',
        body,
      })
      const json = await readApiJson(res)
      if (!res.ok) throw new Error(json.error || 'Gagal menyimpan data.')
      showNotif('ok', editId ? 'Data garansi diperbarui.' : 'Data garansi tersimpan.')
      if (json.row) applySavedRow(json.row)
      resetForm()
      setPage(1)
      await fetchRows({ silent: true })
      if (view === 'history') await fetchHistory()
    } catch (err) {
      showNotif('error', err.message)
    }
    setSaving(false)
  }

  function startEdit(row) {
    setEditId(row.id)
    setForm({
      tanggal_proses: row.tanggal_proses,
      admin_proses: row.admin_proses,
      platform: row.platform,
      kategori_garansi: row.kategori_garansi || '',
      username: row.username,
      nama_penerima: row.nama_penerima,
      resi_garansi: hasResi(row.resi_garansi) ? row.resi_garansi : '',
      catatan: row.catatan || '',
    })
    setImageFile(null)
    setImagePreview((prev) => {
      if (prev && prev.startsWith('blob:')) URL.revokeObjectURL(prev)
      return ''
    })
    setExistingImage(Boolean(row.has_bukti))
    setResiRow(null)
    window.requestAnimationFrame(() => {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
  }

  function openResiModal(row) {
    setResiRow(row)
    setResiDraft(hasResi(row.resi_garansi) ? row.resi_garansi : '')
  }

  async function saveResi() {
    if (!resiRow || resiSaving) return
    const value = String(resiDraft || '').trim()
    if (!value || value === '-') {
      showNotif('error', 'Nomor resi wajib diisi.')
      return
    }
    setResiSaving(true)
    const body = new FormData()
    appendRowFields(body, {
      tanggal_proses: resiRow.tanggal_proses,
      admin_proses: resiRow.admin_proses,
      platform: resiRow.platform,
      kategori_garansi: resiRow.kategori_garansi || '',
      username: resiRow.username,
      nama_penerima: resiRow.nama_penerima,
      resi_garansi: value,
      catatan: resiRow.catatan || '',
    })
    try {
      const res = await fetch(`/api/garansi/${resiRow.id}`, { method: 'PATCH', body })
      const json = await readApiJson(res)
      if (!res.ok) throw new Error(json.error || 'Gagal menyimpan resi.')
      const saved = json.row || { ...resiRow, resi_garansi: value }
      const hadResi = hasResi(resiRow.resi_garansi)
      showNotif('ok', hadResi ? 'Nomor resi berhasil diubah.' : 'Nomor resi berhasil ditambahkan.')
      setResiRow(null)
      setResiDraft('')
      if (filterResi === 'belum' && hasResi(saved.resi_garansi)) {
        setFilterResi('')
      }
      applySavedRow(saved)
      await fetchRows({ silent: true })
      if (view === 'history') await fetchHistory()
      if (historyRow?.id === saved.id) await openHistory(saved)
    } catch (err) {
      showNotif('error', err.message)
    }
    setResiSaving(false)
  }

  async function handleDelete(row) {
    if (!canManage || deletingId) return
    const label = hasResi(row.resi_garansi) ? row.resi_garansi : row.nama_penerima
    const ok = window.confirm(`Hapus data garansi ${label}? Tindakan ini tidak bisa dibatalkan.`)
    if (!ok) return
    setDeletingId(row.id)
    try {
      const res = await fetch(`/api/garansi/${row.id}`, { method: 'DELETE' })
      const json = await readApiJson(res)
      if (!res.ok) throw new Error(json.error || 'Gagal menghapus data.')
      showNotif('ok', 'Data garansi dihapus.')
      if (editId === row.id) resetForm()
      if (resiRow?.id === row.id) setResiRow(null)
      await fetchRows()
    } catch (err) {
      showNotif('error', err.message)
    }
    setDeletingId('')
  }

  const totalPage = Math.max(1, Math.ceil(total / GARANSI_PAGE_SIZE))
  const ratioTotal = kategoriCounts.reduce((sum, entry) => sum + (Number(entry.total) || 0), 0)
  const historyTotalPage = Math.max(1, Math.ceil(historyTotal / GARANSI_HISTORY_PAGE_SIZE))

  return (
    <div className="ds-page" style={{ width: '100%' }}>
      <MarketplaceNav />
      {notif && (
        <div className={`app-toast ${notif.startsWith('ok:') ? 'is-ok' : 'is-error'}`} role="status">
          {notif.replace(/^(ok|error):/, '')}
        </div>
      )}

      <div style={{
        display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap',
      }}>
        {[
          { id: 'catatan', label: 'Catatan garansi' },
          { id: 'history', label: 'History' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setView(tab.id)}
            style={{
              padding: '9px 16px',
              borderRadius: 10,
              border: '1px solid var(--widget-border)',
              background: view === tab.id ? 'var(--bg-elevated)' : 'var(--bg-surface)',
              color: view === tab.id ? 'var(--text-primary)' : 'var(--text-secondary)',
              fontWeight: 600,
              fontSize: 13,
              cursor: 'pointer',
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {view === 'catatan' ? (<>
      <div
        ref={formRef}
        className="glass-box"
        style={{
          padding: 22, marginBottom: 20,
        }}
      >
        <div style={{
          display: 'flex', justifyContent: 'space-between', gap: 12,
          alignItems: 'flex-start', flexWrap: 'wrap', marginBottom: 16,
        }}>
          <div>
            <p style={{ margin: '0 0 4px', fontWeight: 600, fontSize: 18, color: 'var(--text-primary)' }}>
              {editId ? 'Edit catatan garansi' : 'Catat proses garansi'}
            </p>
            <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.45 }}>
              Isi data pembeli dan bukti dulu. Nomor resi garansi boleh dikosongkan, lalu ditambahkan dari riwayat setelah resi terbit.
            </p>
          </div>
          {editId ? (
            <span style={{
              fontSize: 12, padding: '6px 10px', borderRadius: 8,
              background: '#FFF7ED', color: 'var(--text-secondary)', fontWeight: 600,
            }}>
              Mode edit
            </span>
          ) : null}
        </div>

        <form onSubmit={handleSubmit}>
          <div style={{
            background: 'var(--bg-elevated)', borderRadius: 16, padding: 16, marginBottom: 14,
            border: '1px solid var(--border-default)',
          }}>
            <p style={{
              margin: '0 0 12px', fontSize: 11, fontWeight: 600, color: 'var(--text-secondary)',
              letterSpacing: 0,
            }}>Data proses</p>
            <div style={{
              display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: 12,
            }}>
              <Field label="Tanggal Proses" required>
                <input type="date" name="tanggal_proses" value={form.tanggal_proses}
                  onChange={handleChange} style={inputStyle} />
              </Field>
              <Field label="Admin Proses" required>
                <select name="admin_proses" value={form.admin_proses}
                  onChange={handleChange} style={selectStyle}>
                  <option value="">Pilih admin</option>
                  {garansiAdminSelectOptions(form.admin_proses).map((name) => (
                    <option key={name} value={name}>{name}</option>
                  ))}
                </select>
              </Field>
              <Field label="Platform" required>
                <select name="platform" value={form.platform}
                  onChange={handleChange} style={selectStyle}>
                  <option value="">Pilih platform</option>
                  {GARANSI_PLATFORMS.map((name) => (
                    <option key={name} value={name}>{name}</option>
                  ))}
                </select>
              </Field>
              <Field label="Kategori Garansi" required>
                <select name="kategori_garansi" value={form.kategori_garansi}
                  onChange={handleChange} style={selectStyle}>
                  <option value="">Pilih kategori</option>
                  {GARANSI_KATEGORI.map((name) => (
                    <option key={name} value={name}>{name}</option>
                  ))}
                </select>
              </Field>
            </div>
          </div>

          <div style={{
            background: 'var(--bg-elevated)', borderRadius: 16, padding: 16, marginBottom: 14,
            border: '1px solid var(--border-default)',
          }}>
            <p style={{
              margin: '0 0 12px', fontSize: 11, fontWeight: 600, color: 'var(--text-secondary)',
              letterSpacing: 0,
            }}>Penerima & resi</p>
            <div style={{
              display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: 12,
            }}>
              <Field label="Username" required>
                <input type="text" name="username" value={form.username}
                  onChange={handleChange} placeholder="Username pembeli"
                  style={inputStyle} autoComplete="off" />
              </Field>
              <Field label="Nama Penerima" required>
                <input type="text" name="nama_penerima" value={form.nama_penerima}
                  onChange={handleChange} placeholder="Nama penerima"
                  style={inputStyle} autoComplete="off" />
              </Field>
              <Field
                label="Nomor Resi Garansi"
                hint="Bukan resi pesanan customer. Boleh dikosongkan, isi nanti dari tombol Tambah resi di riwayat."
              >
                <input type="text" name="resi_garansi" value={form.resi_garansi}
                  onChange={handleChange} placeholder="Contoh: SPXID0123456789"
                  style={inputStyle} autoComplete="off" />
              </Field>
            </div>
          </div>

          <div style={{
            background: 'var(--bg-elevated)', borderRadius: 16, padding: 16, marginBottom: 16,
            border: '1px solid var(--border-default)',
          }}>
            <p style={{
              margin: '0 0 4px', fontSize: 11, fontWeight: 600, color: 'var(--text-secondary)',
              letterSpacing: 0,
            }}>Bukti proses *</p>
            <p style={{ margin: '0 0 12px', fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.45 }}>
              Bukti berupa screenshot proses garansi di Telegram, seperti contoh di samping. Tambahkan notes jika perlu.
            </p>

            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))',
              gap: 12,
              alignItems: 'stretch',
            }}>
              <div
                ref={pasteRef}
                tabIndex={0}
                aria-label="Tempel screenshot proses Telegram"
                onPaste={handlePasteZone}
                style={{
                  border: previewSrc ? '1px solid var(--border-default)' : '1.5px dashed var(--border-default)',
                  borderRadius: 16, background: 'var(--bg-surface)',
                  padding: 18, textAlign: 'center', cursor: 'text', outline: 'none',
                  display: 'flex', flexDirection: 'column', justifyContent: 'center', minHeight: 220,
                }}>
                {previewSrc ? (
                  <div>
                    <img src={previewSrc} alt="Preview bukti garansi"
                      style={{
                        maxWidth: 280, maxHeight: 180, borderRadius: 8,
                        border: '1px solid var(--border-default)', objectFit: 'cover',
                      }} />
                    <p style={{ margin: '8px 0 0', fontSize: 12, color: 'var(--text-muted)' }}>
                      {imageFile ? imageFile.name : 'Gambar tersimpan. Paste ulang untuk mengganti.'}
                    </p>
                  </div>
                ) : (
                  <>
                    <p style={{ margin: '0 0 6px', fontSize: 14, color: 'var(--text-primary)', fontWeight: 600 }}>
                      Tempel screenshot proses Telegram
                    </p>
                    <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)' }}>
                      Screenshot chat/proses garansi di Telegram · <kbd className="keycap">Ctrl+V</kbd> / <kbd className="keycap">Cmd+V</kbd> · PNG, JPG, JPEG · maks 10MB
                    </p>
                  </>
                )}
              </div>

              <button
                type="button"
                onClick={() => setContohOpen(true)}
                style={{
                  border: '1px solid var(--border-default)', borderRadius: 16, background: 'var(--bg-surface)',
                  padding: 10, cursor: 'pointer', textAlign: 'left',
                }}
              >
                <p style={{
                  margin: '0 0 8px', fontSize: 11, fontWeight: 600, color: 'var(--text-secondary)',
                  letterSpacing: 0,
                }}>
                  Contoh bukti
                </p>
                <img
                  src={CONTOH_BUKTI}
                  alt="Contoh screenshot proses garansi di Telegram"
                  style={{
                    width: '100%', height: 168, objectFit: 'cover', objectPosition: 'top left',
                    borderRadius: 8, border: '1px solid var(--border-default)', display: 'block',
                  }}
                />
                <p style={{ margin: '8px 0 0', fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.4 }}>
                  Screenshot grup Telegram berisi chat garansi + foto produk/pesanan. Klik untuk melihat lebih besar.
                </p>
              </button>
            </div>

            <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
              <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/jpg"
                name="bukti" aria-label="Unggah bukti proses garansi"
                onChange={handleFilePick} style={{ display: 'none' }} />
              <button type="button" onClick={() => fileRef.current?.click()}
                style={btnGhost()}>
                Pilih file
              </button>
              {(imageFile || existingImage) && (
                <button type="button" onClick={() => {
                  setImageFile(null)
                  setExistingImage(false)
                  setImagePreview((prev) => {
                    if (prev && prev.startsWith('blob:')) URL.revokeObjectURL(prev)
                    return ''
                  })
                  if (fileRef.current) fileRef.current.value = ''
                }}
                  style={{
                    ...btnGhost(),
                    border: '1px solid var(--status-negative)',
                    background: 'var(--status-negative-bg)',
                    color: 'var(--status-negative)',
                  }}>
                  Hapus gambar
                </button>
              )}
            </div>

            <div style={{ marginTop: 14 }}>
              <Field
                label="Notes"
                hint="sudah konfirmasi ke Grup tinggal menunggu resi dikirim oleh tim packing"
              >
                <textarea
                  name="catatan"
                  value={form.catatan}
                  onChange={handleChange}
                  rows={3}
                  maxLength={GARANSI_NOTES_MAX}
                  placeholder="sudah konfirmasi ke Grup tinggal menunggu resi dikirim oleh tim packing"
                  style={{ ...inputStyle, resize: 'vertical', minHeight: 78, lineHeight: 1.45 }}
                />
              </Field>
              <p style={{ margin: '6px 0 0', fontSize: 11, color: 'var(--text-muted)', textAlign: 'right' }}>
                {String(form.catatan || '').length}/{GARANSI_NOTES_MAX}
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
            <button type="button" onClick={resetForm} disabled={saving} style={btnGhost()}>
              {editId ? 'Batal edit' : 'Reset form'}
            </button>
            <button type="submit" disabled={saving} style={btnPrimary(saving)}>
              {saving ? 'Menyimpan...' : editId ? 'Simpan perubahan' : 'Simpan garansi'}
            </button>
          </div>
        </form>
      </div>

      <div className="glass-box" style={{ padding: 20 }}>
        <div style={{
          display: 'flex', justifyContent: 'space-between', gap: 10,
          alignItems: 'baseline', flexWrap: 'wrap', marginBottom: 14,
        }}>
          <div>
            <p style={{ margin: 0, fontWeight: 600, fontSize: 16, color: 'var(--text-primary)' }}>
              Daftar garansi
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)' }}>{total} catatan</p>
            <button type="button" disabled={exporting || total === 0}
              onClick={() => exportGaransi('xlsx')}
              style={{
                ...btnPrimary(exporting || total === 0),
                padding: '8px 12px',
                fontSize: 12,
              }}>
              {exporting ? 'Mengekspor...' : 'Export Excel'}
            </button>
            <button type="button" disabled={exporting || total === 0}
              onClick={() => exportGaransi('csv')}
              style={{
                ...btnGhost(),
                padding: '8px 12px',
                fontSize: 12,
                opacity: exporting || total === 0 ? 0.5 : 1,
                cursor: exporting || total === 0 ? 'default' : 'pointer',
              }}>
              Export CSV
            </button>
            <button type="button" disabled={exporting || total === 0}
              onClick={() => exportGaransi('md')}
              style={{
                ...btnGhost(),
                padding: '8px 12px',
                fontSize: 12,
                opacity: exporting || total === 0 ? 0.5 : 1,
                cursor: exporting || total === 0 ? 'default' : 'pointer',
              }}>
              Export Markdown
            </button>
          </div>
        </div>

        <div style={{
          display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 150px), 1fr))',
          gap: 8, marginBottom: 12,
        }}>
          <input value={q} onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { setPage(1); fetchRows() } }}
            name="cari_garansi"
            aria-label="Cari username, penerima, resi, atau notes"
            placeholder="Cari username, penerima, resi, atau notes"
            style={inputStyle} />
          <select value={filterAdmin} onChange={(e) => { setFilterAdmin(e.target.value); setPage(1) }}
            name="filter_admin" aria-label="Filter admin" style={selectStyle}>
            <option value="">Semua admin</option>
            {garansiAdminFilterOptions().map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
          <select value={filterPlatform} onChange={(e) => { setFilterPlatform(e.target.value); setPage(1) }}
            name="filter_platform" aria-label="Filter platform" style={selectStyle}>
            <option value="">Semua platform</option>
            {GARANSI_PLATFORMS.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
          <select value={filterKategori} onChange={(e) => { setFilterKategori(e.target.value); setPage(1) }}
            name="filter_kategori" aria-label="Filter kategori" style={selectStyle}>
            <option value="">Semua kategori</option>
            {GARANSI_KATEGORI.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
          <select value={filterResi} onChange={(e) => { setFilterResi(e.target.value); setPage(1) }}
            name="filter_resi" aria-label="Filter status resi" style={selectStyle}>
            <option value="">Semua status resi</option>
            <option value="belum">Belum ada resi</option>
            <option value="sudah">Sudah ada resi</option>
          </select>
          <input type="date" value={filterStart}
            name="filter_tanggal_mulai" aria-label="Tanggal mulai"
            onChange={(e) => { setFilterStart(e.target.value); setPage(1) }}
            style={inputStyle} />
          <input type="date" value={filterEnd}
            name="filter_tanggal_akhir" aria-label="Tanggal akhir"
            onChange={(e) => { setFilterEnd(e.target.value); setPage(1) }}
            style={inputStyle} />
          <button type="button" onClick={() => { setPage(1); fetchRows() }}
            style={btnPrimary(false)}>
            Cari
          </button>
        </div>

        {ratioTotal > 0 || loading ? (
          <section className="garansi-ratio" aria-label="Rasio kategori garansi">
            <div className="garansi-ratio-head">
              <p className="garansi-ratio-title">Rasio kategori</p>
              <p className="garansi-ratio-hint">Klik kategori untuk memfilter daftar</p>
            </div>
            <KategoriDonut
              counts={kategoriCounts}
              selected={filterKategori}
              onSelect={(name) => { setFilterKategori(name); setPage(1) }}
            />
          </section>
        ) : null}

        {error ? (
          <p style={{ color: 'var(--status-negative)', fontSize: 14, textAlign: 'center', padding: '40px 0' }}>
            {error}
          </p>
        ) : (
        <DataReveal loading={loading} skeleton={<LoadingState label="Memuat data..." />}>
        {rows.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '44px 12px', color: 'var(--text-muted)' }}>
            <p style={{ fontSize: 15, margin: '0 0 6px', color: 'var(--text-primary)', fontWeight: 600 }}>
              Belum ada catatan
            </p>
            <p style={{ fontSize: 13, margin: 0 }}>
              Isi form di atas untuk menambahkan proses garansi pertama.
            </p>
          </div>
        ) : (
          <>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr style={{ background: 'var(--bg-elevated)' }}>
                    {['Tanggal', 'Admin', 'Platform', 'Kategori', 'Pembeli', 'Resi Garansi', 'Status', 'Bukti', 'Notes', 'Waktu input', 'Aksi'].map((h) => (
                      <th key={h} style={{
                        textAlign: 'left', padding: '10px 12px', color: 'var(--text-secondary)',
                        fontWeight: 600, fontSize: 11, borderBottom: '1px solid var(--border-default)',
                        whiteSpace: 'nowrap',
                      }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => {
                    const waiting = !hasResi(row.resi_garansi)
                    return (
                      <tr key={row.id} style={{
                        borderBottom: '0.5px solid var(--border-subtle)',
                        background: waiting ? 'var(--status-warning-bg)' : 'transparent',
                      }}>
                        <td style={{ padding: '10px 12px', color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>
                          {formatTanggal(row.tanggal_proses)}
                        </td>
                        <td style={{ padding: '10px 12px', color: 'var(--text-primary)' }}>{row.admin_proses}</td>
                        <td style={{ padding: '10px 12px' }}>
                          <Chip tone={platformTone(row.platform)}>{row.platform}</Chip>
                        </td>
                        <td style={{ padding: '10px 12px' }}>
                          <span style={{ color: 'var(--text-secondary)' }}>{row.kategori_garansi || '-'}</span>
                        </td>
                        <td style={{ padding: '10px 12px' }}>
                          <div style={{ fontWeight: 500, color: 'var(--text-primary)' }}>{row.nama_penerima}</div>
                          <div style={{ color: 'var(--text-muted)', marginTop: 2 }}>{row.username}</div>
                        </td>
                        <td style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}>
                          {waiting ? (
                            <span style={{ color: 'var(--text-muted)' }}>—</span>
                          ) : (
                            <span style={{ fontFamily: 'ui-monospace, monospace', color: 'var(--text-primary)' }}>
                              {row.resi_garansi}
                            </span>
                          )}
                        </td>
                        <td style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}>
                          <Chip tone={statusTone(waiting, row.resi_h_plus)}>
                            {row.resi_status || (waiting ? 'Menunggu resi' : resiStatusLabel(row.resi_h_plus || 0))}
                          </Chip>
                        </td>
                        <td style={{ padding: '10px 12px' }}>
                          {row.has_bukti ? (
                            <button type="button" onClick={() => setPreviewRow(row)}
                              style={{
                                ...rowAction,
                                color: 'var(--accent-primary)', background: 'var(--bg-elevated)',
                                border: 'none', cursor: 'pointer',
                              }}>
                              Lihat
                            </button>
                          ) : (
                            <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>-</span>
                          )}
                        </td>
                        <td style={{ padding: '10px 12px', color: 'var(--text-secondary)', maxWidth: 220 }}>
                          {row.catatan ? (
                            <span title={row.catatan} style={{
                              display: 'block',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}>
                              {row.catatan}
                            </span>
                          ) : (
                            <span style={{ color: 'var(--text-muted)' }}>—</span>
                          )}
                        </td>
                        <td style={{ padding: '10px 12px', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                          {formatWaktu(row.created_at)}
                        </td>
                        <td style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}>
                          <button type="button" onClick={() => openResiModal(row)}
                            style={{
                              ...rowAction,
                              border: 'none',
                              background: waiting ? 'var(--accent-primary)' : 'var(--bg-elevated)',
                              color: waiting ? 'var(--primary-foreground)' : 'var(--text-secondary)',
                              cursor: 'pointer', marginRight: 8,
                            }}>
                            {waiting ? 'Tambah resi' : 'Ubah resi'}
                          </button>
                          <button type="button" onClick={() => openHistory(row)}
                            style={{
                              ...rowAction,
                              border: '1px solid var(--border-default)', background: 'var(--bg-surface)',
                              cursor: 'pointer', marginRight: 8, color: 'var(--text-secondary)',
                            }}>
                            History
                          </button>
                          <button type="button" onClick={() => startEdit(row)}
                            style={{
                              ...rowAction,
                              border: '1px solid var(--border-default)', background: 'var(--bg-surface)',
                              cursor: 'pointer', marginRight: 8, color: 'var(--text-primary)',
                            }}>
                            Edit
                          </button>
                          {canManage ? (
                            <button type="button" onClick={() => handleDelete(row)}
                              disabled={deletingId === row.id}
                              style={{
                                ...rowAction,
                                border: '1px solid var(--status-negative)', background: 'var(--status-negative-bg)',
                                color: 'var(--status-negative)',
                                cursor: deletingId === row.id ? 'default' : 'pointer',
                              }}>
                              {deletingId === row.id ? 'Menghapus...' : 'Hapus'}
                            </button>
                          ) : null}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            <div style={{
              display: 'flex', justifyContent: 'space-between', alignItems: 'center',
              marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--border-subtle)', flexWrap: 'wrap', gap: 8,
            }}>
              <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)' }}>
                {((page - 1) * GARANSI_PAGE_SIZE) + 1}–{Math.min(page * GARANSI_PAGE_SIZE, total)} dari {total}
              </p>
              <div style={{ display: 'flex', gap: 6 }}>
                <button type="button" onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page === 1}
                  style={{
                    padding: '6px 12px', borderRadius: 8, fontSize: 12,
                    border: '1px solid var(--border-default)',
                    background: page === 1 ? 'var(--bg-elevated)' : 'var(--bg-surface)',
                    color: 'var(--text-secondary)',
                    cursor: page === 1 ? 'default' : 'pointer',
                  }}>
                  ← Prev
                </button>
                <button type="button" onClick={() => setPage((p) => Math.min(totalPage, p + 1))}
                  disabled={page === totalPage}
                  style={{
                    padding: '6px 12px', borderRadius: 8, fontSize: 12,
                    border: '1px solid var(--border-default)',
                    background: page === totalPage ? 'var(--bg-elevated)' : 'var(--bg-surface)',
                    color: 'var(--text-secondary)',
                    cursor: page === totalPage ? 'default' : 'pointer',
                  }}>
                  Next →
                </button>
              </div>
            </div>
          </>
        )}
        </DataReveal>
        )}
      </div>
      </>) : (
      <div className="glass-box" style={{ padding: 20 }}>
        <div style={{ marginBottom: 14 }}>
          <p style={{ margin: 0, fontWeight: 600, fontSize: 16, color: 'var(--text-primary)' }}>
            History perubahan
          </p>
        </div>
        <div style={{
          display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 160px), 1fr))',
          gap: 8, marginBottom: 16,
        }}>
          <input
            value={historyQ}
            onChange={(e) => setHistoryQ(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { setHistoryPage(1); fetchHistory() } }}
            name="cari_history"
            aria-label="Cari penerima, username, resi, atau admin"
            placeholder="Cari penerima, username, resi, atau admin"
            style={inputStyle}
          />
          <select value={historyAdmin} onChange={(e) => { setHistoryAdmin(e.target.value); setHistoryPage(1) }}
            name="history_admin" aria-label="Filter admin history" style={selectStyle}>
            <option value="">Semua admin</option>
            {garansiAdminFilterOptions().map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
          <select value={historyAction} onChange={(e) => { setHistoryAction(e.target.value); setHistoryPage(1) }}
            name="history_aktivitas" aria-label="Filter aktivitas history" style={selectStyle}>
            <option value="">Semua aktivitas</option>
            <option value="created">Input garansi</option>
            <option value="resi_added">Tambah resi</option>
            <option value="resi_changed">Ubah resi</option>
            <option value="updated">Ubah data</option>
            <option value="bukti_replaced">Ganti bukti</option>
            <option value="deleted">Hapus data</option>
          </select>
          <button type="button" onClick={() => { setHistoryPage(1); fetchHistory() }}
            style={btnPrimary(false)}>
            Cari
          </button>
        </div>
        {historyLoading ? (
          <p style={{ color: 'var(--text-muted)', fontSize: 14, textAlign: 'center', padding: '40px 0' }}>
            Memuat history...
          </p>
        ) : historyError ? (
          <p style={{ color: 'var(--status-negative)', fontSize: 14, textAlign: 'center', padding: '40px 0' }}>
            {historyError}
          </p>
        ) : (
          <>
            <HistoryTimeline
              events={historyRows}
              emptyText="Belum ada history. Input atau ubah data garansi akan muncul di sini."
            />
            {historyTotal > 0 ? (
              <div style={{
                display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                marginTop: 8, paddingTop: 12, borderTop: '1px solid var(--border-subtle)', flexWrap: 'wrap', gap: 8,
              }}>
                <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)' }}>
                  {((historyPage - 1) * GARANSI_HISTORY_PAGE_SIZE) + 1}–{Math.min(historyPage * GARANSI_HISTORY_PAGE_SIZE, historyTotal)} dari {historyTotal}
                </p>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button type="button" onClick={() => setHistoryPage((p) => Math.max(1, p - 1))}
                    disabled={historyPage === 1}
                    style={{
                      padding: '6px 12px', borderRadius: 8, fontSize: 12,
                      border: '1px solid var(--border-default)',
                      background: historyPage === 1 ? 'var(--bg-elevated)' : 'var(--bg-surface)',
                      color: 'var(--text-secondary)',
                      cursor: historyPage === 1 ? 'default' : 'pointer',
                    }}>
                    ← Prev
                  </button>
                  <button type="button" onClick={() => setHistoryPage((p) => Math.min(historyTotalPage, p + 1))}
                    disabled={historyPage === historyTotalPage}
                    style={{
                      padding: '6px 12px', borderRadius: 8, fontSize: 12,
                      border: '1px solid var(--border-default)',
                      background: historyPage === historyTotalPage ? 'var(--bg-elevated)' : 'var(--bg-surface)',
                      color: 'var(--text-secondary)',
                      cursor: historyPage === historyTotalPage ? 'default' : 'pointer',
                    }}>
                    Next →
                  </button>
                </div>
              </div>
            ) : null}
          </>
        )}
      </div>
      )}

      {historyRow && (
        <div className="overlay-enter" onClick={() => !historyDetailLoading && setHistoryRow(null)}
          style={{
            position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            zIndex: 220, padding: 16,
          }}>
          <div className="modal-enter" onClick={(e) => e.stopPropagation()}
            style={{
              background: 'var(--bg-surface)', borderRadius: 14, padding: 20, maxWidth: 560,
              width: '100%', border: '1px solid var(--border-default)',
              boxShadow: '0 12px 40px rgba(0,0,0,0.18)',
              maxHeight: '82vh', overflowY: 'auto',
            }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, marginBottom: 12 }}>
              <div>
                <p style={{ margin: '0 0 4px', fontWeight: 600, fontSize: 16, color: 'var(--text-primary)' }}>
                  History {historyRow.nama_penerima}
                </p>
                <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)' }}>
                  {historyRow.username} · {historyRow.platform} · admin {historyRow.admin_proses}
                </p>
              </div>
              <button type="button" onClick={() => setHistoryRow(null)}
                style={{ background: 'none', border: 'none', fontSize: 22, cursor: 'pointer', color: 'var(--text-muted)' }}>
                ×
              </button>
            </div>
            {historyDetailLoading ? (
              <p style={{ color: 'var(--text-muted)', fontSize: 14, textAlign: 'center', padding: '24px 0' }}>
                Memuat history...
              </p>
            ) : (
              <HistoryTimeline
                events={historyDetail}
                emptyText="Belum ada jejak perubahan untuk catatan ini."
              />
            )}
          </div>
        </div>
      )}

      {resiRow && (
        <div className="overlay-enter" onClick={() => !resiSaving && setResiRow(null)}
          style={{
            position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            zIndex: 210, padding: 16,
          }}>
          <div className="modal-enter" onClick={(e) => e.stopPropagation()}
            style={{
              background: 'var(--bg-surface)', borderRadius: 14, padding: 20, maxWidth: 420,
              width: '100%', border: '1px solid var(--border-default)',
              boxShadow: '0 12px 40px rgba(0,0,0,0.18)',
            }}>
            <p style={{ margin: '0 0 4px', fontWeight: 600, fontSize: 16, color: 'var(--text-primary)' }}>
              {hasResi(resiRow.resi_garansi) ? 'Ubah nomor resi' : 'Tambah nomor resi'}
            </p>
            <p style={{ margin: '0 0 14px', fontSize: 12, color: 'var(--text-muted)' }}>
              {resiRow.nama_penerima} · {resiRow.username} · {resiRow.platform}
            </p>
            <Field
              label="Nomor Resi Garansi"
              required
              hint="Bukan resi pesanan customer."
            >
              <input
                autoFocus
                name="resi_garansi_modal"
                value={resiDraft}
                onChange={(e) => setResiDraft(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') saveResi() }}
                placeholder="Masukkan nomor resi"
                style={inputStyle}
              />
            </Field>
            <p style={{ margin: '10px 0 0', fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.45 }}>
              {hasResi(resiRow.resi_garansi)
                ? `Status tetap ${resiRow.resi_status || resiStatusLabel(resiRow.resi_h_plus || 0)} karena H+ dihitung dari waktu input pertama, bukan saat resi diubah.`
                : `Setelah disimpan, status menjadi ${resiStatusLabel(daysBetweenJakarta(resiRow.created_at, Date.now()))} (dihitung dari waktu admin input garansi).`}
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
              <button type="button" onClick={() => setResiRow(null)} disabled={resiSaving}
                style={btnGhost()}>
                Batal
              </button>
              <button type="button" onClick={saveResi} disabled={resiSaving}
                style={btnPrimary(resiSaving)}>
                {resiSaving ? 'Menyimpan...' : 'Simpan resi'}
              </button>
            </div>
          </div>
        </div>
      )}

      {contohOpen && (
        <div className="overlay-enter" onClick={() => setContohOpen(false)}
          style={{
            position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            zIndex: 200, padding: 16,
          }}>
          <div className="modal-enter" onClick={(e) => e.stopPropagation()}
            style={{
              background: 'var(--bg-surface)', borderRadius: 16, padding: 16, maxWidth: 760,
              width: '100%', border: '1px solid var(--border-default)',
            }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12, gap: 12 }}>
              <div>
                <p style={{ margin: '0 0 4px', fontWeight: 600, color: 'var(--text-primary)' }}>
                  Contoh bukti proses Telegram
                </p>
                <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)' }}>
                  Screenshot chat garansi di grup, lengkap dengan foto produk atau pesanan.
                </p>
              </div>
              <button type="button" onClick={() => setContohOpen(false)}
                style={{ background: 'none', border: 'none', fontSize: 22, cursor: 'pointer', color: 'var(--text-muted)' }}>
                ×
              </button>
            </div>
            <img src={CONTOH_BUKTI} alt="Contoh screenshot proses garansi di Telegram"
              style={{ width: '100%', maxHeight: '72vh', objectFit: 'contain', borderRadius: 8 }} />
          </div>
        </div>
      )}

      {previewRow && (
        <div className="overlay-enter" onClick={() => setPreviewRow(null)}
          style={{
            position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            zIndex: 200, padding: 16,
          }}>
          <div className="modal-enter" onClick={(e) => e.stopPropagation()}
            style={{
              background: 'var(--bg-surface)', borderRadius: 16, padding: 16, maxWidth: 720,
              width: '100%', border: '1px solid var(--border-default)',
            }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
              <p style={{ margin: 0, fontWeight: 600, color: 'var(--text-primary)' }}>
                Bukti {hasResi(previewRow.resi_garansi) ? previewRow.resi_garansi : previewRow.nama_penerima}
              </p>
              <button type="button" onClick={() => setPreviewRow(null)}
                style={{ background: 'none', border: 'none', fontSize: 22, cursor: 'pointer', color: 'var(--text-muted)' }}>
                ×
              </button>
            </div>
            <img src={`/api/garansi/${previewRow.id}/bukti`} alt="Bukti proses garansi Telegram"
              style={{ width: '100%', maxHeight: '70vh', objectFit: 'contain', borderRadius: 8 }} />
            {previewRow.catatan ? (
              <div style={{
                marginTop: 12, padding: 12, borderRadius: 8,
                background: 'var(--bg-elevated)', border: '1px solid var(--border-default)',
              }}>
                <p style={{ margin: '0 0 4px', fontSize: 11, fontWeight: 600, color: 'var(--text-secondary)' }}>
                  Notes
                </p>
                <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)', whiteSpace: 'pre-wrap' }}>
                  {previewRow.catatan}
                </p>
              </div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  )
}
