import { Pool } from 'pg'

let pool

export function affiliateDbUrl() {
  return String(process.env.AFFILIATE_DATABASE_URL || '').trim()
}

export function getAffiliatePool() {
  const url = affiliateDbUrl()
  if (!url) {
    const err = new Error('AFFILIATE_DATABASE_URL belum diset.')
    err.status = 500
    throw err
  }
  if (!pool) {
    pool = new Pool({
      connectionString: url,
      max: 8,
      idleTimeoutMillis: 20_000,
    })
  }
  return pool
}

export async function affQuery(text, params = []) {
  const result = await getAffiliatePool().query(text, params)
  return result
}

export async function affOne(text, params = []) {
  const result = await affQuery(text, params)
  return result.rows[0] || null
}

export async function affMany(text, params = []) {
  const result = await affQuery(text, params)
  return result.rows
}
