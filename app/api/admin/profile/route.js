import { requireDashboardUser } from '../../../../lib/access/auth'
import { displayHandle } from '../../../../lib/access/profile'
import { readOwnProfile, saveOwnProfile } from '../../../../lib/access/saveProfile'

export const dynamic = 'force-dynamic'

function jsonError(err) {
  const status = err.status || 500
  return Response.json({ error: err.message || 'Terjadi kesalahan.' }, { status })
}

function row(user, profile) {
  return {
    ...profile,
    handle: displayHandle(user.email),
  }
}

export async function GET() {
  try {
    const { user } = await requireDashboardUser()
    const profile = await readOwnProfile(user)
    return Response.json(row(user, profile), {
      headers: { 'Cache-Control': 'no-store' },
    })
  } catch (err) {
    return jsonError(err)
  }
}

export async function PATCH(request) {
  try {
    const { user } = await requireDashboardUser()
    const body = await request.json().catch(() => ({}))
    const profile = await saveOwnProfile(user, body)
    return Response.json({ ok: true, ...row(user, profile) }, {
      headers: { 'Cache-Control': 'no-store' },
    })
  } catch (err) {
    return jsonError(err)
  }
}
