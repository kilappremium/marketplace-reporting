import { getProvider } from '../../../../lib/marketplace/service.js'

export const dynamic = 'force-dynamic'

export async function GET(request) {
  const { searchParams } = new URL(request.url)
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL || '').replace(/\/$/, '') || new URL(request.url).origin
  try {
    const result = await getProvider('shopify').callback({ searchParams })
    const dest = result.redirectTo || `${appUrl}/website-sales`
    const url = new URL(dest, appUrl)
    url.searchParams.set('shopify', 'connected')
    return Response.redirect(url.toString(), 302)
  } catch (err) {
    const url = new URL('/shopify-connect', appUrl)
    url.searchParams.set('error', err.message || 'Gagal menghubungkan Shopify.')
    return Response.redirect(url.toString(), 302)
  }
}
