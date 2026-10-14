import { createSupabaseAdmin } from '../supabaseServer'
import { GARANSI_BUCKET } from './constants'

const META_PREFIX = 'meta/'
let postgresAvailable = null

function isMissingTable(error) {
  const message = String(error?.message || error || '')
  return /schema cache|could not find the table|does not exist/i.test(message)
}

export async function postgresReady() {
  if (postgresAvailable === true) return true
  const admin = createSupabaseAdmin()
  const { error } = await admin.from('garansi_tracker').select('id').limit(1)
  postgresAvailable = !error
  return postgresAvailable
}

export function markPostgresUnavailable() {
  postgresAvailable = false
}

function metaPath(id) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    const err = new Error('ID tidak valid.')
    err.status = 400
    throw err
  }
  return `${META_PREFIX}${id}.json`
}

export async function writeMeta(row) {
  const admin = createSupabaseAdmin()
  const { error } = await admin.storage.from(GARANSI_BUCKET).upload(
    metaPath(row.id),
    Buffer.from(JSON.stringify(row)),
    { contentType: 'application/json', upsert: true }
  )
  if (error) {
    const err = new Error(error.message || 'Gagal menyimpan data garansi.')
    err.status = 500
    throw err
  }
  return row
}

async function blobToText(blob) {
  if (!blob) return ''
  if (typeof blob.text === 'function') return blob.text()
  return Buffer.from(await blob.arrayBuffer()).toString('utf8')
}

export async function readMeta(id) {
  const admin = createSupabaseAdmin()
  const { data, error } = await admin.storage.from(GARANSI_BUCKET).download(metaPath(id))
  if (error || !data) return null
  return JSON.parse(await blobToText(data))
}

export async function deleteMeta(id) {
  const admin = createSupabaseAdmin()
  await admin.storage.from(GARANSI_BUCKET).remove([metaPath(id)])
}

export async function listMeta() {
  const admin = createSupabaseAdmin()
  const { data, error } = await admin.storage.from(GARANSI_BUCKET).list('meta', {
    limit: 1000,
    sortBy: { column: 'created_at', order: 'desc' },
  })
  if (error) {
    const err = new Error(error.message || 'Gagal memuat data garansi.')
    err.status = 500
    throw err
  }
  const files = (data || []).filter((file) => file.name.endsWith('.json'))
  const rows = []
  for (const file of files) {
    const { data: blob } = await admin.storage
      .from(GARANSI_BUCKET)
      .download(`meta/${file.name}`)
    if (!blob) continue
    try {
      rows.push(JSON.parse(await blobToText(blob)))
    } catch {
      // skip corrupt meta
    }
  }
  rows.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))
  return rows
}

export function isMissingTableError(error) {
  return isMissingTable(error)
}
