/**
 * Import existing data/ams-archive JSON files into affiliate_paid (platform ams_archive)
 * and flatten affiliate lists into platform=shopee rows.
 *
 *   node --env-file=.env --env-file=.env.production scripts/import-ams-archive-db.mjs
 */
import { createClient } from '@supabase/supabase-js'
import fs from 'node:fs'
import path from 'node:path'
import { saveListToDb, upsertAffiliatePaidRows } from '../lib/ams/archiveDb.js'

const ROOT = path.join(process.cwd(), 'data', 'ams-archive')
const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false, autoRefreshToken: false } },
)

function months() {
  if (!fs.existsSync(ROOT)) return []
  return fs.readdirSync(ROOT).filter((name) => /^\d{4}-\d{2}$/.test(name)).sort()
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    return null
  }
}

const summary = []
for (const month of months()) {
  const dir = path.join(ROOT, month)
  const files = fs.readdirSync(dir).filter((name) => name.endsWith('.json'))
  const row = { month, blobs: 0, affiliates: 0 }
  for (const name of files) {
    const payload = readJson(path.join(dir, name))
    if (!payload) continue
    console.log(JSON.stringify({ month, file: name, bytes: fs.statSync(path.join(dir, name)).size }))
    if (name.startsWith('composition__')) {
      const orderType = String(name.replace('composition__', '').replace('.json', '') || 'ConfirmedOrder')
      await saveListToDb(supabase, {
        month,
        type: 'composition',
        orderType,
        composition: payload.composition || payload.list || [],
      })
      row.blobs += 1
      continue
    }
    const type = payload.type || name.split('__')[0]
    const channel = payload.channel || 'AllChannel'
    const orderType = payload.orderType || payload.order_type || 'ConfirmedOrder'
    const list = payload.list || []
    await saveListToDb(supabase, { month, type, channel, orderType, list })
    row.blobs += 1
    if (type === 'affiliate') {
      const saved = await upsertAffiliatePaidRows(supabase, month, list)
      row.affiliates = list.length
      row.affiliate_inserted = saved.inserted
      row.affiliate_updated = saved.updated
    }
  }
  summary.push(row)
  console.log(JSON.stringify(row))
}

console.log(JSON.stringify({ ok: true, summary }, null, 2))
