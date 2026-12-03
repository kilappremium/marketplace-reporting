export const PAID_CON_STATUSES = [
  'STRONG PAID CANDIDATE',
  'PAID CANDIDATE',
  'MONITOR',
  'NOT YET',
]

export const PAID_CON_LEVELS = [
  'Level 1 — Entry',
  'Level 2 — Developing',
  'Level 3 — Strong',
  'Level 4 — Top',
]

export const PAID_CON_OFFER_VIDEO = {
  'Level 1 — Entry': 'Rp50K–60K / SOW',
  'Level 2 — Developing': 'Rp60K–75K / SOW',
  'Level 3 — Strong': 'Rp75K–100K / SOW',
  'Level 4 — Top': 'Rp100K–150K / SOW',
}

export const PAID_CON_OFFER_LIVE = {
  'Level 1 — Entry': 'Rp75K–100K / session',
  'Level 2 — Developing': 'Rp100K–125K / session',
  'Level 3 — Strong': 'Rp125K–175K / session',
  'Level 4 — Top': 'Rp175K–250K / session',
}

export const PAID_CON_INDICATORS = [
  {
    indikator: '1. GMV Performance Status',
    benchmark: '> 4.000.000 -> PASS\n< 4.000.000 -> FAIL\n\n(perhitungan selama 2 bulan)',
  },
  {
    indikator: '2. Productive Content Sales',
    benchmark: '>= 60% -> PASS\n<= 60% -> FAIL',
  },
  {
    indikator: '3. GMV Stability Status',
    benchmark: '>= 60% -> PASS\n<= 60% -> FAIL',
  },
  {
    indikator: 'Total Pass',
    benchmark: 'Hasilnya akan menjadi:\n3 = Semua benchmark terpenuhi\n2 = Dua benchmark terpenuhi\n1 = Satu benchmark terpenuhi\n0 = Belum memenuhi',
  },
  {
    indikator: 'Final Status',
    benchmark: 'Untuk lolos ke paid collab, minimal 2 PASS harus terpenuhi\n\nHasilnya akan menjadi:\nTotal Pass 3 = Strong Paid Candidate\nTotal Pass 2 = Paid Candidate\nTotal Pass 1 = Monitor\nTotal Pass 0 = Not Yet',
  },
  {
    indikator: 'Rumus Target GMV Paid',
    benchmark: '1. Rumus hitung diambil 25% dari total budget (boleh berubah menyesuaikan)\n2. 25% - (komisi target plan yg kita kasih) = Hasil\n3. Rate card : Hasil = Target GMV yang perlu di achieve dalam satu kali kerja sama',
  },
  {
    indikator: 'Rumus Cost Paid',
    benchmark: '1. Hitung jumlah 10 video terakhir\n2. Rate card 1 video : Jumlah views 10 video terakhir x 1.000 -> Hasil\n3. Hasil merupakan cost per video yang seharusnya',
  },
]

export const PAID_CON_LEVEL_GUIDE = [
  {
    level: 'Level 1 — Entry',
    offer_sow: 'Rp50K–60K',
    reason: 'Menjadi baseline offer untuk creator dengan performance yang belum cukup kuat untuk mendapat rate lebih tinggi. Range ini mengikuti level bawah dari historical paid spend dan menjaga fixed cost tetap rendah saat masih tahap testing.',
  },
  {
    level: 'Level 2 — Developing',
    offer_sow: 'Rp60K–75K',
    reason: 'Diberikan untuk creator yang sudah menunjukkan potensi, tetapi performanya belum konsisten di seluruh indikator. Kenaikan dari baseline diberikan sebagai ruang apresiasi atas performance tanpa langsung masuk ke rate tinggi.',
  },
  {
    level: 'Level 3 — Strong',
    offer_sow: 'Rp75K–100K',
    reason: 'Untuk creator dengan performance yang lebih kuat dan lebih layak diprioritaskan untuk paid collaboration. Range mendekati upper range historical paid spend karena creator sudah memiliki bukti kontribusi yang lebih baik.',
  },
  {
    level: 'Level 4 — Top',
    offer_sow: 'Rp100K–150K',
    reason: 'Untuk creator dengan performance paling kuat berdasarkan benchmark. Range dibuat di atas historical baseline untuk memberi premium kepada proven performer, tetapi tetap dibatasi agar rate tidak terlalu jauh dari benchmark internal.',
  },
]

export const PAID_CON_BENCHMARK_NOTE = 'Penggunaan benchmark baseline range harga untuk Paid Affiliate ini dirumuskan berdasarkan historical pembayaran fee di periode sebelumnya. Jadi benchmark tidak dimulai dari angka asal, tetapi dari historical internal spending, kemudian disesuaikan berdasarkan performance creator.'

export const PAID_CON_NOTES_FORMULA = [
  'Growth GMV < 0 → Growth declining',
  'Growth GMV < 20% → Growth needs improvement',
  'Selain itu → Growth is strong',
  'GMV Stability < 50% → Low GMV stability',
  'GMV Stability < 70% → Moderate GMV stability',
  'Selain itu → Stable GMV',
  'Productive Rate < 40% → Low productive rate',
  'Productive Rate < 60% → Productive rate needs improvement',
  'Selain itu → Good productive rate',
]

export const PAID_CON_MONEY_KEYS = ['gmv_month_1', 'gmv_month_2', 'total_gmv', 'avg_gmv_content']
export const PAID_CON_PCT_KEYS = ['growth_gmv', 'gmv_stability_score', 'productive_rate']
export const PAID_CON_PASS_KEYS = ['gmv_performance', 'productive_content', 'gmv_stability']

export function parseAmount(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  let raw = String(value ?? '').replace(/rp/ig, '').replace(/%/g, '').trim()
  if (!raw) return 0
  if (/,/.test(raw) && /\./.test(raw)) {
    raw = raw.lastIndexOf(',') > raw.lastIndexOf('.')
      ? raw.replace(/\./g, '').replace(',', '.')
      : raw.replace(/,/g, '')
  } else if (/,\d{1,2}$/.test(raw)) {
    raw = raw.replace(',', '.')
  } else {
    raw = raw.replace(/,/g, '')
  }
  const n = Number(raw.replace(/[^0-9.-]/g, ''))
  return Number.isFinite(n) ? n : 0
}

function passFail(ok) {
  return ok ? 'PASS' : 'FAIL'
}

export function computePaidCon(input = {}) {
  const gmv1 = parseAmount(input.gmv_month_1)
  const gmv2 = parseAmount(input.gmv_month_2)
  const totalContent = parseAmount(input.total_content)
  const driveSales = parseAmount(input.drive_sales)
  const totalGmv = gmv1 + gmv2
  const growth = gmv1 ? (gmv2 - gmv1) / gmv1 : 0
  const peak = Math.max(gmv1, gmv2)
  const stability = peak ? Math.min(gmv1, gmv2) / peak : 0
  const productiveRate = totalContent ? driveSales / totalContent : 0
  const avgGmv = totalContent ? totalGmv / totalContent : 0
  const gmvPerformance = passFail(totalGmv >= 4000000)
  const productiveContent = passFail(productiveRate >= 0.6)
  const gmvStability = passFail(stability >= 0.6)
  const totalPass = [gmvPerformance, productiveContent, gmvStability]
    .filter((value) => value === 'PASS').length
  const status = totalPass === 3
    ? 'STRONG PAID CANDIDATE'
    : totalPass === 2
      ? 'PAID CANDIDATE'
      : totalPass === 1
        ? 'MONITOR'
        : 'NOT YET'
  const score = (growth >= 0.2 ? 2 : growth >= 0 ? 1 : 0)
    + (stability >= 0.7 ? 2 : stability >= 0.5 ? 1 : 0)
    + (productiveRate >= 0.6 ? 2 : productiveRate >= 0.4 ? 1 : 0)
  const benchmark_level = score >= 6
    ? 'Level 4 — Top'
    : score >= 4
      ? 'Level 3 — Strong'
      : score >= 2
        ? 'Level 2 — Developing'
        : 'Level 1 — Entry'
  const username = String(input.username || '').trim()
  // PAID CON col T: IF(B="","", IF(F<0, declining, IF(F<20%, needs improvement, strong))
  // & IF(G<50%, low, IF(G<70%, moderate, stable)) & IF(J<40%, low, IF(J<60%, needs improvement, good)))
  const notes = !username ? '' : [
    growth < 0 ? 'Growth declining' : growth < 0.2 ? 'Growth needs improvement' : 'Growth is strong',
    stability < 0.5 ? 'Low GMV stability' : stability < 0.7 ? 'Moderate GMV stability' : 'Stable GMV',
    productiveRate < 0.4 ? 'Low productive rate' : productiveRate < 0.6 ? 'Productive rate needs improvement' : 'Good productive rate',
  ].join(' · ')
  return {
    gmv_month_1: gmv1,
    gmv_month_2: gmv2,
    total_gmv: totalGmv,
    growth_gmv: growth,
    gmv_stability_score: stability,
    total_content: totalContent,
    drive_sales: driveSales,
    productive_rate: productiveRate,
    avg_gmv_content: avgGmv,
    gmv_performance: gmvPerformance,
    productive_content: productiveContent,
    gmv_stability: gmvStability,
    total_pass: totalPass,
    status,
    benchmark_level,
    offer_video: PAID_CON_OFFER_VIDEO[benchmark_level],
    offer_live: PAID_CON_OFFER_LIVE[benchmark_level],
    notes,
    notes_auto: notes,
  }
}

export function formatPaidConValue(key, value) {
  if (value == null || value === '') return '—'
  if (PAID_CON_MONEY_KEYS.includes(key)) {
    return `Rp ${Math.round(parseAmount(value)).toLocaleString('id-ID')}`
  }
  if (PAID_CON_PCT_KEYS.includes(key)) {
    const n = parseAmount(value)
    const pct = Math.abs(n) <= 1 ? n * 100 : n
    return `${pct.toFixed(2)}%`
  }
  if (typeof value === 'number') return new Intl.NumberFormat('id-ID').format(value)
  return String(value)
}
