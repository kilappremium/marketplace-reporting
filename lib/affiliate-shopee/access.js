import { requireDashboardUser } from '../access/auth'
import { canAccessPath } from '../access/roles'

export function isAffiliateAdmin(access) {
  return Boolean(access?.isAdmin || access?.role === 'admin')
}

export function isAffiliateTeam(access) {
  if (!access) return false
  if (isAffiliateAdmin(access)) return true
  return ['affiliate', 'ecommerce'].includes(access.role)
}

export function maskSecret(value) {
  const text = String(value || '').trim()
  if (!text) return ''
  if (text.length <= 4) return '****'
  return `${text.slice(0, 4)}${'*'.repeat(Math.min(6, text.length - 4))}${text.slice(-3)}`
}

export async function requireAffiliateUser() {
  const { user, access } = await requireDashboardUser()
  if (!canAccessPath(access, '/affiliate-shopee')) {
    const err = new Error('Tidak punya akses ke tracker affiliate Shopee.')
    err.status = 403
    throw err
  }
  return { user, access, isAdmin: isAffiliateAdmin(access) }
}

export function actorOf(user) {
  return String(user?.email || user?.id || '').trim()
}
