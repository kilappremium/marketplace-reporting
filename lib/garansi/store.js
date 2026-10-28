import { createSupabaseAdmin } from '../supabaseServer'
import { GARANSI_BUCKET } from './constants'

const META_PREFIX = 'meta/'
const HISTORY_PREFIX = 'history/'
const metaCache = new Map()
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

function rememberMeta(row) {
  if (row?.id) metaCache.set(row.id, row)
}

function newerMeta(left, right) {
  if (!left) return right || null
  if (!right) return left
  return String(right.updated_at || '') >= String(left.updated_at || '') ? right : left
}

async function downloadJsonObject(path) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return null
  const res = await fetch(
    `${url}/storage/v1/object/${GARANSI_BUCKET}/${path}`,
    {
      cache: 'no-store',
      headers: {
        Authorization: `Bearer ${key}`,
        apikey: key,
        'Cache-Control': 'no-cache',
        Pragma: 'no-cache',
      },
    }
  )
  if (!res.ok) return null
  try {
    return JSON.parse(await res.text())
  } catch {
    return null
  }
}

export async function writeMeta(row) {
  const admin = createSupabaseAdmin()
  const path = metaPath(row.id)
  await admin.storage.from(GARANSI_BUCKET).remove([path])
  const { error } = await admin.storage.from(GARANSI_BUCKET).upload(
    path,
    Buffer.from(JSON.stringify(row)),
    { contentType: 'application/json', upsert: true, cacheControl: '0' }
  )
  if (error) {
    const err = new Error(error.message || 'Gagal menyimpan data garansi.')
    err.status = 500
    throw err
  }
  rememberMeta(row)
  return row
}

async function blobToText(blob) {
  if (!blob) return ''
  if (typeof blob.text === 'function') return blob.text()
  return Buffer.from(await blob.arrayBuffer()).toString('utf8')
}

export async function readMeta(id) {
  const downloaded = await downloadJsonObject(metaPath(id))
  const cached = metaCache.get(id) || null
  const row = newerMeta(downloaded, cached)
  if (row) rememberMeta(row)
  return row
}

export async function deleteMeta(id) {
  metaCache.delete(id)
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
  const map = new Map()
  for (const file of files) {
    const row = await downloadJsonObject(`meta/${file.name}`)
    if (row?.id) map.set(row.id, row)
  }
  for (const [id, row] of metaCache) {
    map.set(id, newerMeta(map.get(id), row))
  }
  const rows = [...map.values()]
  rows.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))
  return rows
}

export function isMissingTableError(error) {
  return isMissingTable(error)
}

function historyPath(id) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    const err = new Error('ID history tidak valid.')
    err.status = 400
    throw err
  }
  return `${HISTORY_PREFIX}${id}.json`
}

export async function writeHistoryEvent(event) {
  const admin = createSupabaseAdmin()
  const { error } = await admin.storage.from(GARANSI_BUCKET).upload(
    historyPath(event.id),
    Buffer.from(JSON.stringify(event)),
    { contentType: 'application/json', upsert: false, cacheControl: '0' }
  )
  if (error) {
    const err = new Error(error.message || 'Gagal menyimpan history garansi.')
    err.status = 500
    throw err
  }
  return event
}

export async function listHistoryEvents() {
  const admin = createSupabaseAdmin()
  const { data, error } = await admin.storage.from(GARANSI_BUCKET).list('history', {
    limit: 1000,
    sortBy: { column: 'created_at', order: 'desc' },
  })
  if (error) {
    const message = String(error.message || '')
    if (/not found|does not exist/i.test(message)) return []
    const err = new Error(error.message || 'Gagal memuat history garansi.')
    err.status = 500
    throw err
  }
  const files = (data || []).filter((file) => file.name.endsWith('.json'))
  const rows = []
  for (const file of files) {
    const { data: blob } = await admin.storage
      .from(GARANSI_BUCKET)
      .download(`history/${file.name}`)
    if (!blob) continue
    try {
      rows.push(JSON.parse(await blobToText(blob)))
    } catch {
      // skip corrupt history
    }
  }
  rows.sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')))
  return rows
}
