import { randomUUID } from 'crypto'
import { GARANSI_ADMINS } from './constants'

export const GARANSI_HISTORY_ACTIONS = {
  created: 'Input garansi',
  resi_added: 'Tambah resi',
  resi_changed: 'Ubah resi',
  updated: 'Ubah data',
  bukti_replaced: 'Ganti bukti',
  deleted: 'Hapus data',
}

const FIELD_LABELS = {
  tanggal_proses: 'Tanggal proses',
  admin_proses: 'Admin proses',
  platform: 'Platform',
  kategori_garansi: 'Kategori',
  username: 'Username',
  nama_penerima: 'Nama penerima',
  resi_garansi: 'Nomor Resi Garansi',
  catatan: 'Notes',
}

function trimText(value) {
  return String(value || '').trim()
}

function normalizeResi(value) {
  const v = trimText(value)
  if (!v || v === '-') return ''
  return v
}

export function actorLabel(user, fallbackAdmin) {
  const fromUser = trimText(user?.actor_admin)
  if (GARANSI_ADMINS.includes(fromUser)) return fromUser
  const fallback = trimText(fallbackAdmin)
  if (GARANSI_ADMINS.includes(fallback)) return fallback
  return fallback || 'Admin'
}

export function displayActorName(event = {}) {
  const actor = trimText(event.actor_label)
  if (GARANSI_ADMINS.includes(actor)) return actor
  const admin = trimText(event.admin_proses)
  if (GARANSI_ADMINS.includes(admin)) return admin
  return admin || 'Admin'
}

export function publicHistoryEvent(event) {
  if (!event) return event
  const actor = displayActorName(event)
  return {
    ...event,
    actor_label: actor,
    actor_email: null,
  }
}

export function snapshotFromRow(row = {}) {
  return {
    tanggal_proses: trimText(row.tanggal_proses),
    admin_proses: trimText(row.admin_proses),
    platform: trimText(row.platform),
    kategori_garansi: trimText(row.kategori_garansi),
    username: trimText(row.username),
    nama_penerima: trimText(row.nama_penerima),
    resi_garansi: normalizeResi(row.resi_garansi),
    catatan: trimText(row.catatan),
  }
}

export function diffFields(before, after) {
  const prev = snapshotFromRow(before)
  const next = snapshotFromRow(after)
  const changes = []
  for (const key of Object.keys(FIELD_LABELS)) {
    if (prev[key] === next[key]) continue
    changes.push({
      field: key,
      label: FIELD_LABELS[key],
      from: prev[key] || '—',
      to: next[key] || '—',
    })
  }
  return changes
}

function ticketLabel(row = {}) {
  const name = trimText(row.nama_penerima) || 'tanpa nama'
  const user = trimText(row.username)
  return user ? `${name} (${user})` : name
}

export function buildHistoryEvent({ action, row, user, at, changes = [], buktiChanged = false }) {
  const admin = trimText(row?.admin_proses)
  const actor = actorLabel(user, admin)
  const ticket = ticketLabel(row)
  const resi = normalizeResi(row?.resi_garansi)
  const resiChange = changes.find((item) => item.field === 'resi_garansi')
  let summary = ''

  if (action === 'created') {
    summary = `Input garansi ${ticket} oleh ${actor}`
    if (resi) summary += `, resi ${resi}`
  } else if (action === 'resi_added') {
    summary = `Nomor resi ${resiChange?.to || resi || '—'} ditambahkan untuk ${ticket} oleh ${actor}`
  } else if (action === 'resi_changed') {
    summary = `Nomor resi ${ticket} diubah dari ${resiChange?.from || '—'} menjadi ${resiChange?.to || resi || '—'} oleh ${actor}`
  } else if (action === 'bukti_replaced') {
    summary = `Bukti proses ${ticket} diganti oleh ${actor}`
  } else if (action === 'deleted') {
    summary = `Data garansi ${ticket} dihapus oleh ${actor}`
  } else {
    summary = `Data garansi ${ticket} diubah oleh ${actor}`
  }

  return {
    id: randomUUID(),
    record_id: row?.id || null,
    at: at || new Date().toISOString(),
    action,
    action_label: GARANSI_HISTORY_ACTIONS[action] || action,
    summary,
    admin_proses: admin || null,
    actor_email: null,
    actor_label: actor,
    nama_penerima: trimText(row?.nama_penerima) || null,
    username: trimText(row?.username) || null,
    platform: trimText(row?.platform) || null,
    resi_garansi: resi || null,
    bukti_changed: Boolean(buktiChanged),
    changes,
  }
}

export function eventsFromMutation({ existing, nextRow, user, at, buktiChanged }) {
  if (!existing) {
    return [buildHistoryEvent({
      action: 'created',
      row: nextRow,
      user,
      at,
      buktiChanged: true,
    })]
  }

  const changes = diffFields(existing, nextRow)
  const resiChange = changes.find((item) => item.field === 'resi_garansi')
  const otherChanges = changes.filter((item) => item.field !== 'resi_garansi')
  const events = []

  if (resiChange && resiChange.from === '—' && resiChange.to !== '—') {
    events.push(buildHistoryEvent({
      action: 'resi_added',
      row: nextRow,
      user,
      at,
      changes: [resiChange],
    }))
  } else if (resiChange) {
    events.push(buildHistoryEvent({
      action: 'resi_changed',
      row: nextRow,
      user,
      at,
      changes: [resiChange],
    }))
  }

  if (otherChanges.length) {
    events.push(buildHistoryEvent({
      action: 'updated',
      row: nextRow,
      user,
      at,
      changes: otherChanges,
      buktiChanged,
    }))
  } else if (buktiChanged) {
    events.push(buildHistoryEvent({
      action: 'bukti_replaced',
      row: nextRow,
      user,
      at,
      buktiChanged: true,
    }))
  }

  return events
}

function syntheticEvent(id, action, row, at, extra = {}) {
  return {
    ...buildHistoryEvent({
      action,
      row,
      user: { actor_admin: row.admin_proses },
      at,
      ...extra,
    }),
    id,
    source: 'synthetic',
  }
}

export function synthesizeRowHistory(row, storedEvents = []) {
  if (!row?.id) return []
  const actions = new Set(storedEvents.map((item) => item.action))
  const events = []
  const hasResiEvent = actions.has('resi_added') || actions.has('resi_changed')
  const resiAt = row.resi_updated_at || row.updated_at
  const createdAtMs = Date.parse(row.created_at || '')
  const resiAtMs = Date.parse(resiAt || '')
  const resiAddedLater = Number.isFinite(createdAtMs)
    && Number.isFinite(resiAtMs)
    && resiAtMs - createdAtMs > 60 * 1000
  if (!actions.has('created') && row.created_at) {
    events.push(syntheticEvent(
      `synthetic-created-${row.id}`,
      'created',
      resiAddedLater ? { ...row, resi_garansi: '' } : row,
      row.created_at,
    ))
  }
  if (!hasResiEvent && normalizeResi(row.resi_garansi) && resiAddedLater) {
    events.push(syntheticEvent(
      `synthetic-resi-${row.id}`,
      'resi_added',
      row,
      row.resi_updated_at || row.updated_at || row.created_at,
      {
        changes: [{
          field: 'resi_garansi',
          label: FIELD_LABELS.resi_garansi,
          from: '—',
          to: normalizeResi(row.resi_garansi),
        }],
      }
    ))
  }
  return events
}

export function mergeHistory(storedEvents, rows) {
  const byRecord = new Map()
  for (const event of storedEvents || []) {
    const key = event.record_id || event.id
    if (!byRecord.has(key)) byRecord.set(key, [])
    byRecord.get(key).push(event)
  }
  const merged = [...(storedEvents || [])]
  for (const row of rows || []) {
    const extra = synthesizeRowHistory(row, byRecord.get(row.id) || [])
    merged.push(...extra)
  }
  merged.sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')))
  return merged
}

export function filterHistory(events, { q, admin, action, recordId } = {}) {
  const search = trimText(q).toLowerCase()
  return (events || []).filter((event) => {
    if (recordId && event.record_id !== recordId) return false
    if (admin && event.admin_proses !== admin && displayActorName(event) !== admin) return false
    if (action && event.action !== action) return false
    if (!search) return true
    const hay = [
      event.summary,
      event.actor_label,
      event.admin_proses,
      event.nama_penerima,
      event.username,
      event.resi_garansi,
      event.platform,
    ].join(' ').toLowerCase()
    return hay.includes(search)
  })
}
