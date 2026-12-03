import { mkdir, readFile, unlink, writeFile } from 'fs/promises'
import path from 'path'

const META_FILE = path.join(process.cwd(), 'data', 'app-branding.json')
const LOGO_DIR = path.join(process.cwd(), 'data', 'branding')

export const DEFAULT_BRAND = {
  name: 'KILAP',
  tagline: 'Marketplace Reporting',
}

export function defaultBranding() {
  return {
    name: DEFAULT_BRAND.name,
    tagline: DEFAULT_BRAND.tagline,
    hasLogo: false,
    logoExt: '',
    updatedAt: null,
  }
}

export async function readBranding() {
  try {
    const raw = await readFile(META_FILE, 'utf8')
    const json = JSON.parse(raw)
    const name = String(json.name || '').trim().slice(0, 40) || DEFAULT_BRAND.name
    const tagline = String(json.tagline || '').trim().slice(0, 60) || DEFAULT_BRAND.tagline
    const logoExt = String(json.logoExt || '').replace(/[^a-z0-9]/gi, '')
    return {
      name,
      tagline,
      hasLogo: Boolean(logoExt),
      logoExt,
      updatedAt: json.updatedAt || null,
    }
  } catch {
    return defaultBranding()
  }
}

function logoPath(ext) {
  return path.join(LOGO_DIR, `logo.${ext}`)
}

export async function readLogoBuffer() {
  const meta = await readBranding()
  if (!meta.hasLogo || !meta.logoExt) return null
  try {
    const buffer = await readFile(logoPath(meta.logoExt))
    const type = meta.logoExt === 'png' ? 'image/png' : 'image/jpeg'
    return { buffer, type }
  } catch {
    return null
  }
}

export async function writeBranding({ name, tagline, logo, clearLogo }) {
  const current = await readBranding()
  const next = {
    name: name != null ? (String(name).trim().slice(0, 40) || DEFAULT_BRAND.name) : current.name,
    tagline: tagline != null ? (String(tagline).trim().slice(0, 60) || DEFAULT_BRAND.tagline) : current.tagline,
    hasLogo: current.hasLogo,
    logoExt: current.logoExt,
    updatedAt: new Date().toISOString(),
  }

  if (clearLogo) {
    if (current.logoExt) {
      await unlink(logoPath(current.logoExt)).catch(() => {})
    }
    next.hasLogo = false
    next.logoExt = ''
  } else if (logo) {
    const parsed = parseLogoDataUrl(logo)
    await mkdir(LOGO_DIR, { recursive: true })
    if (current.logoExt && current.logoExt !== parsed.ext) {
      await unlink(logoPath(current.logoExt)).catch(() => {})
    }
    await writeFile(logoPath(parsed.ext), parsed.buffer)
    next.hasLogo = true
    next.logoExt = parsed.ext
  }

  await mkdir(path.dirname(META_FILE), { recursive: true })
  await writeFile(META_FILE, `${JSON.stringify(next, null, 2)}\n`, 'utf8')
  return next
}

function parseLogoDataUrl(value) {
  const text = String(value || '')
  const match = text.match(/^data:image\/(jpeg|jpg|png);base64,([A-Za-z0-9+/=]+)$/)
  if (!match) {
    const err = new Error('Foto website harus JPG atau PNG.')
    err.status = 400
    throw err
  }
  const buffer = Buffer.from(match[2], 'base64')
  if (!buffer.length || buffer.length > 220 * 1024) {
    const err = new Error('Foto website terlalu besar. Maksimal sekitar 200 KB.')
    err.status = 400
    throw err
  }
  return {
    ext: match[1] === 'png' ? 'png' : 'jpg',
    buffer,
  }
}

export function publicBranding(meta) {
  const stamp = meta.updatedAt ? Date.parse(meta.updatedAt) || Date.now() : Date.now()
  return {
    name: meta.name || DEFAULT_BRAND.name,
    tagline: meta.tagline || DEFAULT_BRAND.tagline,
    logoUrl: meta.hasLogo ? `/api/branding/logo?v=${stamp}` : '',
  }
}
