export const SUSI_SHEETS = [
  { id: 'mcn', label: 'MCN', href: '/affiliate-shopee/partner?tipe=mcn', sub: 'Progress Deal, HOLD, Denied' },
  { id: 'reach_out', label: 'Reach Out', href: '/affiliate-shopee/pipeline/reach-out', sub: 'Status Reach dan Dealing' },
  { id: 'clipper', label: 'Clipper', href: '/affiliate-shopee/partner?tipe=clipper', sub: 'Status DEAL, HOLD, DENIED, NO REPLY' },
  { id: 'paid_con', label: 'Paid Consideration', href: '/affiliate-shopee/paid/evaluasi', sub: 'Monitor kreator dengan indikator GMV, productive content, dan stability' },
]

export const SUSI_PERIODS = [
  { value: '2026-08-01', label: 'Agustus 2026' },
  { value: '2026-09-01', label: 'September 2026' },
  { value: '2026-10-01', label: 'Oktober 2026' },
  { value: '2026-11-01', label: 'November 2026' },
  { value: '2026-12-01', label: 'Desember 2026' },
]

export const SUSI_STATUSES = {
  reach_out: ['Reach', 'Dealing'],
  clipper: ['DEAL', 'HOLD', 'DENIED', 'NO REPLY'],
  mcn: ['Deal', 'HOLD', 'Denied'],
  paid_con: ['STRONG PAID CANDIDATE', 'PAID CANDIDATE', 'MONITOR', 'NOT YET'],
}

export const SUSI_STATUS_TONE = {
  Reach: { background: '#DBEAFE', color: '#1D4ED8' },
  Dealing: { background: '#FFEDD5', color: '#9A3412' },
  Deal: { background: '#DCFCE7', color: '#166534' },
  DEAL: { background: '#DCFCE7', color: '#166534' },
  HOLD: { background: '#FEF3C7', color: '#92400E' },
  Denied: { background: '#FEE2E2', color: '#991B1B' },
  DENIED: { background: '#FEE2E2', color: '#991B1B' },
  'NO REPLY': { background: '#F3F4F6', color: '#374151' },
  'STRONG PAID CANDIDATE': { background: '#DCFCE7', color: '#166534' },
  'PAID CANDIDATE': { background: '#FFEDD5', color: '#9A3412' },
  MONITOR: { background: '#FEF3C7', color: '#92400E' },
  'NOT YET': { background: '#F3F4F6', color: '#374151' },
  PASS: { background: '#DCFCE7', color: '#166534' },
  FAIL: { background: '#FEE2E2', color: '#991B1B' },
  'Level 1 — Entry': { background: '#F3F4F6', color: '#374151' },
  'Level 2 — Developing': { background: '#DBEAFE', color: '#1D4ED8' },
  'Level 3 — Strong': { background: '#FFEDD5', color: '#9A3412' },
  'Level 4 — Top': { background: '#DCFCE7', color: '#166534' },
}

export const SUSI_PLATFORMS = [
  'Shopee',
  'TikTok',
  'Shopee, TikTok',
  'Shopee Video',
  'Shopee Live',
  'Facebook',
  'Facebook, Shopee Video',
  'Instagram Reels',
  'Threads',
  'Twitter',
  'YouTube Shorts',
  'Sosmed',
  'Sosial Media',
]

export const SUSI_PAID_BARTER = ['Barter', 'Paid']

export const SUSI_MCN_LINK_TITLES = {
  'list creator kilap premium official shop': 'https://docs.google.com/spreadsheets/d/1LJ1eFHYVbwu1ZM9gGL-MRsWVC3jIP_TdU0ydKm9Lal0/edit?usp=sharing',
  'spk kilap premium x accesstrade id': 'https://docs.google.com/document/d/1tNX_Dms0LKX1ls4Zw0PmhYkjpfEIlVOh/edit',
  'kilap premium x atid': 'https://docs.google.com/spreadsheets/d/1Pl0U32MHW4HWlHqTcRhqsVsT31lx7eLn465LOIh4fPU/edit?usp=sharing',
  'workingsheets kilap premium x nusantara mcn': 'https://docs.google.com/spreadsheets/d/1DChTn0tev9dIpP6Rs5zVWM317rawM8H6vb67vS5temc/edit?usp=sharing',
  'todasun x kilap premium 2026 jawaban': 'https://docs.google.com/spreadsheets/d/1xtVV7OxJOkPmvxd1AhuSpFkziR5qNXnv99PsY5m3BEQ/edit?usp=sharing',
  'todasun sp x kilap premium official shop 2026 jawaban': 'https://docs.google.com/spreadsheets/d/1AA4k3x4TvLCWc_tlGhK8aAjF7wAruwgJ83IFCAAfOOA/edit?usp=sharing',
  'kampoeng kreator x kilap premium official shop': 'https://docs.google.com/spreadsheets/d/1aS5MP6ctIyLLzrziHEkLFCggr0MueIzdRxNtGKKNv6E/edit?gid=515490666#gid=515490666',
  'kilap premium official shop': 'https://docs.google.com/spreadsheets/d/1hZK3nJ5BWOqzcamxZKydJfP5ixwIC9zZ20fyVDZ1Uxk/edit?usp=sharing',
  'kilap list': 'https://docs.google.com/spreadsheets/d/16PuiqrCVwkcqKM5wZrVzyio5mS0DYnw42mzWuNYFSwI/edit?gid=0#gid=0',
}

export const SUSI_FIELDS = {
  reach_out: [
    { key: 'periode', label: 'Periode', type: 'periode', required: true },
    { key: 'username', label: 'Username', type: 'text', required: true },
    { key: 'status', label: 'Status', type: 'status', required: true },
    { key: 'kontak', label: 'Kontak', type: 'text' },
    { key: 'tanggal', label: 'Tanggal', type: 'date' },
  ],
  mcn: [
    { key: 'mcn', label: 'MCN', type: 'text', required: true },
    { key: 'kontak_official', label: 'Kontak Official', type: 'textarea' },
    { key: 'pic', label: 'PIC', type: 'text' },
    { key: 'status', label: 'Progress', type: 'status', required: true },
    { key: 'platform', label: 'Platform', type: 'platform' },
    { key: 'paid_barter', label: 'Paid / Barter', type: 'paid_barter' },
    { key: 'date_deal', label: 'Date Deal', type: 'date' },
    { key: 'sku', label: 'SKU', type: 'text' },
    { key: 'link', label: 'Link', type: 'textarea' },
    { key: 'room_campaign', label: 'Room Campaign', type: 'textarea' },
    { key: 'notes', label: 'Notes', type: 'textarea' },
  ],
  clipper: [
    { key: 'agensi', label: 'Agensi / Komunitas', type: 'text', required: true },
    { key: 'pic', label: 'Kontak & PIC', type: 'textarea' },
    { key: 'pricelist', label: 'Pricelist', type: 'textarea' },
    { key: 'notes', label: 'Notes', type: 'textarea' },
    { key: 'status', label: 'Status', type: 'status', required: true },
  ],
  paid_con: [
    { key: 'username', label: 'Username', type: 'text', required: true },
    { key: 'month', label: 'Month', type: 'text', required: true },
    { key: 'gmv_month_1', label: 'GMV Month 1', type: 'number', required: true },
    { key: 'gmv_month_2', label: 'GMV Month 2', type: 'number', required: true },
    { key: 'total_content', label: 'Total Content', type: 'number' },
    { key: 'drive_sales', label: 'Drive Sales', type: 'number' },
    { key: 'total_gmv', label: 'Total GMV', type: 'computed' },
    { key: 'growth_gmv', label: 'Growth GMV', type: 'computed' },
    { key: 'gmv_stability_score', label: 'GMV Stability', type: 'computed' },
    { key: 'productive_rate', label: 'Productive Rate', type: 'computed' },
    { key: 'avg_gmv_content', label: 'Avg GMV / Content', type: 'computed' },
    { key: 'gmv_performance', label: 'GMV Performance', type: 'computed' },
    { key: 'productive_content', label: 'Productive Content', type: 'computed' },
    { key: 'gmv_stability', label: 'GMV Stability Status', type: 'computed' },
    { key: 'total_pass', label: 'Total Pass', type: 'computed' },
    { key: 'status', label: 'Final Status', type: 'computed' },
    { key: 'benchmark_level', label: 'Benchmark Level', type: 'computed' },
    { key: 'offer_video', label: 'Offer Range / Video', type: 'computed' },
    { key: 'offer_live', label: 'Offer Range / Live Ses', type: 'computed' },
    { key: 'notes', label: 'Notes', type: 'computed' },
  ],
}

export const SUSI_TABLE_COLUMNS = {
  reach_out: ['periode', 'username', 'status', 'kontak', 'tanggal'],
  mcn: ['mcn', 'status', 'platform', 'paid_barter', 'date_deal', 'sku', 'link', 'pic', 'notes'],
  clipper: ['agensi', 'status', 'pic', 'notes'],
  paid_con: [
    'username', 'month', 'gmv_month_1', 'gmv_month_2', 'total_gmv', 'growth_gmv',
    'gmv_stability_score', 'total_content', 'drive_sales', 'productive_rate',
    'avg_gmv_content', 'gmv_performance', 'productive_content', 'gmv_stability',
    'total_pass', 'status', 'benchmark_level', 'offer_video', 'offer_live', 'notes',
  ],
}

export const SUSI_PAGE_SIZE = 30

export function susiSheetById(id) {
  return SUSI_SHEETS.find((row) => row.id === id) || SUSI_SHEETS[0]
}

export function statusTone(status) {
  return SUSI_STATUS_TONE[status] || { background: '#FFF3ED', color: '#C2410C' }
}
