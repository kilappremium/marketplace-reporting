import { GARANSI_GUEST_USER, GARANSI_MANAGER_EMAILS_DEFAULT } from './constants'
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

export async function requireGaransiActor() {
  const user = await getSessionUser()
  return user || GARANSI_GUEST_USER
}

function managerEmails() {
  const fromEnv = String(process.env.GARANSI_MANAGER_EMAILS || '')
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean)
  return fromEnv.length ? fromEnv : GARANSI_MANAGER_EMAILS_DEFAULT.map((email) => email.toLowerCase())
}

/**
 * Hanya akun utama (ecommerce manager) yang boleh hapus.
 * Admin lain dan pengunjung publik tetap bisa input/edit resi.
 */
export function canManageGaransi(user) {
  const email = String(user?.email || '').trim().toLowerCase()
  if (!email) return false
  return managerEmails().includes(email)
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
