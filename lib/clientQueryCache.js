const store = new Map()
const DEFAULT_TTL = 90_000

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

export function cachedQuery(key, loader, { ttl = DEFAULT_TTL, force = false } = {}) {
  const hit = store.get(key)
  const fresh = !force && hit?.data !== undefined && Date.now() - hit.at < ttl
  if (fresh) return Promise.resolve(hit.data)
  if (hit?.promise && !force) return hit.promise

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
  return cachedQuery(`fetch:${url}`, async () => {
    const res = await fetch(url)
    const json = await res.json()
    if (!res.ok && json?.error) throw new Error(json.error)
    return json
  }, options)
}
