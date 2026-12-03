import fs from 'fs'
import path from 'path'

const ROOT = path.join(process.cwd(), 'data', 'customer-index')
const cache = new Map()

function emptyIndex() {
  return { ready: false, buyers: {} }
}

function indexPath(channel) {
  return path.join(ROOT, `${channel}.json`)
}

export function readBuyerIndex(channel) {
  const file = indexPath(channel)
  try {
    const stat = fs.statSync(file)
    const hit = cache.get(channel)
    if (hit && hit.mtime === stat.mtimeMs) return hit.data
    const data = JSON.parse(fs.readFileSync(file, 'utf8'))
    if (!data || typeof data !== 'object') return emptyIndex()
    data.buyers = data.buyers && typeof data.buyers === 'object' ? data.buyers : {}
    data.ready = Boolean(data.ready)
    cache.set(channel, { mtime: stat.mtimeMs, data })
    return data
  } catch {
    return emptyIndex()
  }
}

export function writeBuyerIndex(channel, data) {
  fs.mkdirSync(ROOT, { recursive: true })
  const file = indexPath(channel)
  const tmp = `${file}.${process.pid}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(data))
  fs.renameSync(tmp, file)
  cache.set(channel, { mtime: fs.statSync(file).mtimeMs, data })
}

export function rememberBuyer(index, buyerId, dates) {
  const id = String(buyerId || '').trim()
  if (!id || !dates) return false
  const current = index.buyers[id] || {}
  let changed = !index.buyers[id]
  for (const key of ['pay', 'ship', 'paid']) {
    const next = dates[key]
    if (!next) continue
    if (!current[key] || next < current[key]) {
      current[key] = next
      changed = true
    }
  }
  if (changed) index.buyers[id] = current
  return changed
}

export function mergeBuyerIndex(channel, incoming) {
  const disk = readBuyerIndex(channel)
  for (const [id, dates] of Object.entries(disk.buyers || {})) {
    rememberBuyer(incoming, id, dates)
  }
  if (disk.ready) incoming.ready = true
  return incoming
}

function tiktokDayPath(date) {
  return path.join(ROOT, 'tiktok-orders', `${date}.json`)
}

export function readTiktokDayOrders(date) {
  try {
    const rows = JSON.parse(fs.readFileSync(tiktokDayPath(date), 'utf8'))
    return Array.isArray(rows) ? rows : []
  } catch {
    return []
  }
}

export function upsertTiktokDayOrders(ordersByDate) {
  const dir = path.join(ROOT, 'tiktok-orders')
  fs.mkdirSync(dir, { recursive: true })
  for (const [date, incoming] of Object.entries(ordersByDate || {})) {
    if (!date || !incoming?.length) continue
    const byId = new Map(readTiktokDayOrders(date).map((row) => [String(row.id), row]))
    for (const row of incoming) {
      if (!row?.id) continue
      byId.set(String(row.id), row)
    }
    const file = tiktokDayPath(date)
    const tmp = `${file}.${process.pid}.tmp`
    fs.writeFileSync(tmp, JSON.stringify([...byId.values()]))
    fs.renameSync(tmp, file)
  }
}
