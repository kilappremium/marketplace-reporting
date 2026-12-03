import { mkdir, readFile, writeFile } from 'fs/promises'
import path from 'path'
import { DEFAULT_VERSION } from './appVersion'

export { DEFAULT_VERSION, bumpMajorVersion, bumpPatchVersion } from './appVersion'

const DATA_FILE = path.join(process.cwd(), 'data', 'app-release.json')
const PUBLIC_FLAG = path.join(process.cwd(), 'public', 'maintenance-status.json')

export function defaultRelease() {
  return {
    version: DEFAULT_VERSION,
    maintenance: false,
    note: '',
    updatedAt: null,
  }
}

export async function readRelease() {
  try {
    const raw = await readFile(DATA_FILE, 'utf8')
    const json = JSON.parse(raw)
    return {
      ...defaultRelease(),
      version: String(json.version || DEFAULT_VERSION),
      maintenance: Boolean(json.maintenance),
      note: String(json.note || ''),
      updatedAt: json.updatedAt || null,
    }
  } catch {
    return defaultRelease()
  }
}

export async function writeRelease(next) {
  const payload = {
    version: String(next.version || DEFAULT_VERSION),
    maintenance: Boolean(next.maintenance),
    note: String(next.note || ''),
    updatedAt: new Date().toISOString(),
  }
  await mkdir(path.dirname(DATA_FILE), { recursive: true })
  await writeFile(DATA_FILE, `${JSON.stringify(payload, null, 2)}\n`, 'utf8')
  await mkdir(path.dirname(PUBLIC_FLAG), { recursive: true })
  await writeFile(
    PUBLIC_FLAG,
    `${JSON.stringify({ on: payload.maintenance, version: payload.version }, null, 2)}\n`,
    'utf8',
  )
  return payload
}

export function publicRelease(release) {
  return {
    version: release.version || DEFAULT_VERSION,
    maintenance: Boolean(release.maintenance),
    note: release.note || '',
  }
}
