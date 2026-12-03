/**
 * Force .env values over PM2's stale process env, then start Next.
 * Next.js does not override variables that are already set.
 */
const { spawn } = require('child_process')
const fs = require('fs')
const path = require('path')

function applyEnv(file) {
  const full = path.resolve(file)
  if (!fs.existsSync(full)) return
  for (const raw of fs.readFileSync(full, 'utf8').split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const eq = line.indexOf('=')
    if (eq <= 0) continue
    const key = line.slice(0, eq).trim()
    let val = line.slice(eq + 1)
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1)
    }
    process.env[key] = val
  }
}

applyEnv('.env')
applyEnv('.env.production')

const nextBin = path.join(__dirname, '..', 'node_modules', 'next', 'dist', 'bin', 'next')
const child = spawn(process.execPath, ['--max-http-header-size=65536', nextBin, 'start'], {
  stdio: 'inherit',
  env: process.env,
})
child.on('exit', (code, signal) => {
  if (signal) process.kill(process.pid, signal)
  process.exit(code ?? 1)
})
