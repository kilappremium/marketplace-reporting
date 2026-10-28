/**
 * Shopee Video watch URLs need a 16-byte little-endian uint64 share id
 * (base64url), not the numeric AMS content_id.
 */

export function encodeShopeeVideoShareId(contentId) {
  let n
  try {
    n = BigInt(String(contentId || '').trim())
  } catch {
    return ''
  }
  if (n < 0n) return ''
  const bytes = new Uint8Array(16)
  for (let i = 0; i < 8; i += 1) {
    bytes[i] = Number(n & 0xffn)
    n >>= 8n
  }
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  const b64 = typeof btoa === 'function'
    ? btoa(binary)
    : Buffer.from(bytes).toString('base64')
  return b64.replace(/\+/g, '-').replace(/\//g, '_')
}

export function shopeeVideoWatchUrl(row = {}) {
  const contentId = row.content_id
  if (!contentId) return ''
  if (row.channel === 'LiveStreaming') {
    return `https://live.shopee.co.id/share?from=live&session=${contentId}`
  }
  const shareId = encodeShopeeVideoShareId(contentId)
  if (!shareId) return ''
  const user = String(row.affiliate_username || '').trim()
  if (user) {
    return `https://sv.shopee.co.id/web/@${encodeURIComponent(user)}/video/${shareId}`
  }
  return `https://sv.shopee.co.id/share-video/${shareId}`
}

const coverCache = new Map()
const coverInflight = new Map()
const COVER_TTL_MS = 12 * 60 * 60 * 1000
const COVER_CONCURRENCY = 4
let coverActive = 0
const coverWaiters = []

function acquireCoverSlot() {
  if (coverActive < COVER_CONCURRENCY) {
    coverActive += 1
    return Promise.resolve()
  }
  return new Promise((resolve) => coverWaiters.push(resolve))
}

function releaseCoverSlot() {
  const next = coverWaiters.shift()
  if (next) next()
  else coverActive -= 1
}

function extractShopeeVideoCover(html) {
  const nextMatch = String(html || '').match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)
  if (nextMatch) {
    try {
      const data = JSON.parse(nextMatch[1])
      const item = data?.props?.pageProps?.timelineVideo?.list?.[0]
      const cover = item?.content?.video?.cover
      if (cover) return String(cover)
      const watermark = item?.content?.video?.watermarkCoverUrl || ''
      if (watermark.startsWith('http')) return watermark
      if (watermark) return `https://down-tx-id.img.susercontent.com/${watermark}`
    } catch {
      // fall through to og:image
    }
  }
  const og = String(html || '').match(/property="og:image" content="([^"]+)"/)
  return og?.[1] || ''
}

export async function fetchShopeeVideoCover(row = {}) {
  const id = String(row.content_id || '').trim()
  if (!id) return ''
  const cached = coverCache.get(id)
  if (cached && Date.now() - cached.at < COVER_TTL_MS) return cached.url
  if (coverInflight.has(id)) return coverInflight.get(id)

  const pending = (async () => {
    await acquireCoverSlot()
    try {
      const watchUrl = shopeeVideoWatchUrl(row)
      if (!watchUrl || row.channel === 'LiveStreaming') return ''
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 7000)
      try {
        const res = await fetch(watchUrl, {
          headers: {
            Accept: 'text/html,application/xhtml+xml',
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          },
          signal: controller.signal,
        })
        const html = await res.text()
        const cover = extractShopeeVideoCover(html)
        coverCache.set(id, { url: cover, at: Date.now() })
        return cover
      } catch {
        return cached?.url || ''
      } finally {
        clearTimeout(timer)
      }
    } finally {
      releaseCoverSlot()
      coverInflight.delete(id)
    }
  })()

  coverInflight.set(id, pending)
  return pending
}
