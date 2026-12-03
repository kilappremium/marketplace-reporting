import { getProvider } from '../../../lib/marketplace/service.js'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const result = await getProvider('tiktok').listCreatorConversations({})
    return Response.json(result, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    return Response.json({ error: err.message }, { status: 400 })
  }
}
