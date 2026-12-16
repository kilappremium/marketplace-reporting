import { requireAdmin } from '../../../../lib/access/auth'
import { publicBranding, readBranding, writeBranding } from '../../../../lib/siteBranding'

export const dynamic = 'force-dynamic'

function jsonError(err) {
  const status = err.status || 500
  return Response.json({ error: err.message || 'Terjadi kesalahan.' }, { status })
}

export async function GET() {
  try {
    await requireAdmin()
    const meta = await readBranding()
    return Response.json(publicBranding(meta), {
      headers: { 'Cache-Control': 'no-store' },
    })
  } catch (err) {
    return jsonError(err)
  }
}

export async function PATCH(request) {
  try {
    await requireAdmin()
    const body = await request.json().catch(() => ({}))
    const saved = await writeBranding({
      name: body.name,
      tagline: body.tagline,
      logo: typeof body.logo === 'string' && body.logo ? body.logo : undefined,
      clearLogo: Object.prototype.hasOwnProperty.call(body, 'logo') && !body.logo,
      icon: typeof body.icon === 'string' && body.icon ? body.icon : undefined,
      clearIcon: Object.prototype.hasOwnProperty.call(body, 'icon') && !body.icon,
    })
    return Response.json({ ok: true, ...publicBranding(saved) }, {
      headers: { 'Cache-Control': 'no-store' },
    })
  } catch (err) {
    return jsonError(err)
  }
}
