import { getSessionUser } from '../garansi/auth'
import { createSupabaseAdmin } from '../supabaseServer'
import { accessFromUser } from './admin'

async function withFreshMetadata(user) {
  if (!user?.id) return user
  try {
    const admin = createSupabaseAdmin()
    const { data } = await admin.auth.admin.getUserById(user.id)
    if (!data?.user) return user
    return {
      ...user,
      email: data.user.email || user.email,
      app_metadata: {
        ...(user.app_metadata || {}),
        ...(data.user.app_metadata || {}),
      },
    }
  } catch {
    return user
  }
}

export async function requireDashboardUser() {
  const user = await getSessionUser()
  if (!user) {
    const err = new Error('Sesi tidak valid. Silakan masuk kembali.')
    err.status = 401
    throw err
  }
  const fresh = await withFreshMetadata(user)
  return { user: fresh, access: accessFromUser(fresh) }
}

export async function requireAdmin() {
  const { user, access } = await requireDashboardUser()
  if (!access.isAdmin) {
    const err = new Error('Hanya admin yang boleh mengelola akses user.')
    err.status = 403
    throw err
  }
  return { user, access }
}

export function publicUserRow(row) {
  const role = String(row?.app_metadata?.dashboard_role || 'ecommerce')
  const bannedUntil = row?.banned_until || null
  const bannedAt = bannedUntil && bannedUntil !== 'none' ? Date.parse(bannedUntil) : 0
  return {
    id: row.id,
    email: row.email || '',
    name: String(row?.user_metadata?.full_name || '').trim(),
    role,
    access_password: String(row?.user_metadata?.access_password || '').trim(),
    last_sign_in_at: row.last_sign_in_at || null,
    created_at: row.created_at || null,
    disabled: Number.isFinite(bannedAt) && bannedAt > Date.now(),
  }
}
