import { mkdir, readFile, unlink, writeFile } from 'fs/promises'
import path from 'path'

const META_FILE = path.join(process.cwd(), 'data', 'app-branding.json')
const LOGO_DIR = path.join(process.cwd(), 'data', 'branding')
const DEFAULT_ICON_FILE = path.join(process.cwd(), 'app', 'icon.png')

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
    hasIcon: false,
    iconExt: '',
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
    const iconExt = String(json.iconExt || '').replace(/[^a-z0-9]/gi, '')
    return {
      name,
      tagline,
      hasLogo: Boolean(logoExt),
      logoExt,
      hasIcon: Boolean(iconExt),
      iconExt,
      updatedAt: json.updatedAt || null,
    }
  } catch {
    return defaultBranding()
  }
}

function logoPath(ext) {
  return path.join(LOGO_DIR, `logo.${ext}`)
}

function iconPath(ext) {
  return path.join(LOGO_DIR, `icon.${ext}`)
}

async function readImageBuffer(hasFile, ext, filePath) {
  if (!hasFile || !ext) return null
  try {
    const buffer = await readFile(filePath)
    const type = ext === 'png' ? 'image/png' : 'image/jpeg'
    return { buffer, type }
  } catch {
    return null
  }
}

export async function readLogoBuffer() {
  const meta = await readBranding()
  return readImageBuffer(meta.hasLogo, meta.logoExt, logoPath(meta.logoExt))
}

export async function readIconBuffer() {
  const meta = await readBranding()
  const custom = await readImageBuffer(meta.hasIcon, meta.iconExt, iconPath(meta.iconExt))
  if (custom) return custom
  try {
    const buffer = await readFile(DEFAULT_ICON_FILE)
    return { buffer, type: 'image/png' }
  } catch {
    return null
  }
}

async function replaceImage({ currentExt, nextExt, nextBuffer, fileFor }) {
  const dest = fileFor(nextExt)
  await mkdir(LOGO_DIR, { recursive: true })
  if (currentExt && currentExt !== nextExt) {
    await unlink(fileFor(currentExt)).catch(() => {})
  }
  await writeFile(dest, nextBuffer)
}

async function clearImage(currentExt, fileFor) {
  if (!currentExt) return
  await unlink(fileFor(currentExt)).catch(() => {})
}

export async function writeBranding({ name, tagline, logo, clearLogo, icon, clearIcon }) {
  const current = await readBranding()
  const next = {
    name: name != null ? (String(name).trim().slice(0, 40) || DEFAULT_BRAND.name) : current.name,
    tagline: tagline != null ? (String(tagline).trim().slice(0, 60) || DEFAULT_BRAND.tagline) : current.tagline,
    hasLogo: current.hasLogo,
    logoExt: current.logoExt,
    hasIcon: current.hasIcon,
    iconExt: current.iconExt,
    updatedAt: new Date().toISOString(),
  }

  if (clearLogo) {
    await clearImage(current.logoExt, logoPath)
    next.hasLogo = false
    next.logoExt = ''
  } else if (logo) {
    const parsed = parseImageDataUrl(logo, 'Logo')
    await replaceImage({
      currentExt: current.logoExt,
      nextExt: parsed.ext,
      nextBuffer: parsed.buffer,
      fileFor: logoPath,
    })
    next.hasLogo = true
    next.logoExt = parsed.ext
  }

  if (clearIcon) {
    await clearImage(current.iconExt, iconPath)
    next.hasIcon = false
    next.iconExt = ''
  } else if (icon) {
    const parsed = parseImageDataUrl(icon, 'Icon')
    await replaceImage({
      currentExt: current.iconExt,
      nextExt: parsed.ext,
      nextBuffer: parsed.buffer,
      fileFor: iconPath,
    })
    next.hasIcon = true
    next.iconExt = parsed.ext
  }

  await mkdir(path.dirname(META_FILE), { recursive: true })
  await writeFile(META_FILE, `${JSON.stringify(next, null, 2)}\n`, 'utf8')
  return next
}

function parseImageDataUrl(value, label) {
  const text = String(value || '')
  const match = text.match(/^data:image\/(jpeg|jpg|png);base64,([A-Za-z0-9+/=]+)$/)
  if (!match) {
    const err = new Error(`${label} harus JPG atau PNG.`)
    err.status = 400
    throw err
  }
  const buffer = Buffer.from(match[2], 'base64')
  if (!buffer.length || buffer.length > 220 * 1024) {
    const err = new Error(`${label} terlalu besar. Maksimal sekitar 200 KB.`)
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
    iconUrl: `/api/branding/icon?v=${stamp}`,
    hasCustomIcon: Boolean(meta.hasIcon),
  }
}
