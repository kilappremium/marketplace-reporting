export const DEFAULT_THEME = 'dark'

export const PROFILE_THEMES = [
  { id: 'light', label: 'Terang' },
  { id: 'dark', label: 'Gelap' },
  { id: 'system', label: 'Ikuti sistem' },
]

export const PROFILE_ACCENTS = [
  { id: 'default', label: 'Amethyst', hint: 'Ungu standar Kilap' },
  { id: 'soft', label: 'Soft', hint: 'Permukaan lebih lilac' },
  { id: 'contrast', label: 'Kontras', hint: 'Teks dan aksen lebih tegas' },
]

export const MAX_AVATAR_CHARS = 4000
const MAX_AVATAR_READ = 12000

export function normalizeTheme(value) {
  const id = String(value || '').trim().toLowerCase()
  return PROFILE_THEMES.some((item) => item.id === id) ? id : DEFAULT_THEME
}

export function normalizeAccent(value) {
  const id = String(value || '').trim().toLowerCase()
  return PROFILE_ACCENTS.some((item) => item.id === id) ? id : 'default'
}

export function isAvatarDataUrl(value, max = MAX_AVATAR_CHARS) {
  const text = String(value || '')
  if (!text || text.length > max) return false
  return /^data:image\/(jpeg|jpg|png);base64,[A-Za-z0-9+/=]+$/.test(text)
}

export function profileFromMetadata(meta) {
  const data = meta && typeof meta === 'object' ? meta : {}
  const avatar = isAvatarDataUrl(data.avatar, MAX_AVATAR_READ) ? data.avatar : ''
  const rawTheme = String(data.theme || '').trim().toLowerCase()
  const rawAccent = String(data.accent || '').trim().toLowerCase()
  return {
    name: String(data.full_name || '').trim(),
    avatar,
    theme: PROFILE_THEMES.some((item) => item.id === rawTheme) ? rawTheme : '',
    accent: PROFILE_ACCENTS.some((item) => item.id === rawAccent) ? rawAccent : 'default',
  }
}

export function applyProfileAccent(accent) {
  if (typeof document === 'undefined') return
  const next = normalizeAccent(accent)
  if (next === 'default') document.documentElement.removeAttribute('data-profile-accent')
  else document.documentElement.setAttribute('data-profile-accent', next)
}

export function displayHandle(email) {
  const local = String(email || '').split('@')[0].trim()
  return local || 'Akun'
}

export function applyProfileBody(meta, body) {
  const current = profileFromMetadata(meta)
  const patch = {
    ...(meta && typeof meta === 'object' ? meta : {}),
    full_name: current.name,
    theme: current.theme || DEFAULT_THEME,
    accent: current.accent,
  }
  if (Object.prototype.hasOwnProperty.call(body || {}, 'name')) {
    patch.full_name = String(body.name || '').trim().slice(0, 80)
  }
  if (body?.theme != null) patch.theme = normalizeTheme(body.theme)
  if (body?.accent != null) patch.accent = normalizeAccent(body.accent)
  if (body?.avatar === '' || body?.avatar === null) {
    patch.avatar = ''
  } else if (body?.avatar != null) {
    const avatar = String(body.avatar)
    if (avatar.length > MAX_AVATAR_CHARS || !isAvatarDataUrl(avatar)) {
      const err = new Error('Foto terlalu besar atau format tidak didukung. Gunakan JPG atau PNG.')
      err.status = 400
      throw err
    }
    patch.avatar = avatar
  }
  return patch
}
