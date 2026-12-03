import { readFileSync } from 'node:fs'

function loadEnv(file) {
  let text
  try { text = readFileSync(file, 'utf8') } catch { return }
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const eq = line.indexOf('=')
    if (eq < 1) continue
    const key = line.slice(0, eq).trim()
    let val = line.slice(eq + 1).trim()
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1)
    }
    if (process.env[key] == null) process.env[key] = val
  }
}

loadEnv('.env')
loadEnv('.env.production')

const { importSusiExcel, summarySusi } = await import('../lib/susi/service.js')
const result = await importSusiExcel({
  force: process.argv.includes('--force'),
  user: { email: 'excel-import' },
})
console.log(result)
console.log(await summarySusi())
