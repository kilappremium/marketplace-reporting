import { requireGaransiUser } from '../../../../lib/garansi/auth'
import { deleteSusi, updateSusi, validateSusiFields } from '../../../../lib/susi/service'

export const dynamic = 'force-dynamic'

function jsonError(err) {
  return Response.json({ error: err.message || 'Terjadi kesalahan.' }, { status: err.status || 500 })
}

export async function PATCH(request, { params }) {
  try {
    const user = await requireGaransiUser()
    const { id } = await params
    const body = await request.json()
    const fields = validateSusiFields(body.sheet, body)
    const row = await updateSusi({ id, fields, user })
    return Response.json({ ok: true, row }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    return jsonError(err)
  }
}

export async function DELETE(_request, { params }) {
  try {
    await requireGaransiUser()
    const { id } = await params
    await deleteSusi(id)
    return Response.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    return jsonError(err)
  }
}
