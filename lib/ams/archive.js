import fs from 'fs'
import path from 'path'

const ROOT = path.join(process.cwd(), 'data', 'ams-archive')

export function amsApiEarliestStart(lastReportIso) {
  const [year, month] = String(lastReportIso || '').split('-').map(Number)
  if (!year || !month) return lastReportIso
  return new Date(Date.UTC(year, month - 1 - 2, 1)).toISOString().slice(0, 10)
}

export function archiveMonthKey(iso) {
  return String(iso || '').slice(0, 7)
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true })
}

export function writeArchive(rel, payload) {
  const full = path.join(ROOT, rel)
  ensureDir(path.dirname(full))
  fs.writeFileSync(full, JSON.stringify(payload))
  return full
}

export function readArchive(rel) {
  const full = path.join(ROOT, rel)
  if (!fs.existsSync(full)) return null
  try {
    return JSON.parse(fs.readFileSync(full, 'utf8'))
  } catch {
    return null
  }
}

export function listArchiveMonths() {
  if (!fs.existsSync(ROOT)) return []
  return fs.readdirSync(ROOT).filter((name) => /^\d{4}-\d{2}$/.test(name)).sort()
}

function listFileName(type, channel, orderType) {
  return `${type}__${channel || 'AllChannel'}__${orderType || 'ConfirmedOrder'}.json`
}

export function saveListArchive({
  month,
  type,
  channel = 'AllChannel',
  orderType = 'ConfirmedOrder',
  list,
}) {
  const monthKey = archiveMonthKey(month)
  writeArchive(`${monthKey}/${listFileName(type, channel, orderType)}`, {
    month: monthKey,
    type,
    channel,
    orderType,
    saved_at: new Date().toISOString(),
    count: Array.isArray(list) ? list.length : 0,
    list: list || [],
  })
}

export function loadListArchive({
  month,
  type,
  channel = 'AllChannel',
  orderType = 'ConfirmedOrder',
}) {
  return readArchive(`${archiveMonthKey(month)}/${listFileName(type, channel, orderType)}`)
}

export function saveCompositionArchive(month, composition, orderType = 'ConfirmedOrder') {
  writeArchive(`${archiveMonthKey(month)}/composition__${orderType}.json`, {
    month: archiveMonthKey(month),
    composition: composition || [],
    saved_at: new Date().toISOString(),
  })
}

export function loadCompositionArchive(month, orderType = 'ConfirmedOrder') {
  return readArchive(`${archiveMonthKey(month)}/composition__${orderType}.json`)
}
