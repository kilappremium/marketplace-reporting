import { createSupabaseAdmin } from '../../../../../lib/supabaseServer'
import { publicUserRow, requireAdmin } from '../../../../../lib/access/auth'
import { accessFromUser, isAdminEmail, isLockedAdminEmail } from '../../../../../lib/access/admin'
import { dashboardRoleIds, roleOf } from '../../../../../lib/access/roles'

export const dynamic = 'force-dynamic'

function jsonError(err) {
  const status = err.status || 500
  return Response.json({ error: err.message || 'Terjadi kesalahan.' }, { status })
}

function withRoleLabel(row) {
  const access = accessFromUser({
    email: row.email,
    app_metadata: { dashboard_role: row.role },
  })
  return {
    ...row,
    role: access.role,
    role_label: roleOf(access.role).label,
    jobdesk: roleOf(access.role).jobdesk,
    is_admin: access.isAdmin,
    role_locked: isLockedAdminEmail(row.email),
  }
}

async function countAdmins(admin, exceptId = '') {
  const { data } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 })
  return (data?.users || []).filter((row) => {
    if (exceptId && row.id === exceptId) return false
    if (row.banned_until && new Date(row.banned_until).getTime() > Date.now()) return false
    return accessFromUser(row).isAdmin
  }).length
}

export async function PATCH(request, { params }) {
  try {
    const { user: actor } = await requireAdmin()
    const { id } = await params
    if (!id) {
      const err = new Error('User tidak ditemukan.')
      err.status = 404
      throw err
    }

    const body = await request.json().catch(() => ({}))
    const admin = createSupabaseAdmin()
    const existing = await admin.auth.admin.getUserById(id)
    if (existing.error || !existing.data?.user) {
      const err = new Error('User tidak ditemukan.')
      err.status = 404
      throw err
    }

    const current = existing.data.user
    const patch = {}
    const nextRole = body.role != null ? String(body.role).trim().toLowerCase() : null
    const nextName = body.name != null ? String(body.name).trim() : null
    const nextPassword = body.password != null ? String(body.password) : null
    const nextDisabled = typeof body.disabled === 'boolean' ? body.disabled : null

    if (nextRole) {
      if (isLockedAdminEmail(current.email) && nextRole !== 'admin') {
        const err = new Error('Role akun CS / ecommerce manager tidak bisa diubah.')
        err.status = 400
        throw err
      }
      if (!dashboardRoleIds().includes(nextRole)) {
        const err = new Error('Role tidak dikenali.')
        err.status = 400
        throw err
      }
      const staysAdmin = nextRole === 'admin' || isAdminEmail(current.email)
      if (accessFromUser(current).isAdmin && !staysAdmin) {
        const remaining = await countAdmins(admin, id)
        if (remaining < 1) {
          const err = new Error('Tidak bisa menurunkan admin terakhir.')
          err.status = 400
          throw err
        }
      }
      patch.app_metadata = {
        ...(current.app_metadata || {}),
        dashboard_role: nextRole,
      }
    }

    if (nextName != null) {
      patch.user_metadata = {
        ...(current.user_metadata || {}),
        full_name: nextName,
      }
    }

    if (nextPassword != null) {
      if (nextPassword.length < 8) {
        const err = new Error('Password minimal 8 karakter.')
        err.status = 400
        throw err
      }
      patch.password = nextPassword
      patch.user_metadata = {
        ...(current.user_metadata || {}),
        ...(patch.user_metadata || {}),
        access_password: nextPassword,
      }
    }

    if (nextDisabled === true) {
      if (current.id === actor.id) {
        const err = new Error('Tidak bisa menonaktifkan akun sendiri.')
        err.status = 400
        throw err
      }
      if (accessFromUser(current).isAdmin) {
        const remaining = await countAdmins(admin, id)
        if (remaining < 1) {
          const err = new Error('Tidak bisa menonaktifkan admin terakhir.')
          err.status = 400
          throw err
        }
      }
      patch.ban_duration = '876000h'
    } else if (nextDisabled === false) {
      patch.ban_duration = 'none'
    }

    const { data, error } = await admin.auth.admin.updateUserById(id, patch)
    if (error) {
      const err = new Error('Gagal memperbarui user.')
      err.status = 400
      throw err
    }

    return Response.json({ ok: true, user: withRoleLabel(publicUserRow(data.user)) }, {
      headers: { 'Cache-Control': 'no-store' },
    })
  } catch (err) {
    return jsonError(err)
  }
}
