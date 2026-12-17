import { getProvider } from '../../../lib/marketplace/service.js'
import { AMS_EXPORT_COLUMNS, exportFilename, fileDownload, normalizeExportRows, workbookBuffer } from '../../../lib/exportWorkbook.js'
import { requireDashboardUser } from '../../../lib/access/auth.js'
import { parseAffiliateImportPaste, parseAffiliateImportWorkbook } from '../../../lib/ams/affiliateImport.js'
import { mergeImportedAffiliateList } from '../../../lib/ams/archiveDb.js'
import { createSupabaseAdmin } from '../../../lib/supabaseServer.js'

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

export async function POST(request) {
  try {
    await requireDashboardUser()
    const form = await request.formData()
    const paste = String(form.get('paste') || '').trim()
    const month = String(form.get('month') || '').slice(0, 7)
    const orderType = String(form.get('orderType') || 'ConfirmedOrder') === 'PlacedOrder'
      ? 'PlacedOrder'
      : 'ConfirmedOrder'
    if (!/^\d{4}-\d{2}$/.test(month)) {
      throw Object.assign(new Error('Pilih bulan import dulu.'), { status: 400 })
    }
    const rows = paste
      ? parseAffiliateImportPaste(paste)
      : parseAffiliateImportWorkbook(Buffer.from(await fileBuffer(form.get('file'))))
    const supabase = createSupabaseAdmin()
    const merged = await mergeImportedAffiliateList(supabase, {
      month: `${month}-01`,
      orderType,
      list: rows,
    })
    return Response.json({
      ok: true,
      imported: rows.length,
      updated: merged.updated,
      inserted: merged.inserted,
      total: merged.total,
      month,
      summary: `${merged.updated} kreator ditimpa, ${merged.inserted} kreator baru. Total ${merged.total} baris.`,
    }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    return Response.json({ error: err.message }, { status: err.status || 400 })
  }
}

async function fileBuffer(file) {
  if (!file || typeof file.arrayBuffer !== 'function') {
    throw Object.assign(new Error('Tempel tabel AMS atau unggah file Excel/CSV.'), { status: 400 })
  }
  return Buffer.from(await file.arrayBuffer())
}
