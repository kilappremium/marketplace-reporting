import { fetchShopeeVideoCover } from '../../../lib/shopeeVideo.js'

export const dynamic = 'force-dynamic'

export async function GET(request) {
  const { searchParams } = new URL(request.url)
  const contentId = String(searchParams.get('content_id') || '').trim()
  const username = String(searchParams.get('username') || '').trim()
  if (!contentId) {
    return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } })
  }

  try {
    const cover = await fetchShopeeVideoCover({
      content_id: contentId,
      affiliate_username: username,
    })
    if (!cover) {
      return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } })
    }
    return new Response(null, {
      status: 302,
      headers: {
        Location: cover,
        'Cache-Control': 'public, max-age=86400',
      },
    })
  } catch {
    return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } })
  }
}
