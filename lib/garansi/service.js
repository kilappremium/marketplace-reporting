import { randomUUID } from 'crypto'
import { createSupabaseAdmin } from '../supabaseServer'
import {
  isCurrentGaransiAdmin,
  isKnownGaransiAdmin,
  GARANSI_BUCKET,
  GARANSI_HISTORY_PAGE_SIZE,
  GARANSI_KATEGORI,
  GARANSI_MAX_BYTES,
  GARANSI_MIME,
  GARANSI_NOTES_MAX,
  GARANSI_PAGE_SIZE,
  GARANSI_PLATFORMS,
} from './constants'
import {
  buildHistoryEvent,
  eventsFromMutation,
  filterHistory,
  mergeHistory,
  publicHistoryEvent,
} from './history'
import { buildResiStatus } from './status'
import {
  deleteMeta,
  isMissingTableError,
  listHistoryEvents,
  listMeta,
  markPostgresUnavailable,
  postgresReady,
  readMeta,
  writeHistoryEvent,
  writeMeta,
} from './store'

const TEXT_FIELDS = ['username', 'nama_penerima']

function normalizeResi(value) {
  const v = trimText(value)
  if (!v || v === '-') return ''
  return v
}

function badRequest(message) {
  const err = new Error(message)
  err.status = 400
  return err
}

export function todayJakarta() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' })
}

function trimText(value) {
  return String(value || '').trim()
}

export function validateGaransiFields(input, { requireImage, allowFormerAdmins = false }) {
  const tanggal_proses = trimText(input.tanggal_proses)
  const admin_proses = trimText(input.admin_proses)
  const platform = trimText(input.platform)
  const kategori_garansi = trimText(input.kategori_garansi)
  const username = trimText(input.username)
  const nama_penerima = trimText(input.nama_penerima)
  const resi_garansi = normalizeResi(input.resi_garansi)
  const catatan = trimText(input.catatan)

  if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal_proses)) {
    throw badRequest('Tanggal proses tidak valid.')
  }
  if (allowFormerAdmins ? !isKnownGaransiAdmin(admin_proses) : !isCurrentGaransiAdmin(admin_proses)) {
    throw badRequest('Admin proses tidak valid.')
  }
  if (!GARANSI_PLATFORMS.includes(platform)) {
    throw badRequest('Platform tidak valid.')
  }
  if (!GARANSI_KATEGORI.includes(kategori_garansi)) {
    throw badRequest('Kategori garansi tidak valid.')
  }
  for (const field of TEXT_FIELDS) {
    const value = trimText(input[field])
    if (!value) throw badRequest(`Field ${field.replace(/_/g, ' ')} wajib diisi.`)
    if (value.length > 200) throw badRequest(`Field ${field.replace(/_/g, ' ')} terlalu panjang.`)
  }
  if (resi_garansi.length > 200) {
    throw badRequest('Field resi garansi terlalu panjang.')
  }
  if (catatan.length > GARANSI_NOTES_MAX) {
    throw badRequest(`Catatan maksimal ${GARANSI_NOTES_MAX} karakter.`)
  }
  if (requireImage && !input.file) {
    throw badRequest('Bukti proses garansi wajib diunggah.')
  }

  return {
    tanggal_proses,
    admin_proses,
    platform,
    kategori_garansi,
    username,
    nama_penerima,
    resi_garansi,
    catatan,
  }
}

export function resolveActorAdmin(value, fallback) {
  const name = trimText(value)
  if (isKnownGaransiAdmin(name)) return name
  const fromFallback = trimText(fallback)
  if (isKnownGaransiAdmin(fromFallback)) return fromFallback
  throw badRequest('Nama admin yang mengubah wajib dipilih.')
}

export function withActorAdmin(user, actorAdmin) {
  return { ...user, actor_admin: actorAdmin }
}

function sniffImageType(buffer) {
  if (buffer.length >= 8 &&
    buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
    return 'image/png'
  }
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg'
  }
  return null
}

export async function fileFromFormData(formData) {
  const file = formData.get('bukti')
  if (!file || typeof file === 'string' || !file.size) return null
  if (file.size > GARANSI_MAX_BYTES) {
    throw badRequest('Ukuran gambar maksimal 10MB.')
  }
  const buffer = Buffer.from(await file.arrayBuffer())
  const sniffed = sniffImageType(buffer)
  if (!sniffed || !GARANSI_MIME[sniffed]) {
    throw badRequest('Format gambar harus PNG, JPG, atau JPEG.')
  }
  if (file.type && file.type !== sniffed && !(file.type === 'image/jpg' && sniffed === 'image/jpeg')) {
    throw badRequest('Tipe file tidak sesuai dengan isi gambar.')
  }
  return {
    buffer,
    mime: sniffed,
    ext: GARANSI_MIME[sniffed],
  }
}

export async function uploadGaransiImage(userId, file) {
  const admin = createSupabaseAdmin()
  const path = `${userId}/${randomUUID()}.${file.ext}`
  const { error } = await admin.storage.from(GARANSI_BUCKET).upload(path, file.buffer, {
    contentType: file.mime,
    upsert: false,
  })
  if (error) {
    const err = new Error(error.message || 'Gagal mengunggah bukti gambar.')
    err.status = 500
    throw err
  }
  return path
}

export async function deleteGaransiImageIfOrphan(path, exceptId) {
  if (!path) return
  if (await postgresReady()) {
    const admin = createSupabaseAdmin()
    let query = admin
      .from('garansi_tracker')
      .select('id', { count: 'exact', head: true })
      .eq('bukti_gambar_path', path)
    if (exceptId) query = query.neq('id', exceptId)
    const { count, error } = await query
    if (!error && (count || 0) > 0) return
  } else {
    const rows = await listMeta()
    const stillUsed = rows.some((row) =>
      row.bukti_gambar_path === path && row.id !== exceptId
    )
    if (stillUsed) return
  }
  const admin = createSupabaseAdmin()
  await admin.storage.from(GARANSI_BUCKET).remove([path])
}

async function persistHistoryEvents(events) {
  for (const event of events || []) {
    try {
      await writeHistoryEvent(event)
    } catch (err) {
      console.error('Gagal menyimpan history garansi:', err)
    }
  }
}

async function listAllGaransiRows() {
  const jsonRows = await listMeta()
  const map = new Map()
  for (const row of jsonRows) {
    if (row?.id) map.set(row.id, row)
  }

  if (await postgresReady()) {
    const admin = createSupabaseAdmin()
    const { data, error } = await admin
      .from('garansi_tracker')
      .select('*')
      .order('created_at', { ascending: false })
    if (error && isMissingTableError(error)) {
      markPostgresUnavailable()
    } else if (error) {
      const err = new Error(error.message || 'Gagal memuat data garansi.')
      err.status = 500
      throw err
    } else {
      for (const row of data || []) {
        if (!row?.id) continue
        map.set(row.id, newerRow(map.get(row.id), row))
      }
    }
  }

  return [...map.values()].sort((a, b) =>
    String(b.created_at || '').localeCompare(String(a.created_at || ''))
  )
}

function resolveResiUpdatedAt(existing, nextResi, now) {
  if (!nextResi) return null
  const prevResi = normalizeResi(existing?.resi_garansi)
  if (prevResi && prevResi === nextResi && existing?.resi_updated_at) {
    return existing.resi_updated_at
  }
  if (prevResi && existing?.resi_updated_at) return existing.resi_updated_at
  return now
}

function newerRow(left, right) {
  if (!left) return right || null
  if (!right) return left
  return String(right.updated_at || '') >= String(left.updated_at || '') ? right : left
}

async function persistMetaCopy(row) {
  if (!row?.id) return
  try {
    await writeMeta(row)
  } catch (err) {
    console.error('Gagal menyimpan salinan meta garansi:', err)
  }
}

function publicRow(row) {
  if (!row) return null
  const status = buildResiStatus({
    ...row,
    resi_garansi: normalizeResi(row.resi_garansi),
  })
  return {
    id: row.id,
    tanggal_proses: row.tanggal_proses,
    admin_proses: row.admin_proses,
    platform: row.platform,
    kategori_garansi: row.kategori_garansi || '',
    username: row.username,
    nama_penerima: row.nama_penerima,
    resi_garansi: normalizeResi(row.resi_garansi),
    catatan: trimText(row.catatan),
    has_bukti: Boolean(row.bukti_gambar_path),
    created_at: row.created_at,
    updated_at: row.updated_at,
    created_by_email: row.created_by_email || null,
    resi_updated_at: status.resi_updated_at,
    resi_h_plus: status.hPlus,
    resi_status: status.label,
  }
}

function filterRows(rows, { q, admin, platform, kategori, start, end, resi }) {
  const search = trimText(q).toLowerCase()
  return rows.filter((row) => {
    if (admin && row.admin_proses !== admin) return false
    if (platform && row.platform !== platform) return false
    if (kategori && row.kategori_garansi !== kategori) return false
    const hasResi = Boolean(normalizeResi(row.resi_garansi))
    if (resi === 'belum' && hasResi) return false
    if (resi === 'sudah' && !hasResi) return false
    if (start && row.tanggal_proses < start) return false
    if (end && row.tanggal_proses > end) return false
    if (search) {
      const hay = `${row.username || ''} ${row.nama_penerima || ''} ${row.resi_garansi || ''} ${row.catatan || ''}`.toLowerCase()
      if (!hay.includes(search)) return false
    }
    return true
  })
}

export async function listGaransi({ q, admin, platform, kategori, start, end, resi, page }) {
  const limit = GARANSI_PAGE_SIZE
  const current = Math.max(1, Number(page) || 1)
  const from = (current - 1) * limit
  const all = await listAllGaransiRows()
  const filtered = filterRows(all, {
    q, admin, platform, kategori, start, end, resi,
  })
  return {
    rows: filtered.slice(from, from + limit).map(publicRow),
    total: filtered.length,
    page: current,
    pageSize: limit,
    // Per-category totals for the ratio donut. Every filter applies except
    // `kategori` itself, so the ratio stays whole while one category is open.
    kategoriCounts: countKategori(filterRows(all, {
      q, admin, platform, kategori: '', start, end, resi,
    })),
  }
}

function countKategori(rows) {
  const counts = new Map(GARANSI_KATEGORI.map((name) => [name, 0]))
  for (const row of rows) {
    const key = row.kategori_garansi || ''
    counts.set(key, (counts.get(key) || 0) + 1)
  }
  return [...counts].map(([name, total]) => ({ kategori: name, total }))
}

export async function getGaransiById(id) {
  const jsonRow = await readMeta(id)
  if (await postgresReady()) {
    const admin = createSupabaseAdmin()
    const { data, error } = await admin
      .from('garansi_tracker')
      .select('*')
      .eq('id', id)
      .maybeSingle()
    if (error && isMissingTableError(error)) {
      markPostgresUnavailable()
    } else if (error) {
      const err = new Error(error.message || 'Gagal memuat data garansi.')
      err.status = 500
      throw err
    } else {
      return newerRow(jsonRow, data)
    }
  }
  return jsonRow
}

function buildRecord({ id, fields, path, user, existing }) {
  const now = new Date().toISOString()
  return {
    id,
    ...fields,
    bukti_gambar_path: path,
    resi_updated_at: resolveResiUpdatedAt(existing, fields.resi_garansi, now),
    created_by: existing?.created_by || user.id,
    created_by_email: existing?.created_by_email || user.email || null,
    updated_by: user.id,
    updated_by_email: user.email || null,
    created_at: existing?.created_at || now,
    updated_at: now,
  }
}

export async function createGaransi({ fields, file, user }) {
  const path = await uploadGaransiImage(user.id, file)
  const record = buildRecord({ id: randomUUID(), fields, path, user })

  if (await postgresReady()) {
    const admin = createSupabaseAdmin()
    const { data, error } = await admin
      .from('garansi_tracker')
      .insert({
        ...fields,
        bukti_gambar_path: path,
        resi_updated_at: record.resi_updated_at,
        created_by: user.id,
        created_by_email: user.email || null,
        updated_by: user.id,
        updated_by_email: user.email || null,
      })
      .select('*')
      .single()

    if (error && isMissingTableError(error)) {
      markPostgresUnavailable()
    } else if (error) {
      await deleteGaransiImageIfOrphan(path, null)
      const err = new Error(error.message || 'Gagal menyimpan data garansi.')
      err.status = 500
      throw err
    } else {
      await persistMetaCopy(data)
      await persistHistoryEvents(eventsFromMutation({
        nextRow: data,
        user,
        at: data.created_at,
        buktiChanged: true,
      }))
      return publicRow(data)
    }
  }

  try {
    await writeMeta(record)
    await persistHistoryEvents(eventsFromMutation({
      nextRow: record,
      user,
      at: record.created_at,
      buktiChanged: true,
    }))
  } catch (err) {
    await deleteGaransiImageIfOrphan(path, record.id)
    throw err
  }
  return publicRow(record)
}

export async function updateGaransi({ id, fields, file, user }) {
  const existing = await getGaransiById(id)
  if (!existing) {
    const err = new Error('Data garansi tidak ditemukan.')
    err.status = 404
    throw err
  }

  let nextPath = existing.bukti_gambar_path
  let uploadedPath = null
  if (file) {
    uploadedPath = await uploadGaransiImage(user.id, file)
    nextPath = uploadedPath
  }

  if (await postgresReady()) {
    const admin = createSupabaseAdmin()
    const { data, error } = await admin
      .from('garansi_tracker')
      .update({
        ...fields,
        bukti_gambar_path: nextPath,
        resi_updated_at: resolveResiUpdatedAt(
          existing,
          fields.resi_garansi,
          new Date().toISOString()
        ),
        updated_by: user.id,
        updated_by_email: user.email || null,
      })
      .eq('id', id)
      .select('*')
      .single()

    if (error && isMissingTableError(error)) {
      markPostgresUnavailable()
    } else if (error) {
      if (uploadedPath) await deleteGaransiImageIfOrphan(uploadedPath, id)
      const err = new Error(error.message || 'Gagal memperbarui data garansi.')
      err.status = 500
      throw err
    } else {
      if (uploadedPath && existing.bukti_gambar_path !== uploadedPath) {
        await deleteGaransiImageIfOrphan(existing.bukti_gambar_path, id)
      }
      await persistMetaCopy(data)
      await persistHistoryEvents(eventsFromMutation({
        existing,
        nextRow: data,
        user,
        at: data.updated_at,
        buktiChanged: Boolean(uploadedPath),
      }))
      return publicRow(data)
    }
  }

  const record = buildRecord({ id, fields, path: nextPath, user, existing })
  await writeMeta(record)
  await persistHistoryEvents(eventsFromMutation({
    existing,
    nextRow: record,
    user,
    at: record.updated_at,
    buktiChanged: Boolean(uploadedPath),
  }))
  if (uploadedPath && existing.bukti_gambar_path !== uploadedPath) {
    await deleteGaransiImageIfOrphan(existing.bukti_gambar_path, id)
  }
  return publicRow(record)
}

export async function deleteGaransi(id, user) {
  const existing = await getGaransiById(id)
  if (!existing) {
    const err = new Error('Data garansi tidak ditemukan.')
    err.status = 404
    throw err
  }
  const deletedEvent = buildHistoryEvent({
    action: 'deleted',
    row: existing,
    user: withActorAdmin(user, existing.admin_proses),
    at: new Date().toISOString(),
  })
  if (await postgresReady()) {
    const admin = createSupabaseAdmin()
    const { error } = await admin.from('garansi_tracker').delete().eq('id', id)
    if (error && isMissingTableError(error)) {
      markPostgresUnavailable()
    } else if (error) {
      const err = new Error(error.message || 'Gagal menghapus data garansi.')
      err.status = 500
      throw err
    } else {
      await persistHistoryEvents([deletedEvent])
      await deleteGaransiImageIfOrphan(existing.bukti_gambar_path, null)
      return { ok: true }
    }
  }
  await persistHistoryEvents([deletedEvent])
  await deleteMeta(id)
  await deleteGaransiImageIfOrphan(existing.bukti_gambar_path, null)
  return { ok: true }
}

export async function listGaransiHistory({ q, admin, action, recordId, page }) {
  const limit = GARANSI_HISTORY_PAGE_SIZE
  const current = Math.max(1, Number(page) || 1)
  const from = (current - 1) * limit
  const stored = await listHistoryEvents()
  const rows = recordId
    ? [await getGaransiById(recordId)].filter(Boolean)
    : await listAllGaransiRows()
  const merged = mergeHistory(stored, rows)
  const filtered = filterHistory(merged, { q, admin, action, recordId }).map(publicHistoryEvent)
  return {
    rows: filtered.slice(from, from + limit),
    total: filtered.length,
    page: current,
    pageSize: limit,
  }
}

export async function getGaransiHistory(id) {
  const row = await getGaransiById(id)
  const stored = (await listHistoryEvents()).filter((event) => event.record_id === id)
  const merged = mergeHistory(stored, row ? [row] : [])
  return {
    row: publicRow(row),
    events: filterHistory(merged, { recordId: id }).map(publicHistoryEvent),
  }
}

export async function downloadGaransiImage(id) {
  const row = await getGaransiById(id)
  if (!row?.bukti_gambar_path) {
    const err = new Error('Bukti gambar tidak ditemukan.')
    err.status = 404
    throw err
  }
  const admin = createSupabaseAdmin()
  const { data, error } = await admin.storage
    .from(GARANSI_BUCKET)
    .download(row.bukti_gambar_path)
  if (error || !data) {
    const err = new Error('Gagal membuka bukti gambar.')
    err.status = 404
    throw err
  }
  const ext = row.bukti_gambar_path.split('.').pop()
  const mime = ext === 'png' ? 'image/png' : 'image/jpeg'
  const buffer = Buffer.from(await data.arrayBuffer())
  return { buffer, mime }
}
