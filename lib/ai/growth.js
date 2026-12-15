export function growthPct(current, previous) {
  const c = Number(current)
  const p = Number(previous)
  if (current == null || !Number.isFinite(c) || !Number.isFinite(p) || p === 0) return null
  return +(((c - p) / p) * 100).toFixed(1)
}

export function withGrowth({ current = {}, previous = {} } = {}) {
  const growth_pct = {}
  for (const key of Object.keys(current)) {
    if (key === 'days' || key === 'rows_found') continue
    growth_pct[key] = growthPct(current[key], previous?.[key])
  }
  return { current, previous, growth_pct }
}
