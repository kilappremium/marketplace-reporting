import { requireGaransiUser } from '../../../lib/garansi/auth'
import {
  importSocialContent,
  listSocialContent,
  socialContentTemplate,
} from '../../../lib/ams/socialContent'
import { AMS_EXPORT_COLUMNS, exportFilename, fileDownload, workbookBuffer } from '../../../lib/exportWorkbook'

export const dynamic = 'force-dynamic'
export const maxDuration = 120

function jsonError(err) {
  return Response.json({ error: err.message || 'Terjadi kesalahan.' }, { status: err.status || 500 })
}

export async function GET(request) {
  try {
    await requireGaransiUser()
    const { searchParams } = request.nextUrl
    if (searchParams.get('template') === '1') {
      const buffer = socialContentTemplate()
      return new Response(new Uint8Array(buffer), {
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': 'attachment; filename="template-performa-konten-sosmed.xlsx"',
          'Cache-Control': 'no-store',
        },
      })
    }
    const format = ['xlsx', 'csv', 'md'].includes(String(searchParams.get('export') || ''))
      ? searchParams.get('export')
      : ''
    const result = await listSocialContent({
      channel: searchParams.get('channel') || '',
      period: searchParams.get('period') || '7d',
      dateStart: searchParams.get('dateStart') || '',
      dateEnd: searchParams.get('dateEnd') || '',
      search: searchParams.get('search') || '',
      page: format ? '1' : (searchParams.get('page') || '1'),
      export: Boolean(format),
    })
    if (format) {
      const channel = result.channel || 'sosmed'
      const buffer = workbookBuffer({
        sheetName: channel,
        columns: AMS_EXPORT_COLUMNS.content,
        rows: result.list,
        format,
      })
      return fileDownload(buffer, exportFilename(`ams-konten-${channel.toLowerCase()}`, format), format)
    }
    return Response.json(result, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    return jsonError(err)
  }
}

export async function POST(request) {
  try {
    const user = await requireGaransiUser()
    const form = await request.formData()
    const paste = String(form.get('paste') || '').trim()
    const channel = String(form.get('channel') || '')
    if (paste) {
      const result = await importSocialContent({ paste, channel, user })
      return Response.json({ ok: true, ...result }, { headers: { 'Cache-Control': 'no-store' } })
    }
    const file = form.get('file')
    if (!file || typeof file.arrayBuffer !== 'function') {
      throw Object.assign(new Error('Tempel tabel AMS atau unggah file Excel/CSV.'), { status: 400 })
    }
    const buffer = Buffer.from(await file.arrayBuffer())
    const result = await importSocialContent({
      buffer,
      channel,
      user,
    })
    return Response.json({ ok: true, ...result }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    return jsonError(err)
  }
}
