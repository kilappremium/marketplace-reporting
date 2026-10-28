import { canManageGaransi, getSessionUser, requireGaransiActor } from '../../../lib/garansi/auth'
import {
  createGaransi,
  fileFromFormData,
  listGaransi,
  validateGaransiFields,
  withActorAdmin,
} from '../../../lib/garansi/service'

export const dynamic = 'force-dynamic'

function jsonError(err) {
  const status = err.status || 500
  return Response.json({ error: err.message || 'Terjadi kesalahan.' }, { status })
}

export async function GET(request) {
  try {
    const user = await getSessionUser()
    const { searchParams } = request.nextUrl
    const result = await listGaransi({
      q: searchParams.get('q') || '',
      admin: searchParams.get('admin') || '',
      platform: searchParams.get('platform') || '',
      kategori: searchParams.get('kategori') || '',
      resi: searchParams.get('resi') || '',
      start: searchParams.get('start') || '',
      end: searchParams.get('end') || '',
      page: searchParams.get('page') || '1',
    })
    return Response.json({
      ...result,
      canManage: canManageGaransi(user),
      guest: !user,
    }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    return jsonError(err)
  }
}

export async function POST(request) {
  try {
    const user = await requireGaransiActor()
    const formData = await request.formData()
    const file = await fileFromFormData(formData)
    const fields = validateGaransiFields({
      tanggal_proses: formData.get('tanggal_proses'),
      admin_proses: formData.get('admin_proses'),
      platform: formData.get('platform'),
      kategori_garansi: formData.get('kategori_garansi'),
      username: formData.get('username'),
      nama_penerima: formData.get('nama_penerima'),
      resi_garansi: formData.get('resi_garansi'),
      catatan: formData.get('catatan'),
      file,
    }, { requireImage: true })
    const row = await createGaransi({
      fields,
      file,
      user: withActorAdmin(user, fields.admin_proses),
    })
    return Response.json({ ok: true, row }, {
      status: 201,
      headers: { 'Cache-Control': 'no-store' },
    })
  } catch (err) {
    return jsonError(err)
  }
}
