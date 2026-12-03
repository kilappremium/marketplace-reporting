import { getProvider } from '../../../lib/marketplace/service.js'
import { createSupabaseAdmin } from '../../../lib/supabaseServer.js'
import { inLiveWindows } from '../../../lib/liveMetrics.js'

export const dynamic = 'force-dynamic'
export const maxDuration = 120

function unixOf(value) {
  if (!value) return 0
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value > 1e12 ? Math.floor(value / 1000) : Math.floor(value)
  }
  const parsed = Date.parse(value)
  return Number.isFinite(parsed) ? Math.floor(parsed / 1000) : 0
}

function productName(item) {
  return String(item?.item_name || item?.name || item?.model_name || '').trim()
}

function productImage(item) {
  let info = item?.image_info
  if (typeof info === 'string') {
    try { info = JSON.parse(info) } catch { info = null }
  }
  const url = info?.image_url || item?.image_url || item?.image || ''
  return String(url || '').trim().replace(/_tn$/, '')
}

export async function POST(request) {
  try {
    const body = await request.json().catch(() => ({}))
    const platform = String(body.platform || '').trim()
    const dateStart = String(body.dateStart || '').slice(0, 10)
    const dateEnd = String(body.dateEnd || '').slice(0, 10)
    const windows = Array.isArray(body.windows) ? body.windows : []

    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStart) || !/^\d{4}-\d{2}-\d{2}$/.test(dateEnd)) {
      return Response.json({ products: [], message: 'Rentang tanggal live belum lengkap.' })
    }

    if (platform === 'TikTok Shop') {
      const tiktok = getProvider('tiktok')
      const result = await tiktok.fetchLiveTopProducts({ dateStart, dateEnd, windows })
      return Response.json({
        products: result.products || [],
        skus: result.skus || [],
        shopOmzet: result.shopOmzet || 0,
        message: result.message || '',
      }, {
        headers: { 'Cache-Control': 'no-store' },
      })
    }

    if (platform !== 'Shopee') {
      return Response.json({
        products: [],
        message: 'Nama produk live TikTok belum tercatat di spreadsheet host.',
      })
    }

    const supabase = createSupabaseAdmin()
    const byKey = new Map()
    let from = 0
    const pageSize = 1000
    for (let page = 0; page < 8; page += 1) {
      const { data, error } = await supabase
        .from('shopee_orders')
        .select('create_date,create_time,sales_amount,is_cancelled,raw->item_list')
        .gte('create_date', dateStart)
        .lte('create_date', dateEnd)
        .order('create_date', { ascending: false })
        .range(from, from + pageSize - 1)
      if (error) throw new Error(error.message)
      const batch = data || []
      for (const row of batch) {
        if (row.is_cancelled) continue
        const created = unixOf(row.create_time)
        if (windows.length && created && !inLiveWindows(created, windows)) continue
        const items = Array.isArray(row.item_list) ? row.item_list : []
        for (const item of items) {
          const name = productName(item)
          if (!name) continue
          const qty = Number(item.model_quantity_purchased || item.active_qty) || 0
          if (qty <= 0) continue
          const price = Number(item.model_discounted_price || item.model_original_price) || 0
          const key = String(item.item_id || item.item_sku || name)
          if (!byKey.has(key)) {
            byKey.set(key, {
              id: key,
              name,
              sku: String(item.item_sku || item.model_sku || '').trim(),
              image: productImage(item),
              qty: 0,
              gmv: 0,
            })
          }
          const rec = byKey.get(key)
          if (!rec.image) rec.image = productImage(item)
          rec.qty += qty
          rec.gmv += price * qty
        }
      }
      if (batch.length < pageSize) break
      from += pageSize
    }

    const products = [...byKey.values()]
      .sort((a, b) => b.qty - a.qty || b.gmv - a.gmv)
      .slice(0, 10)

    return Response.json({
      products,
      message: products.length
        ? `${products.length} produk terlaris di jam live`
        : 'Belum ada pesanan produk di jam sesi live yang dipilih.',
    }, {
      headers: { 'Cache-Control': 'no-store' },
    })
  } catch (err) {
    return Response.json({ error: err.message, products: [] }, { status: 400 })
  }
}
