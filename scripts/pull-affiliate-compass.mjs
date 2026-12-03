import { createClient } from '@supabase/supabase-js'
import fs from 'fs'
import path from 'path'
import * as xlsx from '/var/www/marketplace-reporting/node_modules/xlsx/xlsx.mjs'
import {
  tiktokListCompassTasks,
  tiktokDownloadCompassFile,
  tiktokRefreshAccessToken,
} from '/var/www/marketplace-reporting/lib/marketplace/tiktokShop.js'

const dir = '/var/www/marketplace-reporting/data/compass'
fs.mkdirSync(dir, { recursive: true })
const jobs = [
  ['CREATOR', '2026-10-01', '2026-10-30', '20261001-20261030'],
  ['BASE', '2026-10-01', '2026-10-30', '20261001-20261030'],
  ['CREATOR', '2026-10-31', '2026-10-31', '20261031-20261031'],
  ['BASE', '2026-10-31', '2026-10-31', '20261031-20261031'],
]

function dest(moduleType, start, end) {
  return path.join(dir, `${moduleType}_${start}_${end}.xlsx`)
}

function summarize(file) {
  const wb = xlsx.read(fs.readFileSync(file), { type: 'buffer' })
  console.log('SAVED', file, 'sheets', wb.SheetNames.join(','))
  const rows = xlsx.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '', raw: true })
  rows.slice(0, 4).forEach((row, i) => {
    const cells = row.map((cell) => String(cell ?? '').replace(/\s+/g, ' ').slice(0, 80)).filter(Boolean)
    console.log('row', i, cells.join(' || '))
  })
}

console.log('waiting 12m before the first Compass download')
await new Promise((resolve) => setTimeout(resolve, 12 * 60 * 1000))
const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY)
const { data, error } = await supabase.from('marketplace_connections').select('id,client_id,access_token,refresh_token,token_expired_at').eq('marketplace', 'tiktok').eq('status', 'active').limit(1)
if (error) throw new Error(error.message)
let conn = data[0]
const expiredAt = conn.token_expired_at ? new Date(conn.token_expired_at).getTime() : 0
if (!(expiredAt > Date.now() + 60_000)) {
  const refreshed = await tiktokRefreshAccessToken(conn.refresh_token)
  await supabase.from('marketplace_connections').update({
    access_token: refreshed.access_token,
    refresh_token: refreshed.refresh_token,
    token_expired_at: refreshed.token_expired_at,
  }).eq('id', conn.id)
  conn = { ...conn, ...refreshed }
}

for (const [moduleType, start, end, stamp] of jobs) {
  const file = dest(moduleType, start, end)
  if (fs.existsSync(file) && fs.statSync(file).size > 100) {
    console.log('DISK', file)
    summarize(file)
    continue
  }
  let saved = false
  for (let attempt = 1; attempt <= 4 && !saved; attempt += 1) {
    try {
      const listed = await tiktokListCompassTasks({
        accessToken: conn.access_token,
        shopCipher: conn.client_id,
        docType: moduleType,
      })
      const task = (listed.tasks || []).find((row) => String(row.file_name || '').includes(stamp) && row.status === 'SUCCEEDED')
      if (!task?.id) throw new Error(`task ${stamp} tidak ada`)
      const payload = await tiktokDownloadCompassFile({
        accessToken: conn.access_token,
        shopCipher: conn.client_id,
        taskId: task.id,
      })
      const b64 = payload?.file?.base64 || payload?.base64 || payload?.file_base64
      if (!b64) throw new Error('file kosong')
      fs.writeFileSync(file, Buffer.from(String(b64), 'base64'))
      console.log('DOWNLOADED', moduleType, stamp, 'bytes', fs.statSync(file).size)
      summarize(file)
      saved = true
    } catch (err) {
      console.log(`WAIT ${moduleType} ${stamp} attempt ${attempt}: ${err.message}`)
      if (attempt === 4) break
      await new Promise((resolve) => setTimeout(resolve, 15 * 60 * 1000))
    }
  }
}
console.log('PULL DONE')
