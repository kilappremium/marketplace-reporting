import { createSupabaseServer } from '../supabaseServer'

export async function getSessionUser() {
  const supabase = await createSupabaseServer()
  const { data, error } = await supabase.auth.getUser()
  if (error || !data?.user) return null
  return data.user
}

export async function requireGaransiUser() {
  const user = await getSessionUser()
  if (!user) {
    const err = new Error('Sesi tidak valid. Silakan masuk kembali.')
    err.status = 401
    throw err
  }
  return user
}

/**
 * Manager permission is not a dashboard role today.
 * Logged-in dashboard users may create and edit records (including resi).
 * Until a real role table exists, only emails listed in
 * GARANSI_MANAGER_EMAILS may delete. An empty list grants nobody delete.
 */
export function canManageGaransi(user) {
  const raw = process.env.GARANSI_MANAGER_EMAILS || ''
  const allowed = raw
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean)
  if (!allowed.length) return false
  const email = String(user?.email || '').trim().toLowerCase()
  if (!email) return false
  return allowed.includes(email)
}

export async function requireGaransiManager() {
  const user = await requireGaransiUser()
  if (!canManageGaransi(user)) {
    const err = new Error('Anda tidak memiliki izin untuk menghapus data garansi.')
    err.status = 403
    throw err
  }
  return user
}
