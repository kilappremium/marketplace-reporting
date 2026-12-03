import { createClient } from '@supabase/supabase-js'

export const SUSI_TABLE = 'affiliate_susi_tracker'
export const SUSI_BUCKET = 'susi-tracker'
const ROWS_PATH = 'rows.json'

let postgresAvailable = null
let memory = null

function admin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !serviceKey) {
    throw new Error('NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is not set.')
  }
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

export function isMissingTable(error) {
  return /schema cache|could not find the table|does not exist/i.test(String(error?.message || error || ''))
}

export function markPostgresUnavailable() {
  postgresAvailable = false
}

export async function postgresReady() {
  if (postgresAvailable === true) return true
  if (postgresAvailable === false) return false
  const probe = await admin().from(SUSI_TABLE).select('id').limit(1)
  if (probe.error && isMissingTable(probe.error)) {
    postgresAvailable = false
    return false
  }
  postgresAvailable = !probe.error
  return postgresAvailable
}

async function ensureBucket() {
  const supabase = admin()
  const { data } = await supabase.storage.listBuckets()
  if ((data || []).some((bucket) => bucket.id === SUSI_BUCKET || bucket.name === SUSI_BUCKET)) return
  await supabase.storage.createBucket(SUSI_BUCKET, {
    public: false,
    fileSizeLimit: 20 * 1024 * 1024,
  })
}

async function readStorage() {
  if (memory) return memory
  await ensureBucket()
  const { data, error } = await admin().storage.from(SUSI_BUCKET).download(ROWS_PATH)
  if (error || !data) {
    memory = []
    return memory
  }
  const text = typeof data.text === 'function' ? await data.text() : Buffer.from(await data.arrayBuffer()).toString('utf8')
  try {
    const parsed = JSON.parse(text)
    memory = Array.isArray(parsed) ? parsed : (parsed.rows || [])
  } catch {
    memory = []
  }
  return memory
}

async function writeStorage(rows) {
  memory = rows
  await ensureBucket()
  const supabase = admin()
  await supabase.storage.from(SUSI_BUCKET).remove([ROWS_PATH])
  const { error } = await supabase.storage.from(SUSI_BUCKET).upload(
    ROWS_PATH,
    Buffer.from(JSON.stringify({ rows, updated_at: new Date().toISOString() })),
    { contentType: 'application/json', upsert: true, cacheControl: '0' },
  )
  if (error) throw new Error(error.message || 'Gagal menyimpan tracker.')
}

export async function uploadSourceExcel(buffer) {
  await ensureBucket()
  const supabase = admin()
  await supabase.storage.from(SUSI_BUCKET).remove(['source.xlsx'])
  const { error } = await supabase.storage.from(SUSI_BUCKET).upload(
    'source.xlsx',
    buffer,
    {
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      upsert: true,
      cacheControl: '0',
    },
  )
  if (error) throw new Error(error.message || 'Gagal menyimpan file Excel Susi.')
}

export async function listRows() {
  if (await postgresReady()) {
    const { data, error } = await admin().from(SUSI_TABLE).select('*').order('created_at')
    if (error && isMissingTable(error)) {
      markPostgresUnavailable()
      return listRows()
    }
    if (error) throw new Error(error.message)
    return data || []
  }
  return readStorage()
}

export async function insertRow(row) {
  if (await postgresReady()) {
    const { data, error } = await admin().from(SUSI_TABLE).insert(row).select('*').single()
    if (error && isMissingTable(error)) {
      markPostgresUnavailable()
      return insertRow(row)
    }
    if (error) throw new Error(error.message)
    return data
  }
  const rows = await readStorage()
  const next = { ...row, created_at: row.created_at || new Date().toISOString(), updated_at: new Date().toISOString() }
  rows.push(next)
  await writeStorage(rows)
  return next
}

export async function insertRows(chunk) {
  if (await postgresReady()) {
    const { error } = await admin().from(SUSI_TABLE).insert(chunk)
    if (error && isMissingTable(error)) {
      markPostgresUnavailable()
      return insertRows(chunk)
    }
    if (error) throw new Error(error.message)
    return chunk.length
  }
  const rows = await readStorage()
  const at = new Date().toISOString()
  for (const row of chunk) rows.push({ ...row, created_at: at, updated_at: at })
  await writeStorage(rows)
  return chunk.length
}

export async function updateRow(id, patch) {
  if (await postgresReady()) {
    const { data, error } = await admin().from(SUSI_TABLE).update(patch).eq('id', id).select('*').single()
    if (error) throw new Error(error.message)
    return data
  }
  const rows = await readStorage()
  const index = rows.findIndex((row) => row.id === id)
  if (index < 0) {
    const err = new Error('Data tidak ditemukan.')
    err.status = 404
    throw err
  }
  rows[index] = { ...rows[index], ...patch, updated_at: new Date().toISOString() }
  await writeStorage(rows)
  return rows[index]
}

export async function deleteRow(id) {
  if (await postgresReady()) {
    const { error } = await admin().from(SUSI_TABLE).delete().eq('id', id)
    if (error) throw new Error(error.message)
    return
  }
  const rows = await readStorage()
  await writeStorage(rows.filter((row) => row.id !== id))
}

export async function replaceSheetRows(sheet, nextRows) {
  if (await postgresReady()) {
    const { error: delError } = await admin().from(SUSI_TABLE).delete().eq('sheet', sheet)
    if (delError && isMissingTable(delError)) {
      markPostgresUnavailable()
      return replaceSheetRows(sheet, nextRows)
    }
    if (delError) throw new Error(delError.message)
    for (let i = 0; i < nextRows.length; i += 200) {
      const { error } = await admin().from(SUSI_TABLE).insert(nextRows.slice(i, i + 200))
      if (error) throw new Error(error.message)
    }
    return nextRows.length
  }
  const rows = await readStorage()
  await writeStorage([...rows.filter((row) => row.sheet !== sheet), ...nextRows])
  return nextRows.length
}

export async function replaceAllRows(rows) {
  if (await postgresReady()) {
    const { error: delError } = await admin().from(SUSI_TABLE).delete().neq('sheet', '__never__')
    if (delError && isMissingTable(delError)) {
      markPostgresUnavailable()
      return replaceAllRows(rows)
    }
    if (delError) throw new Error(delError.message)
    for (let i = 0; i < rows.length; i += 200) {
      const { error } = await admin().from(SUSI_TABLE).insert(rows.slice(i, i + 200))
      if (error) throw new Error(error.message)
    }
    return rows.length
  }
  await writeStorage(rows)
  return rows.length
}

export async function countRows() {
  if (await postgresReady()) {
    const { count, error } = await admin().from(SUSI_TABLE).select('id', { count: 'exact', head: true })
    if (error && isMissingTable(error)) {
      markPostgresUnavailable()
      return countRows()
    }
    if (error) throw new Error(error.message)
    return count || 0
  }
  const rows = await readStorage()
  return rows.length
}
