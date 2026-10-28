import { getGaransiHistory } from '../../../../../lib/garansi/service'

export const dynamic = 'force-dynamic'

function jsonError(err) {
  const status = err.status || 500
  return Response.json({ error: err.message || 'Terjadi kesalahan.' }, { status })
}

export async function GET(_request, { params }) {
  try {
    const { id } = await params
    const result = await getGaransiHistory(id)
    if (!result.row && !result.events.length) {
      return Response.json({ error: 'Data garansi tidak ditemukan.' }, { status: 404 })
    }
    return Response.json(result, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    return jsonError(err)
  }
}
