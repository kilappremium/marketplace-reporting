import { createClient } from '@supabase/supabase-js'
import { affOne, affQuery } from './db'

export const AMS_SHOP_PARTNER = '__ams_shop__'
export const AMS_SUMBER_RANK = { api: 1, import: 2, manual: 3 }

function admin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) {
    const err = new Error('Koneksi data API Affiliate Shopee belum diset.')
    err.status = 500
    throw err
  }
  return createClient(url, key)
}

export function paidToAms(row) {
  const sales = Number(row.gmv) || 0
  const commission = Number(row.komisi_shopee ?? row.cost) || 0
  return {
    tanggal: String(row.tanggal).slice(0, 10),
    sales,
    items: Number(row.items_sold) || 0,
    orders: Number(row.conv_rate) || 0,
    clicks: Number(row.impresi) || 0,
    commission,
    buyers: Number(row.reach) || 0,
    newBuyers: Number(row.sample_shopee) || 0,
    roi: commission > 0 ? sales / commission : 0,
    sumber: row.sumber || row.source || 'api',
    file_import: row.file_import || null,
    gmv: sales,
    komisi: commission,
    pesanan: Number(row.conv_rate) || 0,
    klik: Number(row.impresi) || 0,
    affiliate_aktif: Number(row.reach) || 0,
  }
}

export function amsToPaid(row, { sumber = 'api', fileImport, actor } = {}) {
  const sales = Number(row.sales ?? row.gmv) || 0
  const commission = Number(row.commission ?? row.komisi ?? row.komisi_shopee) || 0
  return {
    tanggal: String(row.tanggal).slice(0, 10),
    nama_partner: AMS_SHOP_PARTNER,
    platform: 'shopee',
    gmv: sales,
    cost: commission,
    komisi_shopee: commission,
    items_sold: Number(row.items ?? row.items_sold) || 0,
    conv_rate: Number(row.orders ?? row.pesanan ?? row.conv_rate) || 0,
    impresi: Number(row.clicks ?? row.klik ?? row.impresi) || 0,
    reach: Number(row.buyers ?? row.reach) || 0,
    sample_shopee: Number(row.newBuyers ?? row.new_buyers ?? row.sample_shopee) || 0,
    roi: commission > 0 ? Number((sales / commission).toFixed(2)) : 0,
    sumber,
    file_import: fileImport || null,
    diubah_oleh: actor || null,
  }
}

function canOverwrite(existingSumber, incomingSumber) {
  return AMS_SUMBER_RANK[incomingSumber] >= AMS_SUMBER_RANK[existingSumber || 'api']
}

export async function fetchShopApiDaily(from, to) {
  const supabase = admin()
  const { data: paid, error } = await supabase
    .from('affiliate_paid')
    .select('tanggal,gmv,cost,komisi_shopee,conv_rate,impresi,reach,items_sold,sample_shopee,sumber,file_import,diubah_oleh')
    .eq('platform', 'shopee')
    .eq('nama_partner', AMS_SHOP_PARTNER)
    .gte('tanggal', from)
    .lte('tanggal', to)
    .order('tanggal', { ascending: true })
  if (error) throw new Error(`Gagal baca arsip API Affiliate: ${error.message}`)
  const byDate = new Map()
  for (const row of paid || []) byDate.set(String(row.tanggal).slice(0, 10), paidToAms(row))

  const { data: harian, error: harianError } = await supabase
    .from('penjualan_harian')
    .select('tanggal,omzet_affiliate,biaya_affiliate,pesanan_affiliate')
    .eq('channel', 'Shopee')
    .eq('source', 'shopee_api')
    .gte('tanggal', from)
    .lte('tanggal', to)
  if (harianError) throw new Error(`Gagal baca penjualan affiliate: ${harianError.message}`)
  for (const row of harian || []) {
    const tanggal = String(row.tanggal).slice(0, 10)
    if (byDate.has(tanggal) || !(Number(row.omzet_affiliate) > 0)) continue
    byDate.set(tanggal, paidToAms({
      tanggal,
      gmv: row.omzet_affiliate,
      komisi_shopee: row.biaya_affiliate,
      conv_rate: row.pesanan_affiliate,
      sumber: 'api',
    }))
  }
  return [...byDate.values()].sort((a, b) => a.tanggal.localeCompare(b.tanggal))
}

async function cacheLocalDaily(row) {
  const existing = await affOne(
    `SELECT id, COALESCE(sumber, source, 'api') AS sumber FROM aff_api_daily WHERE tanggal = $1 AND deleted_at IS NULL`,
    [row.tanggal],
  )
  const sumber = row.sumber || 'api'
  if (existing && !canOverwrite(existing.sumber, sumber)) return
  const fields = [
    row.gmv, row.pesanan, row.komisi, row.klik, row.affiliate_aktif,
    row.items, row.buyers, row.newBuyers, sumber,
  ]
  if (existing) {
    await affQuery(
      `UPDATE aff_api_daily
       SET gmv=$2, pesanan=$3, komisi=$4, klik=$5, affiliate_aktif=$6,
           items=$7, buyers=$8, new_buyers=$9, sumber=$10, source=$10
       WHERE id=$1`,
      [existing.id, ...fields],
    )
    return
  }
  await affQuery(
    `INSERT INTO aff_api_daily
      (tanggal, gmv, pesanan, komisi, klik, affiliate_aktif, items, buyers, new_buyers, sumber, source)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$10)`,
    [row.tanggal, ...fields],
  )
}

export async function syncApiDaily(from, to) {
  const rows = await fetchShopApiDaily(from, to)
  for (const row of rows) await cacheLocalDaily(row)
  return rows.length
}

export async function upsertAmsShopDay(row, { sumber = 'manual', fileImport, actor } = {}) {
  const payload = amsToPaid(row, { sumber, fileImport, actor })
  if (!payload.tanggal) {
    const err = new Error('Tanggal wajib.')
    err.status = 400
    throw err
  }
  const supabase = admin()
  const { data: existing, error: loadError } = await supabase
    .from('affiliate_paid')
    .select('id,sumber')
    .eq('tanggal', payload.tanggal)
    .eq('nama_partner', AMS_SHOP_PARTNER)
    .eq('platform', 'shopee')
    .limit(1)
  if (loadError) throw new Error(`Gagal baca AMS harian: ${loadError.message}`)
  const prevSumber = existing?.[0]?.sumber || 'api'
  if (existing?.[0]?.id && !canOverwrite(prevSumber, sumber)) {
    return { skipped: true, tanggal: payload.tanggal, sumber: prevSumber }
  }
  if (existing?.[0]?.id) {
    const { error } = await supabase.from('affiliate_paid').update(payload).eq('id', existing[0].id)
    if (error) throw new Error(`Gagal update AMS harian: ${error.message}`)
  } else {
    const { error } = await supabase.from('affiliate_paid').insert(payload)
    if (error) throw new Error(`Gagal simpan AMS harian: ${error.message}`)
  }
  const mapped = paidToAms(payload)
  await cacheLocalDaily(mapped)
  return { skipped: false, overwritten: Boolean(existing?.[0]?.id), tanggal: payload.tanggal, sumber, prevSumber }
}
