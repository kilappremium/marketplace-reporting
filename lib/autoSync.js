import { invalidateQueries } from './clientQueryCache'

const jobs = new Map()

function wibToday() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' })
}

function previousMonthStart(iso) {
  const [year, month] = String(iso).split('-').map(Number)
  const previous = new Date(Date.UTC(year, month - 2, 1))
  return `${previous.getUTCFullYear()}-${String(previous.getUTCMonth() + 1).padStart(2, '0')}-01`
}

async function postJson(url, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body || {}),
    signal: AbortSignal.timeout(180000),
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok || json.error) throw new Error(json.error || 'Gagal sinkron')
  return json
}

export function runAutoSync(key, task, { force = false } = {}) {
  if (!force && jobs.has(key)) return jobs.get(key)
  if (force) jobs.delete(key)
  const pending = Promise.resolve()
    .then(task)
    .then((result) => {
      invalidateQueries()
      return result
    })
    .catch((error) => {
      jobs.delete(key)
      throw error
    })
  jobs.set(key, pending)
  return pending
}

export function syncShopifySales() {
  const dateEnd = wibToday()
  return runAutoSync('shopify-sales', () => postJson('/api/marketplace/sync', {
    provider: 'shopify',
    dateStart: previousMonthStart(dateEnd),
    dateEnd,
  }))
}

export function syncLivestreamForm({ force = false } = {}) {
  return runAutoSync('livestream-form', () => postJson('/api/livestream/google-form-sync', {}), { force })
}
