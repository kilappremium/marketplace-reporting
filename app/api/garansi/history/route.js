import { listGaransiHistory } from '../../../../lib/garansi/service'

export const dynamic = 'force-dynamic'

function jsonError(err) {
  const status = err.status || 500
  return Response.json({ error: err.message || 'Terjadi kesalahan.' }, { status })
}

export async function GET(request) {
  try {
    const { searchParams } = request.nextUrl
    const result = await listGaransiHistory({
      q: searchParams.get('q') || '',
      admin: searchParams.get('admin') || '',
      action: searchParams.get('action') || '',
      recordId: searchParams.get('id') || '',
      page: searchParams.get('page') || '1',
    })
    return Response.json(result, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    return jsonError(err)
  }
}
