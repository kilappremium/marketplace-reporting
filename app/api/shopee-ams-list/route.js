import { getProvider } from '../../../lib/marketplace/service.js'
import { AMS_EXPORT_COLUMNS, exportFilename, fileDownload, normalizeExportRows, workbookBuffer } from '../../../lib/exportWorkbook.js'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url)
    const format = ['xlsx', 'csv', 'md'].includes(String(searchParams.get('export') || ''))
      ? searchParams.get('export')
      : ''
    const type = searchParams.get('type') || 'product'
    const result = await getProvider('shopee').getAmsList({
      type,
      period: searchParams.get('period') || '7d',
      channel: searchParams.get('channel') || 'AllChannel',
      orderType: searchParams.get('orderType') || 'ConfirmedOrder',
      dateStart: searchParams.get('dateStart') || undefined,
      dateEnd: searchParams.get('dateEnd') || undefined,
      page: format ? 1 : (searchParams.get('page') || 1),
      search: searchParams.get('search') || '',
      verifiedStatus: searchParams.get('verifiedStatus') || undefined,
      orderStatus: searchParams.get('orderStatus') || undefined,
      allPages: Boolean(format),
      dailyRows: Boolean(format) && type !== 'commission',
    })
    if (format) {
      const columns = AMS_EXPORT_COLUMNS[type] || AMS_EXPORT_COLUMNS.product
      const buffer = workbookBuffer({
        sheetName: result.type || type,
        columns,
        rows: normalizeExportRows(type, result.list || []),
        format,
      })
      return fileDownload(buffer, exportFilename(`ams-${type}`, format), format)
    }
    return Response.json(result, {
      headers: { 'Cache-Control': 'no-store' },
    })
  } catch (err) {
    return Response.json({ error: err.message }, { status: 400 })
  }
}
