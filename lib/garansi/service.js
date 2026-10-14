import { randomUUID } from 'crypto'
import { createSupabaseAdmin } from '../supabaseServer'
import {
  GARANSI_ADMINS,
  GARANSI_BUCKET,
  GARANSI_KATEGORI,
  GARANSI_MAX_BYTES,
  GARANSI_MIME,
  GARANSI_NOTES_MAX,
  GARANSI_PAGE_SIZE,
  GARANSI_PLATFORMS,
} from './constants'
import { buildResiStatus } from './status'
import {
  deleteMeta,
  isMissingTableError,
  listMeta,
  markPostgresUnavailable,
  postgresReady,
  readMeta,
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

export function validateGaransiFields(input, { requireImage }) {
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
  if (!GARANSI_ADMINS.includes(admin_proses)) {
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

function resolveResiUpdatedAt(existing, nextResi, now) {
  if (!nextResi) return null
  const prevResi = normalizeResi(existing?.resi_garansi)
  if (existing?.resi_updated_at && prevResi) return existing.resi_updated_at
  return now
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
  const to = from + limit - 1

  if (await postgresReady()) {
    const adminClient = createSupabaseAdmin()
    let query = adminClient
      .from('garansi_tracker')
      .select('*', { count: 'exact' })
      .order('created_at', { ascending: false })
      .range(from, to)

    if (admin) query = query.eq('admin_proses', admin)
    if (platform) query = query.eq('platform', platform)
    if (kategori) query = query.eq('kategori_garansi', kategori)
    if (resi === 'belum') {
      query = query.or('resi_garansi.is.null,resi_garansi.eq.,resi_garansi.eq.-')
    } else if (resi === 'sudah') {
      query = query.neq('resi_garansi', '').neq('resi_garansi', '-')
    }
    if (start) query = query.gte('tanggal_proses', start)
    if (end) query = query.lte('tanggal_proses', end)
    const search = trimText(q).replace(/[%_,()]/g, ' ').replace(/\s+/g, ' ').slice(0, 80)
    if (search) {
      query = query.or(
        `username.ilike.%${search}%,nama_penerima.ilike.%${search}%,resi_garansi.ilike.%${search}%,catatan.ilike.%${search}%`
      )
    }

    const { data, error, count } = await query
    if (error && isMissingTableError(error)) {
      markPostgresUnavailable()
    } else if (error) {
      const err = new Error(error.message || 'Gagal memuat data garansi.')
      err.status = 500
      throw err
    } else {
      return {
        rows: (data || []).map(publicRow),
        total: count || 0,
        page: current,
        pageSize: limit,
      }
    }
  }

  const filtered = filterRows(await listMeta(), { q, admin, platform, kategori, start, end, resi })
  return {
    rows: filtered.slice(from, from + limit).map(publicRow),
    total: filtered.length,
    page: current,
    pageSize: limit,
  }
}

export async function getGaransiById(id) {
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
      return data
    }
  }
  return readMeta(id)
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
      return publicRow(data)
    }
  }

  try {
    await writeMeta(record)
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
      return publicRow(data)
    }
  }

  const record = buildRecord({ id, fields, path: nextPath, user, existing })
  await writeMeta(record)
  if (uploadedPath && existing.bukti_gambar_path !== uploadedPath) {
    await deleteGaransiImageIfOrphan(existing.bukti_gambar_path, id)
  }
  return publicRow(record)
}

export async function deleteGaransi(id) {
  const existing = await getGaransiById(id)
  if (!existing) {
    const err = new Error('Data garansi tidak ditemukan.')
    err.status = 404
    throw err
  }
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
      await deleteGaransiImageIfOrphan(existing.bukti_gambar_path, null)
      return { ok: true }
    }
  }
  await deleteMeta(id)
  await deleteGaransiImageIfOrphan(existing.bukti_gambar_path, null)
  return { ok: true }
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
