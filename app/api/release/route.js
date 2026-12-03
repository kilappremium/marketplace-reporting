import { readRelease, publicRelease } from '../../../lib/appRelease'

export const dynamic = 'force-dynamic'

export async function GET() {
  const release = await readRelease()
  return Response.json(publicRelease(release), {
    headers: { 'Cache-Control': 'no-store' },
  })
}
