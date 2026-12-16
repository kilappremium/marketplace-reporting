import 'server-only'

const PRICE = {
  'claude-haiku-5-5': [0.10, 0.50],
  'claude-sonnet-5-5': [2, 10],
  'claude-opus-5-5': [4, 20],
}

export function monthlyBudgetUsd() {
  const value = Number(process.env.AI_MONTHLY_BUDGET_USD ?? 30)
  return Number.isFinite(value) && value >= 0 ? value : 30
}

export function priceOf(model) {
  const key = Object.keys(PRICE).find((name) => String(model || '').startsWith(name))
  return PRICE[key ?? 'claude-opus-5-5']
}

export function spendUsd(rows) {
  return (rows || []).reduce((sum, row) => {
    const [inputPrice, outputPrice] = priceOf(row.model)
    return sum + (Number(row.i) * inputPrice + Number(row.o) * outputPrice) / 1e6
  }, 0)
}

export function utcMonthStartIso() {
  const now = new Date()
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString()
}
