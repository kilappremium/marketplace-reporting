export const ANALYSIS_ROLES = {
  website: {
    preset: 'admin-web-crm',
    label: 'Admin Web & CRM',
    title: 'Analisis website',
    samples: ['Kenapa omzet berubah?', 'Kanal mana yang harus didorong?', 'Ringkas 5 bullet untuk atasan'],
  },
  'marketplace-shopee': {
    preset: 'marketplace-officer',
    label: 'Marketplace Officer',
    title: 'Analisis marketplace Shopee',
    samples: ['Kenapa GMV toko berubah?', 'Cancel rate sudah wajar?', 'Produk atau traffic yang lemah?'],
  },
  'marketplace-tiktok': {
    preset: 'marketplace-officer',
    label: 'Marketplace Officer',
    title: 'Analisis marketplace TikTok Shop',
    samples: ['Kenapa GMV toko berubah?', 'CR toko sehat?', 'Iklan vs organik bagaimana?'],
  },
  'ads-shopee': {
    preset: 'performance-marketer',
    label: 'Performance Marketer',
    title: 'Analisis iklan Shopee',
    samples: ['Kenapa ROI turun?', 'Campaign mana yang boros?', 'Ringkas efisiensi vs periode lalu'],
  },
  'ads-tiktok': {
    preset: 'performance-marketer',
    label: 'Performance Marketer',
    title: 'Analisis iklan TikTok',
    samples: ['Bagaimana efisiensi GMV Max?', 'CPA sudah wajar?', 'Budget mana yang harus digeser?'],
  },
  'ads-meta': {
    preset: 'performance-marketer',
    label: 'Performance Marketer',
    title: 'Analisis iklan Meta',
    samples: ['ROAS website bagaimana?', 'Funnel ATC ke checkout lemah di mana?', 'CPA vs periode lalu'],
  },
  'affiliate-shopee': {
    preset: 'affiliate-officer',
    label: 'Affiliate Officer (Shopee)',
    title: 'Analisis affiliate Shopee',
    samples: ['Channel affiliate mana yang efisien?', 'Komisi sebanding penjualan?', 'Fokus 7 hari ke depan'],
  },
  'affiliate-tiktok': {
    preset: 'affiliate-officer',
    label: 'Affiliate Officer (TikTok Shop)',
    title: 'Analisis affiliate TikTok',
    samples: ['Kreator mana yang paling GMV?', 'Video atau LIVE yang lebih kuat?', 'Refund terlalu tinggi?'],
  },
  'livestream-shopee': {
    preset: 'lead-host-live',
    label: 'CO-Host Live',
    title: 'Analisis live Shopee',
    samples: ['Host mana yang paling efisien per jam?', 'Shift mana yang paling GMV?', 'Jadwal minggu depan'],
  },
  'livestream-tiktok': {
    preset: 'lead-host-live',
    label: 'CO-Host Live',
    title: 'Analisis live TikTok',
    samples: ['Host mana yang paling efisien per jam?', 'GMV per jam turun kenapa?', 'Sesi terburuk perlu dicek?'],
  },
}

export function resolveAnalysisRole(value) {
  const key = String(value || 'website').toLowerCase()
  if (ANALYSIS_ROLES[key]) return key
  if (key === 'marketplace') return 'marketplace-shopee'
  if (key === 'ads') return 'ads-shopee'
  if (key === 'affiliate') return 'affiliate-shopee'
  if (key === 'livestream') return 'livestream-shopee'
  return 'website'
}
