const WRITE_CHUNK = 200
const WRITE_CONCURRENCY = 16
const DATE_CHUNK = 100

export async function runPool(items, limit, worker) {
  if (!items.length) return
  let cursor = 0
  async function run() {
    while (cursor < items.length) {
      const index = cursor
      cursor += 1
      await worker(items[index])
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => run()))
}

export async function insertChunks(supabase, table, rows, errorPrefix) {
  for (let index = 0; index < rows.length; index += WRITE_CHUNK) {
    const { error } = await supabase.from(table).insert(rows.slice(index, index + WRITE_CHUNK))
    if (error) throw new Error(`${errorPrefix}: ${error.message}`)
  }
}

export async function updateByIds(supabase, table, updates, errorPrefix) {
  await runPool(updates, WRITE_CONCURRENCY, async ({ id, fields }) => {
    const { error } = await supabase.from(table).update(fields).eq('id', id)
    if (error) throw new Error(`${errorPrefix}: ${error.message}`)
  })
}

export async function loadByDates(supabase, table, select, { channel, source, platform, dates }) {
  if (!dates?.length) return []
  const unique = [...new Set(dates)]
  const rows = []
  for (let index = 0; index < unique.length; index += DATE_CHUNK) {
    let query = supabase.from(table).select(select).in('tanggal', unique.slice(index, index + DATE_CHUNK))
    if (channel) query = query.eq('channel', channel)
    if (source) query = query.eq('source', source)
    if (platform) query = query.eq('platform', platform)
    const { data, error } = await query
    if (error) throw new Error(`Gagal membaca ${table}: ${error.message}`)
    rows.push(...(data || []))
  }
  return rows
}

export function pickDailyId(rows, { tanggal, source, brand, allowLegacyNullBrand = false } = {}) {
  const day = (rows || []).filter((row) => (
    row.tanggal === tanggal
    && (!source || row.source === source)
  ))
  if (brand) {
    const branded = day.find((row) => row.brand === brand)
    if (branded) return branded.id
    if (allowLegacyNullBrand) {
      const legacy = day.find((row) => row.brand == null || row.brand === '')
      if (legacy) return legacy.id
    }
    return null
  }
  return day[0]?.id || null
}
