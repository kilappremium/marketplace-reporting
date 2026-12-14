export const GARANSI_ADMINS = [
  'Gurit',
  'Alayya',
  'Manda',
  'Meyda',
  'Mifta',
  'Jihan',
  'Indy',
]

export const GARANSI_ADMINS_FORMER = ['Eka', 'Zahwa']

export function isCurrentGaransiAdmin(name) {
  return GARANSI_ADMINS.includes(String(name || '').trim())
}

export function isKnownGaransiAdmin(name) {
  const value = String(name || '').trim()
  return GARANSI_ADMINS.includes(value) || GARANSI_ADMINS_FORMER.includes(value)
}

export function garansiAdminFilterOptions() {
  return [...GARANSI_ADMINS, ...GARANSI_ADMINS_FORMER]
}

export function garansiAdminSelectOptions(current) {
  const value = String(current || '').trim()
  if (value && !GARANSI_ADMINS.includes(value) && GARANSI_ADMINS_FORMER.includes(value)) {
    return [...GARANSI_ADMINS, value]
  }
  return GARANSI_ADMINS
}

export const GARANSI_PLATFORMS = [
  'Shopee',
  'TikTok',
  'Whatsapp',
  'Media Sosial',
]

export const GARANSI_KATEGORI = [
  'Produk Rusak/Pecah',
  'Produk Salah Kirim',
  'Produk tidak lengkap (termasuk applicator dan sprayer)',
  'Sprayer rusak',
  'Out of stock',
]

export const GARANSI_BUCKET = 'garansi-bukti'

export const GARANSI_MAX_BYTES = 10 * 1024 * 1024

export const GARANSI_MIME = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
}

export const GARANSI_PAGE_SIZE = 10

export const GARANSI_HISTORY_PAGE_SIZE = 25

export const GARANSI_NOTES_MAX = 1000

export const GARANSI_GUEST_USER = {
  id: '00000000-0000-4000-a000-000000000001',
  email: 'guest.garansi@kilappremium.com',
}

/** Akun utama dashboard. Hanya email ini yang boleh hapus data garansi. */
export const GARANSI_MANAGER_EMAILS_DEFAULT = [
  'ecommercemanager17@gmail.com',
]

export function isGaransiPublicPath(pathname) {
  const path = String(pathname || '')
  return path === '/garansi'
    || path.startsWith('/garansi/')
    || path === '/api/garansi'
    || path.startsWith('/api/garansi/')
}
