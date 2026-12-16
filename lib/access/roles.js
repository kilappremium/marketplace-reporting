export const DASHBOARD_ROLES = [
  {
    id: 'admin',
    label: 'Admin',
    jobdesk: 'Kelola akses user, semua report, dan pengaturan toko',
  },
  {
    id: 'ecommerce',
    label: 'Ecommerce',
    jobdesk: 'Semua report dashboard, tanpa kelola akses user',
  },
  {
    id: 'marketplace',
    label: 'Marketplace',
    jobdesk: 'Dashboard utama, penjualan Shopee / TikTok Shop, dan tracker garansi',
  },
  {
    id: 'ads',
    label: 'Performance Marketing',
    jobdesk: 'Dashboard utama dan laporan iklan Shopee, TikTok, Meta',
  },
  {
    id: 'affiliate',
    label: 'Affiliate',
    jobdesk: 'Dashboard utama, Shopee AMS, TikTok Affiliate, dan tracker MCN',
  },
  {
    id: 'livestream',
    label: 'Livestream',
    jobdesk: 'Dashboard utama dan laporan live Shopee / TikTok Shop',
  },
  {
    id: 'website',
    label: 'Website',
    jobdesk: 'Dashboard utama dan laporan penjualan / traffic Shopify',
  },
  {
    id: 'garansi',
    label: 'Customer Service',
    jobdesk: 'Tracker garansi marketplace',
  },
]

const ROLE_PATHS = {
  admin: ['/'],
  ecommerce: [
    '/penjualan',
    '/analytics',
    '/ads',
    '/affiliate',
    '/affiliate-shopee',
    '/livestream',
    '/website-sales',
    '/garansi',
    '/pengaturan',
    '/input',
  ],
  marketplace: ['/penjualan', '/analytics', '/garansi', '/pengaturan'],
  ads: ['/penjualan', '/ads', '/garansi', '/pengaturan'],
  affiliate: ['/penjualan', '/affiliate', '/affiliate-shopee', '/garansi', '/pengaturan'],
  livestream: ['/penjualan', '/livestream', '/garansi', '/pengaturan'],
  website: ['/penjualan', '/website-sales', '/garansi', '/pengaturan'],
  garansi: ['/garansi', '/pengaturan'],
}

const ADMIN_ONLY_PREFIXES = ['/akses', '/api/admin']

export function dashboardRoleIds() {
  return DASHBOARD_ROLES.map((role) => role.id)
}

export function roleOf(id) {
  return DASHBOARD_ROLES.find((role) => role.id === id) || DASHBOARD_ROLES[1]
}

function pathMatches(pathname, prefix) {
  if (prefix === '/') return true
  return pathname === prefix
    || pathname.startsWith(`${prefix}/`)
    || pathname.startsWith(`${prefix}?`)
}

export function canAccessPath(access, pathname) {
  const path = String(pathname || '')
  if (!path) return false
  if (path.startsWith('/api/cron/') || path === '/api/marketplace/sync' || path === '/api/livestream/google-form' || path === '/maintenance') {
    return true
  }
  if (!access) return false
  if (ADMIN_ONLY_PREFIXES.some((prefix) => pathMatches(path, prefix))) {
    return Boolean(access.isAdmin)
  }
  if (access.isAdmin || access.role === 'admin') return true
  const prefixes = ROLE_PATHS[access.role] || ROLE_PATHS.ecommerce
  return prefixes.some((prefix) => pathMatches(path, prefix))
}

export function homePath(access) {
  if (!access) return '/penjualan'
  if (access.role === 'garansi') return '/garansi'
  const prefixes = ROLE_PATHS[access.role] || ROLE_PATHS.ecommerce
  if (prefixes.includes('/penjualan') || prefixes.includes('/')) return '/penjualan'
  return prefixes[0] || '/penjualan'
}

export function menuItemAllowed(item, access) {
  if (!item) return false
  if (item.adminOnly) return Boolean(access?.isAdmin)
  if (item.href && canAccessPath(access, item.href)) return true
  if (Array.isArray(item.submenu)) {
    return item.submenu.some((sub) => !sub.href || canAccessPath(access, sub.href))
  }
  return Boolean(access)
}
