export function chartColorOf(id) {
  const raw = String(id || '')
  if (/shopify|website/i.test(raw)) return 'var(--chart-website)'
  if (/tiktok/i.test(raw)) return 'var(--chart-tiktok)'
  if (/shopee/i.test(raw)) return 'var(--chart-shopee)'
  return 'var(--accent-primary)'
}
