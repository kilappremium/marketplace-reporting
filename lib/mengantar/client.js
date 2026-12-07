/**
 * Mengantar order client.
 *
 * Live source (same data as https://app.mengantar.com/tracking/search):
 *   GET {MENGANTAR_BASE_URL}/api/public/{MENGANTAR_API_KEY}/order
 * Docs: https://api-public.mengantar.com/docs/en/get-orders.md
 *
 * Env:
 *   MENGANTAR_API_KEY   required for live data (starts with API-)
 *   MENGANTAR_BASE_URL  optional, default https://api-public.mengantar.com
 *
 * Without a key, or if Mengantar returns 403 (key / IP whitelist) or a
 * network error, the client falls back to the local mock catalog.
 */

import { searchMockOrders } from './mock.js'

const DEFAULT_BASE = 'https://api-public.mengantar.com'
const FETCH_TIMEOUT_MS = 12000

export function getMengantarConfig() {
  const apiKey = String(process.env.MENGANTAR_API_KEY || '').trim()
  const baseUrl = String(process.env.MENGANTAR_BASE_URL || DEFAULT_BASE)
    .trim()
    .replace(/\/$/, '')

  return {
    apiKey,
    baseUrl,
    configured: Boolean(apiKey),
    trackingSearchUrl: 'https://app.mengantar.com/tracking/search',
    docsUrl: 'https://api-public.mengantar.com/docs/en/get-orders.md',
  }
}

function buildQuery(filters = {}) {
  const params = new URLSearchParams()
  const size = Math.min(100, Math.max(1, Number(filters.size) || 50))
  params.set('size', String(size))

  if (filters.page) params.set('page', String(filters.page))
  if (filters.cursor) params.set('cursor', String(filters.cursor))
  if (filters.tracking_id) params.set('tracking_id', String(filters.tracking_id).trim())
  if (filters.order_id) params.set('order_id', String(filters.order_id).trim())
  if (filters.keyword) params.set('keyword', String(filters.keyword).trim())
  if (filters.courier) params.set('courier', String(filters.courier).trim())
  if (filters.status) params.set('status', String(filters.status).trim())
  if (filters.cod) params.set('cod', String(filters.cod).trim())
  if (filters.batch) params.set('batch', String(filters.batch).trim())
  if (filters.startDate || filters.endDate) {
    params.set(
      'dateRange',
      JSON.stringify({
        startDate: filters.startDate || filters.endDate,
        endDate: filters.endDate || filters.startDate,
      }),
    )
  }
  return params
}

async function fetchLive(filters) {
  const { apiKey, baseUrl } = getMengantarConfig()
  const url = `${baseUrl}/api/public/${encodeURIComponent(apiKey)}/order?${buildQuery(filters)}`
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)

  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
      cache: 'no-store',
    })
    const json = await res.json().catch(() => ({}))

    if (!res.ok || json?.success === false) {
      const message =
        json?.message ||
        `Mengantar API ${res.status} ${res.statusText || ''}`.trim()
      const err = new Error(message)
      err.status = res.status
      throw err
    }

    return {
      success: true,
      data: Array.isArray(json.data) ? json.data : [],
      nextCursor: json.nextCursor || '',
      count: json.count,
    }
  } finally {
    clearTimeout(timer)
  }
}

function mockResult(filters, reason) {
  const result = searchMockOrders(filters)
  return {
    ...result,
    source: 'mock',
    live_error: reason || null,
  }
}

/**
 * Search / list orders. Always resolves: live first, mock as fallback.
 */
export async function searchMengantarOrders(filters = {}) {
  const config = getMengantarConfig()

  if (!config.configured) {
    return mockResult(
      filters,
      'MENGANTAR_API_KEY belum diatur. Dipakai data contoh (sama bentuknya dengan API publik Mengantar).',
    )
  }

  try {
    const live = await fetchLive(filters)
    return { ...live, source: 'live', live_error: null }
  } catch (err) {
    const reason =
      err.name === 'AbortError'
        ? 'Timeout menghubungi Mengantar API. Dipakai data contoh.'
        : `${err.message || 'Gagal memanggil Mengantar API'}. Dipakai data contoh.`
    return mockResult(filters, reason)
  }
}
