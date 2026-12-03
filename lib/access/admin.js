import { GARANSI_MANAGER_EMAILS_DEFAULT } from '../garansi/constants'
import { dashboardRoleIds, roleOf } from './roles'

function normalizeEmail(value) {
  return String(value || '').trim().toLowerCase()
}

/** CS dan ecommerce manager tetap admin; role-nya tidak ikut penggantian jobdesk. */
const LOCKED_ADMIN_EMAILS = [
  'cskilappremium@gmail.com',
  'ecommercemanager17@gmail.com',
]

export function adminEmails() {
  const fromEnv = [
    ...String(process.env.DASHBOARD_ADMIN_EMAILS || '').split(','),
    ...String(process.env.GARANSI_MANAGER_EMAILS || '').split(','),
  ].map(normalizeEmail).filter(Boolean)
  const locked = LOCKED_ADMIN_EMAILS.map(normalizeEmail)
  const merged = [...new Set([...fromEnv, ...locked])]
  if (merged.length) return merged
  return GARANSI_MANAGER_EMAILS_DEFAULT.map(normalizeEmail)
}

export function isAdminEmail(email) {
  return adminEmails().includes(normalizeEmail(email))
}

export function isLockedAdminEmail(email) {
  return LOCKED_ADMIN_EMAILS.includes(normalizeEmail(email))
}

export function accessFromUser(user) {
  const stored = String(user?.app_metadata?.dashboard_role || '').trim().toLowerCase()
  const isAdmin = stored === 'admin' || isAdminEmail(user?.email)
  const role = isAdmin
    ? 'admin'
    : (dashboardRoleIds().includes(stored) ? stored : 'ecommerce')
  return {
    role,
    isAdmin,
    label: roleOf(role).label,
    jobdesk: roleOf(role).jobdesk,
  }
}
