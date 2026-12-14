import { requireGaransiUser } from '../../../lib/garansi/auth'
import {
  createSusi,
  exportSusiFile,
  importSusiExcel,
  listSusi,
  summarySusi,
  validateSusiFields,
} from '../../../lib/susi/service'

export const dynamic = 'force-dynamic'

function jsonError(err) {
  return Response.json({ error: err.message || 'Terjadi kesalahan.' }, { status: err.status || 500 })
}

export async function GET(request) {
  try {
    await requireGaransiUser()
    const { searchParams } = request.nextUrl
    if (searchParams.get('summary') === '1') {
      const summary = await summarySusi()
      return Response.json({ summary }, { headers: { 'Cache-Control': 'no-store' } })
    }
    const format = ['xlsx', 'csv', 'md'].includes(String(searchParams.get('export') || ''))
      ? searchParams.get('export')
      : ''
    const result = await listSusi({
      sheet: searchParams.get('sheet') || 'reach_out',
      q: searchParams.get('q') || '',
      status: searchParams.get('status') || '',
      periode: searchParams.get('periode') || '',
      page: format ? '1' : (searchParams.get('page') || '1'),
      export: Boolean(format),
    })
    if (format) return exportSusiFile(result, format)
    return Response.json(result, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    return jsonError(err)
  }
}

export async function POST(request) {
  try {
    const user = await requireGaransiUser()
    const body = await request.json()
    if (body?.action === 'import') {
      const result = await importSusiExcel({ force: Boolean(body.force), user })
      return Response.json({ ok: true, ...result }, { headers: { 'Cache-Control': 'no-store' } })
    }
    const fields = validateSusiFields(body.sheet, body)
    const row = await createSusi({ fields, user })
    return Response.json({ ok: true, row }, { status: 201, headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    return jsonError(err)
  }
}
