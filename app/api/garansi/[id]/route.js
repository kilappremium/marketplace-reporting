import { requireGaransiActor, requireGaransiManager } from '../../../../lib/garansi/auth'
import {
  deleteGaransi,
  fileFromFormData,
  updateGaransi,
  validateGaransiFields,
  withActorAdmin,
} from '../../../../lib/garansi/service'

export const dynamic = 'force-dynamic'

function jsonError(err) {
  const status = err.status || 500
  return Response.json({ error: err.message || 'Terjadi kesalahan.' }, { status })
}

export async function PATCH(request, { params }) {
  try {
    const user = await requireGaransiActor()
    const { id } = await params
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
    }, { requireImage: false, allowFormerAdmins: true })
    const row = await updateGaransi({
      id,
      fields,
      file,
      user: withActorAdmin(user, fields.admin_proses),
    })
    return Response.json({ ok: true, row }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    return jsonError(err)
  }
}

export async function DELETE(_request, { params }) {
  try {
    const user = await requireGaransiManager()
    const { id } = await params
    await deleteGaransi(id, user)
    return Response.json({ ok: true })
  } catch (err) {
    return jsonError(err)
  }
}
