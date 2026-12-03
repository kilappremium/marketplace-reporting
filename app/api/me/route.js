import { requireDashboardUser } from '../../../lib/access/auth'
import { homePath } from '../../../lib/access/roles'
import { displayHandle } from '../../../lib/access/profile'
import { readOwnProfile, saveOwnProfile } from '../../../lib/access/saveProfile'

export const dynamic = 'force-dynamic'

function payload(user, access, profile) {
  return {
    role: access.role,
    label: access.label,
    jobdesk: access.jobdesk,
    isAdmin: access.isAdmin,
    home: homePath(access),
    handle: displayHandle(user.email),
    name: profile.name,
    avatar: profile.avatar,
    theme: profile.theme,
    accent: profile.accent,
  }
}

export async function GET() {
  try {
    const { user, access } = await requireDashboardUser()
    const profile = await readOwnProfile(user)
    return Response.json(payload(user, access, profile), {
      headers: { 'Cache-Control': 'no-store' },
    })
  } catch (err) {
    const status = err.status || 500
    return Response.json({ error: err.message || 'Terjadi kesalahan.' }, { status })
  }
}

export async function PATCH(request) {
  try {
    const { user, access } = await requireDashboardUser()
    const body = await request.json().catch(() => ({}))
    const profile = await saveOwnProfile(user, body)
    return Response.json({ ok: true, ...payload(user, access, profile) }, {
      headers: { 'Cache-Control': 'no-store' },
    })
  } catch (err) {
    const status = err.status || 500
    return Response.json({ error: err.message || 'Terjadi kesalahan.' }, { status })
  }
}
