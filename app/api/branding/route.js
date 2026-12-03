import { publicBranding, readBranding } from '../../../lib/siteBranding'

export const dynamic = 'force-dynamic'

export async function GET() {
  const meta = await readBranding()
  return Response.json(publicBranding(meta), {
    headers: { 'Cache-Control': 'no-store' },
  })
}
