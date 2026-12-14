const store = new Map()

export function peekQuery(key) {
  return store.get(key)?.data
}

export function peekQueryMeta(key) {
  return store.get(key) || null
}

export function setQuery(key, data) {
  store.set(key, { at: Date.now(), data })
}

export function invalidateQueries(prefix = '') {
  for (const key of [...store.keys()]) {
    if (!prefix || String(key).startsWith(prefix)) store.delete(key)
  }
}

export function cachedQuery(key, loader, { force = false, ttl } = {}) {
  const hit = store.get(key)
  if (!force && hit?.promise) return hit.promise
  if (!force && ttl && hit?.data !== undefined && Date.now() - hit.at < ttl) {
    return Promise.resolve(hit.data)
  }

  const promise = Promise.resolve()
    .then(loader)
    .then((data) => {
      store.set(key, { at: Date.now(), data })
      return data
    })
    .catch((err) => {
      const current = store.get(key)
      if (current?.promise === promise) {
        store.set(key, { at: current.at || 0, data: current.data })
      }
      throw err
    })

  store.set(key, {
    at: hit?.at || 0,
    data: hit?.data,
    promise,
  })
  return promise
}

export async function cachedFetchJson(url, options = {}) {
  const timeout = Number(options.timeout) || 0
  return cachedQuery(`fetch:${url}`, async () => {
    try {
      const res = await fetch(url, timeout ? { signal: AbortSignal.timeout(timeout) } : undefined)
      const json = await res.json().catch(() => ({}))
      if (!res.ok && json?.error) throw new Error(json.error)
      if (!res.ok) throw new Error(`Gagal memuat data (${res.status})`)
      return json
    } catch (err) {
      const name = String(err?.name || '')
      if (name === 'TimeoutError' || name === 'AbortError' || /aborted|timeout/i.test(err?.message || '')) {
        throw new Error('Laporan Shopify terlalu lama. Muat ulang halaman beberapa detik lagi.')
      }
      throw err
    }
  }, options)
}
