import { readLogoBuffer } from '../../../../lib/siteBranding'

export const dynamic = 'force-dynamic'

export async function GET() {
  const logo = await readLogoBuffer()
  if (!logo) return new Response(null, { status: 404 })
  return new Response(logo.buffer, {
    headers: {
      'Content-Type': logo.type,
      'Cache-Control': 'no-store',
    },
  })
}
