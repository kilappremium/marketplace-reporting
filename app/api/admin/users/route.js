import { createSupabaseAdmin } from '../../../../lib/supabaseServer'
import { publicUserRow, requireAdmin } from '../../../../lib/access/auth'
import { accessFromUser, isLockedAdminEmail } from '../../../../lib/access/admin'
import { dashboardRoleIds, roleOf } from '../../../../lib/access/roles'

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

export async function GET() {
  try {
    await requireAdmin()
    const admin = createSupabaseAdmin()
    const { data, error } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 })
    if (error) {
      const err = new Error('Gagal memuat daftar user.')
      err.status = 500
      throw err
    }
    const users = (data?.users || []).map((row) => withRoleLabel(publicUserRow(row)))
    users.sort((a, b) => String(a.email).localeCompare(String(b.email)))
    return Response.json({ users, roles: dashboardRoleIds().map((id) => roleOf(id)) }, {
      headers: { 'Cache-Control': 'no-store' },
    })
  } catch (err) {
    return jsonError(err)
  }
}

export async function POST(request) {
  try {
    await requireAdmin()
    const body = await request.json().catch(() => ({}))
    const email = String(body.email || '').trim().toLowerCase()
    const password = String(body.password || '')
    const name = String(body.name || '').trim()
    const role = String(body.role || '').trim().toLowerCase()

    if (!email || !email.includes('@')) {
      const err = new Error('Email tidak valid.')
      err.status = 400
      throw err
    }
    if (password.length < 8) {
      const err = new Error('Password awal minimal 8 karakter.')
      err.status = 400
      throw err
    }
    if (!dashboardRoleIds().includes(role)) {
      const err = new Error('Role tidak dikenali.')
      err.status = 400
      throw err
    }

    const admin = createSupabaseAdmin()
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: name, access_password: password },
      app_metadata: { dashboard_role: role },
    })
    if (error) {
      const duplicate = /already|registered|exists/i.test(error.message || '')
      const err = new Error(duplicate ? 'Email itu sudah punya akses.' : 'Gagal menambahkan user.')
      err.status = duplicate ? 409 : 400
      throw err
    }

    return Response.json({ ok: true, user: withRoleLabel(publicUserRow(data.user)) }, {
      status: 201,
      headers: { 'Cache-Control': 'no-store' },
    })
  } catch (err) {
    return jsonError(err)
  }
}

