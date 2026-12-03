import { createSupabaseAdmin } from '../supabaseServer'
import { applyProfileBody, profileFromMetadata } from './profile'

export async function readOwnProfile(user) {
  try {
    const admin = createSupabaseAdmin()
    const { data } = await admin.auth.admin.getUserById(user.id)
    if (data?.user) return profileFromMetadata(data.user.user_metadata)
  } catch {}
  return profileFromMetadata(user.user_metadata)
}

export async function saveOwnProfile(user, body) {
  const admin = createSupabaseAdmin()
  let sourceMeta = user.user_metadata
  try {
    const { data: fresh } = await admin.auth.admin.getUserById(user.id)
    if (fresh?.user?.user_metadata) sourceMeta = fresh.user.user_metadata
  } catch {}
  const patchMeta = applyProfileBody(sourceMeta, body)
  const { data, error } = await admin.auth.admin.updateUserById(user.id, {
    user_metadata: patchMeta,
  })
  if (error) {
    const err = new Error('Gagal menyimpan profil. Coba lagi.')
    err.status = 400
    throw err
  }
  return profileFromMetadata(data?.user?.user_metadata || patchMeta)
}
