export const DASHBOARD_CHANNELS = [
  {
    id: 'Shopee',
    label: 'Shopee',
    href: '/analytics/shopee',
    color: 'var(--chart-shopee)',
    bg: 'color-mix(in srgb, var(--chart-shopee) 12%, var(--bg-surface))',
    text: 'var(--text-primary)',
  },
  {
    id: 'TikTok',
    label: 'TikTok Shop',
    href: '/analytics/tiktok',
    color: 'var(--chart-tiktok)',
    bg: 'color-mix(in srgb, var(--chart-tiktok) 12%, var(--bg-surface))',
    text: 'var(--text-primary)',
  },
  {
    id: 'Shopify',
    label: 'Website',
    href: '/website-sales',
    color: 'var(--chart-website)',
    bg: 'color-mix(in srgb, var(--chart-website) 12%, var(--bg-surface))',
    text: 'var(--text-primary)',
  },
]

export function channelIdOf(row) {
  const source = String(row?.source || '').toLowerCase()
  const raw = String(row?.channel || '').toLowerCase().replace(/\s+/g, '')
  if (raw === 'shopify' || source === 'shopify_api') return 'Shopify'
  if (raw.includes('tiktok')) return 'TikTok'
  if (raw.includes('lazada')) return 'Lazada'
  if (raw.includes('tokopedia')) return 'Tokopedia'
  return 'Shopee'
}

export function channelMetaOf(id) {
  return DASHBOARD_CHANNELS.find((item) => item.id === id)
    || { id, label: id, href: '/analytics', color: 'var(--accent-primary)', bg: 'var(--bg-subtle)', text: 'var(--text-secondary)' }
}

export function livePlatformId(row) {
  const raw = String(row?.platform || '').toLowerCase()
  if (raw.includes('tiktok')) return 'TikTok'
  return 'Shopee'
}
