import { readIconBuffer } from '../../../../lib/siteBranding'

export const dynamic = 'force-dynamic'

export async function GET() {
  const icon = await readIconBuffer()
  if (!icon) return new Response(null, { status: 404 })
  return new Response(icon.buffer, {
    headers: {
      'Content-Type': icon.type,
      'Cache-Control': 'no-store',
    },
  })
}
