import { actorOf, requireAffiliateUser } from '../../../../lib/affiliate-shopee/access'
import { parseAmsPaste, parseCount, parseDateId, parseMoney } from '../../../../lib/affiliate-shopee/parse'
import { mapAmsHeader, mapAmsRow } from '../../../../lib/affiliate-shopee/ams-import-map'
import { fetchShopApiDaily, upsertAmsShopDay } from '../../../../lib/affiliate-shopee/shop-api'
import * as xlsx from 'xlsx'

export const dynamic = 'force-dynamic'

function jsonError(err) {
  return Response.json({ error: err.message || 'Terjadi kesalahan.' }, { status: err.status || 500 })
}

function numField(value) {
  if (value == null || value === '') return 0
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0
  return parseMoney(value) ?? parseCount(value) ?? 0
}

function normalizeAmsInput(row) {
  const mapped = mapAmsRow(row)
  const tanggal = parseDateId(mapped.tanggal || row.tanggal)
  return {
    tanggal,
    gmv: numField(mapped.gmv ?? row.gmv ?? row.sales),
    items_sold: numField(mapped.items_sold ?? row.items_sold ?? row.items),
    conv_rate: numField(mapped.conv_rate ?? row.conv_rate ?? row.orders ?? row.pesanan),
    impresi: numField(mapped.impresi ?? row.impresi ?? row.clicks ?? row.klik),
    komisi_shopee: numField(mapped.komisi_shopee ?? row.komisi_shopee ?? row.commission ?? row.komisi),
    reach: numField(mapped.reach ?? row.reach ?? row.buyers),
    sample_shopee: numField(mapped.sample_shopee ?? row.sample_shopee ?? row.newBuyers),
    error: tanggal ? '' : 'Tanggal tidak valid',
  }
}

function verifyImport(fileRows, saved) {
  const dates = fileRows.map((row) => row.tanggal).filter(Boolean).sort()
  const fileSales = fileRows.reduce((sum, row) => sum + (Number(row.gmv) || 0), 0)
  const fileOrders = fileRows.reduce((sum, row) => sum + (Number(row.conv_rate) || 0), 0)
  const fileCommission = fileRows.reduce((sum, row) => sum + (Number(row.komisi_shopee) || 0), 0)
  const dbSales = saved.reduce((sum, row) => sum + (row.skipped ? 0 : Number(row.gmv || 0)), 0)
  const sample = fileRows.filter((row) => row.tanggal).slice(0, 3)
  return {
    rows_file: fileRows.length,
    date_start: dates[0] || null,
    date_end: dates[dates.length - 1] || null,
    sales_file: fileSales,
    sales_saved: dbSales,
    orders_file: fileOrders,
    commission_file: fileCommission,
    sample_ok: sample.length,
  }
}

export async function GET(request) {
  try {
    await requireAffiliateUser()
    const { searchParams } = request.nextUrl
    const from = searchParams.get('from')
    const to = searchParams.get('to')
    if (!from || !to) return Response.json({ rows: [] })
    const rows = await fetchShopApiDaily(from, to)
    return Response.json({ rows }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    return jsonError(err)
  }
}

export async function POST(request) {
  try {
    const { user } = await requireAffiliateUser()
    const contentType = request.headers.get('content-type') || ''
    if (contentType.includes('multipart/form-data')) {
      const form = await request.formData()
      const file = form.get('file')
      if (!file || typeof file === 'string') {
        const err = new Error('File ekspor AMS wajib.')
        err.status = 400
        throw err
      }
      const buf = Buffer.from(await file.arrayBuffer())
      const workbook = xlsx.read(buf, { type: 'buffer', cellDates: true })
      const sheet = workbook.Sheets[workbook.SheetNames[0]]
      const raw = xlsx.utils.sheet_to_json(sheet, { defval: '' })
      const headers = raw[0] ? Object.keys(raw[0]).map((key) => ({ raw: key, mapped: mapAmsHeader(key) })) : []
      const unknown = headers.filter((item) => !item.mapped).map((item) => item.raw)
      const rows = raw.map((record) => normalizeAmsInput(record)).filter((row) => row.tanggal || row.gmv)
      if (form.get('preview') === '1') {
        return Response.json({ rows, headers, unknown, filename: file.name })
      }
      const saved = []
      let overwritten = 0
      for (const row of rows) {
        if (row.error) continue
        const result = await upsertAmsShopDay(row, { sumber: 'import', fileImport: file.name, actor: actorOf(user) })
        if (result.overwritten) overwritten += 1
        saved.push({ ...result, gmv: row.gmv })
      }
      const checks = verifyImport(rows.filter((row) => !row.error), saved)
      return Response.json({
        ok: true,
        inserted: saved.filter((row) => !row.skipped && !row.overwritten).length,
        overwritten,
        skipped: saved.filter((row) => row.skipped).length,
        unknown,
        checks,
        summary: `${saved.filter((row) => !row.skipped).length} hari masuk, ${overwritten} hari menimpa data API`,
      })
    }

    const body = await request.json()
    if (body.preview && body.text != null) {
      return Response.json({ rows: parseAmsPaste(body.text, body.tanggal) })
    }
    const items = Array.isArray(body.rows) ? body.rows : [body]
    const saved = []
    let overwritten = 0
    for (const item of items) {
      const row = normalizeAmsInput(item)
      if (row.error) {
        const err = new Error(row.error)
        err.status = 400
        throw err
      }
      const result = await upsertAmsShopDay(row, {
        sumber: body.sumber === 'import' ? 'import' : 'manual',
        fileImport: body.file_import,
        actor: actorOf(user),
      })
      if (result.overwritten) overwritten += 1
      saved.push(result)
    }
    return Response.json({
      ok: true,
      saved,
      overwritten,
      summary: `${saved.filter((row) => !row.skipped).length} hari masuk, ${overwritten} hari menimpa data API`,
    })
  } catch (err) {
    return jsonError(err)
  }
}
