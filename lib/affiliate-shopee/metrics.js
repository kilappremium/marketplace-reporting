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

export function evaluatePaid({
  gmv1,
  gmv2,
  totalContent,
  driveSales,
  rules = {
    gmv_performance: { operator: '>', threshold: 4_000_000 },
    productive_content: { operator: '>=', threshold: 60 },
    gmv_stability: { operator: '>=', threshold: 60 },
  },
}) {
  const totalGmv = Number(gmv1 || 0) + Number(gmv2 || 0)
  const growth = growthPct(gmv2, gmv1)
  const productive = ratio(driveSales, totalContent)
  const avgGmv = ratio(totalGmv, totalContent)
  const stability = gmvStabilityPct(gmv1, gmv2)
  const passGmv = passRule(totalGmv, rules.gmv_performance.operator, rules.gmv_performance.threshold)
  const passProd = passRule((productive || 0) * 100, rules.productive_content.operator, rules.productive_content.threshold)
  const passStab = passRule((stability || 0) * 100, rules.gmv_stability.operator, rules.gmv_stability.threshold)
  const totalPass = [passGmv, passProd, passStab].filter(Boolean).length
  return {
    total_gmv: totalGmv,
    growth_gmv_pct: typeof growth === 'number' ? growth * 100 : null,
    growth_label: growth === 'baru' ? 'baru' : null,
    productive_rate_pct: productive == null ? null : productive * 100,
    avg_gmv_per_content: avgGmv,
    gmv_stability_pct: stability == null ? null : stability * 100,
    pass_gmv: passGmv,
    pass_productive: passProd,
    pass_stability: passStab,
    total_pass: totalPass,
    final_status: finalStatusFromPass(totalPass),
  }
}
