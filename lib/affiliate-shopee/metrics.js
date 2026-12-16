export const DEFAULT_PAID_SETTINGS = {
  pass_gmv_min: 4_000_000,
  pass_productive_min: 0.60,
  pass_stability_min: 0.60,
  score_growth_high: 0.20,
  score_growth_low: 0.00,
  score_stability_high: 0.70,
  score_stability_low: 0.50,
  score_productive_high: 0.60,
  score_productive_low: 0.40,
  level4_min_score: 6,
  level3_min_score: 4,
  level2_min_score: 2,
}

export function ratio(num, den) {
  const a = Number(num) || 0
  const b = Number(den) || 0
  if (!b) return null
  return a / b
}

export function aov(gmv, pesanan) {
  return ratio(gmv, pesanan)
}

export function cvr(pesanan, klik) {
  return ratio(pesanan, klik)
}

export function roiAffiliate(gmv, komisi) {
  return ratio(gmv, komisi)
}

export function komisiPct(komisi, gmv) {
  return ratio(komisi, gmv)
}

export function netProfitProduct(gmv, marginPct, komisi) {
  if (marginPct == null || marginPct === '') return null
  return Number(gmv || 0) * (Number(marginPct) / 100) - Number(komisi || 0)
}

export function biayaAffiliateTotal({ komisi = 0, spending = 0, sampleHpp = 0, sampleOngkir = 0 } = {}) {
  return Number(komisi || 0) + Number(spending || 0) + Number(sampleHpp || 0) + Number(sampleOngkir || 0)
}

export function netProfitAffiliate({ productNet = 0, spending = 0, sampleHpp = 0, sampleOngkir = 0 } = {}) {
  return Number(productNet || 0) - Number(spending || 0) - Number(sampleHpp || 0) - Number(sampleOngkir || 0)
}

export function growthPct(current, previous) {
  const now = Number(current) || 0
  const prev = Number(previous)
  if (!prev) return prev === 0 ? 'baru' : null
  return (now - prev) / prev
}

export function gmvStabilityPct(month1, month2) {
  const a = Number(month1) || 0
  const b = Number(month2) || 0
  const max = Math.max(a, b)
  if (!max) return null
  return Math.min(a, b) / max
}

export function passRule(value, operator, threshold) {
  const n = Number(value)
  const t = Number(threshold)
  if (!Number.isFinite(n) || !Number.isFinite(t)) return false
  if (operator === '>') return n > t
  if (operator === '>=') return n >= t
  if (operator === '<') return n < t
  if (operator === '<=') return n <= t
  return false
}

export function finalStatusFromPass(totalPass, map = {
  0: 'Not Yet',
  1: 'Monitor',
  2: 'Paid Candidate',
  3: 'Strong Paid Candidate',
}) {
  return map[Number(totalPass)] || 'Not Yet'
}

function scoreBand(value, high, low) {
  if (value >= high) return 2
  if (value >= low) return 1
  return 0
}

export function paidNotes({ growth, stability, productive }) {
  const growthNote = growth < 0
    ? 'Growth declining'
    : growth < 0.20
      ? 'Growth needs improvement'
      : 'Growth is strong'
  const stabilityNote = stability < 0.50
    ? 'Low GMV stability'
    : stability < 0.70
      ? 'Moderate GMV stability'
      : 'Stable GMV'
  const productiveNote = productive < 0.40
    ? 'Low productive rate'
    : productive < 0.60
      ? 'Productive rate needs improvement'
      : 'Good productive rate'
  return `${growthNote} · ${stabilityNote} · ${productiveNote}`
}

export function levelFromScore(score, settings = DEFAULT_PAID_SETTINGS) {
  if (score >= Number(settings.level4_min_score)) return 4
  if (score >= Number(settings.level3_min_score)) return 3
  if (score >= Number(settings.level2_min_score)) return 2
  return 1
}

export function evaluatePaid({
  gmv1,
  gmv2,
  totalContent,
  driveSales,
  settings = DEFAULT_PAID_SETTINGS,
  levels = [],
  rules,
}) {
  const b1 = Number(gmv1) || 0
  const b2 = Number(gmv2) || 0
  const totalGmv = b1 + b2
  const growth = b1 ? (b2 - b1) / b1 : 0
  const maxGmv = Math.max(b1, b2)
  const stability = maxGmv ? Math.min(b1, b2) / maxGmv : 0
  const content = Number(totalContent) || 0
  const productive = content ? (Number(driveSales) || 0) / content : 0
  const avgGmv = content ? totalGmv / content : null

  const passGmvMin = rules?.gmv_performance
    ? rules.gmv_performance.threshold
    : Number(settings.pass_gmv_min)
  const passGmvOp = rules?.gmv_performance?.operator || '>='
  const passProdMin = rules?.productive_content
    ? Number(rules.productive_content.threshold) / (rules.productive_content.threshold > 1 ? 100 : 1)
    : Number(settings.pass_productive_min)
  const passStabMin = rules?.gmv_stability
    ? Number(rules.gmv_stability.threshold) / (rules.gmv_stability.threshold > 1 ? 100 : 1)
    : Number(settings.pass_stability_min)

  const passGmv = passRule(totalGmv, passGmvOp, passGmvMin)
  const passProd = productive >= passProdMin
  const passStab = stability >= passStabMin
  const totalPass = [passGmv, passProd, passStab].filter(Boolean).length
  const score =
    scoreBand(growth, Number(settings.score_growth_high), Number(settings.score_growth_low))
    + scoreBand(stability, Number(settings.score_stability_high), Number(settings.score_stability_low))
    + scoreBand(productive, Number(settings.score_productive_high), Number(settings.score_productive_low))
  const level = levelFromScore(score, settings)
  const offer = levels.find((item) => Number(item.level) === level) || null

  return {
    total_gmv: totalGmv,
    growth,
    stability,
    productive_rate: productive,
    growth_gmv_pct: growth * 100,
    productive_rate_pct: productive * 100,
    gmv_stability_pct: stability * 100,
    avg_gmv_per_content: avgGmv,
    pass_gmv: passGmv,
    pass_productive: passProd,
    pass_stability: passStab,
    total_pass: totalPass,
    final_status: finalStatusFromPass(totalPass),
    score,
    level,
    offer_range_video: offer
      ? `${Number(offer.offer_video_min || offer.offer_min || 0).toLocaleString('id-ID')}–${Number(offer.offer_video_max || offer.offer_max || 0).toLocaleString('id-ID')}`
      : '',
    offer_range_live: offer
      ? `${Number(offer.offer_live_min || 0).toLocaleString('id-ID')}–${Number(offer.offer_live_max || 0).toLocaleString('id-ID')}`
      : '',
    notes: paidNotes({ growth, stability, productive }),
  }
}
